import fs from "node:fs/promises";
import path from "node:path";
import {
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseAllDocuments,
  type YAMLMap,
} from "yaml";
import type { DeploymentSource } from "../shared/devops";
import { within } from "./workspace";

export interface WorkloadRef {
  apiVersion: string;
  kind: string;
  name: string;
  namespace: string;
}

type Site = Extract<DeploymentSource, { path: string }> & {
  containers?: Record<string, DeploymentSource>;
};
type ComposeIndex = {
  project?: string;
  services: Map<string, Site>;
  networkSites: Map<string, Site>;
};
const ignored =
  /^(?:node_modules|vendor|dist|build|target|obj|bin|venv|release(?:-.+)?|cmake-build-.+)$/i;
const sourceExtension = /\.(?:ya?ml|json)$/i;
const group = (version: string) =>
  version.includes("/") ? version.split("/", 1)[0] : "";
const key = (kind: string, version: string, name: string) =>
  JSON.stringify([group(version), kind, name]);
const pathKey = (file: string) =>
  process.platform === "win32" ? file.toLowerCase() : file;

function helmContainerLines(
  lines: string[],
  kindLine: number,
  names: string[],
) {
  const wanted = new Set(names),
    matches = new Map<string, number[]>();
  const indentOf = (line: string) => line.length - line.trimStart().length;
  for (let header = kindLine; header < lines.length; header++) {
    if (/^---\s*$/.test(lines[header])) break;
    if (
      !/^\s*(?:containers|initContainers|ephemeralContainers):\s*(?:#.*)?$/.test(
        lines[header],
      )
    )
      continue;
    const indent = indentOf(lines[header]);
    for (let index = header + 1; index < lines.length; index++) {
      const line = lines[index],
        body = line.trim();
      if (!body || body.startsWith("#") || body.startsWith("{{")) continue;
      const item = /^-\s+name:\s*["']?([\w.-]+)["']?\s*(?:#.*)?$/.exec(body);
      if (
        indentOf(line) < indent ||
        (indentOf(line) === indent && !body.startsWith("-"))
      )
        break;
      if (item && wanted.has(item[1]))
        matches.set(item[1], [...(matches.get(item[1]) ?? []), index + 1]);
    }
  }
  return [...matches].flatMap(([name, hits]) =>
    hits.length === 1 ? [{ name, line: hits[0] }] : [],
  );
}

function exactRelative(
  base: string,
  file: string,
  syntax: typeof path.posix | typeof path.win32,
) {
  const relative = syntax.relative(base, file);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(".." + syntax.sep) ||
    syntax.isAbsolute(relative)
  )
    return;
  return relative.split(syntax.sep).join("/");
}

export async function deploymentSources(root: string | undefined) {
  if(root) root=await fs.realpath(root).catch(()=>undefined);
  const compose = new Map<string, ComposeIndex>();
  const kubernetes = new Map<string, { namespace?: string; site: Site }[]>();
  const resourceTypes = new Map<
    string,
    Pick<WorkloadRef, "apiVersion" | "kind">
  >();
  const charts = new Map<string, string[]>();
  const overlays: string[] = [];
  let limited = false,
    files = 0,
    directories = 0,
    bytes = 0;

  function index(file: string, text: string) {
    if (!/\b(?:services|apiVersion)\b/.test(text)) return;
    const counter = new LineCounter(),
      relativePath = path.relative(root!, file).split(path.sep).join("/");
    const site = (label: string, offset: number): Site => ({
      path: file,
      relativePath,
      label,
      ...(({ line, col }) => ({ line, column: col }))(counter.linePos(offset)),
    });
    function kubeObject(node: YAMLMap) {
      const version = node.get("apiVersion"),
        kind = node.get("kind"),
        meta = node.get("metadata", true);
      if (kind === "List" && version === "v1") {
        const items = node.get("items", true);
        if (isSeq(items))
          for (const item of items.items) if (isMap(item)) kubeObject(item);
        return;
      }
      if (
        typeof version !== "string" ||
        typeof kind !== "string" ||
        !isMap(meta)
      )
        return;
      const name = meta.get("name"),
        ns = meta.get("namespace");
      if (
        typeof name !== "string" ||
        (ns !== undefined && typeof ns !== "string")
      )
        return;
      const kindKey = node.items.find(
        (p) => isScalar(p.key) && p.key.value === "kind",
      );
      const offset = isScalar(kindKey?.key)
        ? kindKey.key.range?.[0]
        : node.range?.[0];
      if (offset === undefined) return;
      const label = kind + "/" + name,
        location = site(label, offset);
      const podPath =
        kind === "Pod"
          ? ["spec"]
          : kind === "CronJob"
            ? ["spec", "jobTemplate", "spec", "template", "spec"]
            : ["spec", "template", "spec"];
      const containers: Record<string, DeploymentSource> = Object.create(null);
      for (const field of [
        "containers",
        "initContainers",
        "ephemeralContainers",
      ]) {
        const sequence = node.getIn([...podPath, field], true);
        if (!isSeq(sequence)) continue;
        for (const item of sequence.items) {
          if (!isMap(item) || !item.range) continue;
          const container = item.get("name");
          if (typeof container === "string")
            containers[container] = site(
              label + " · " + container,
              item.range[0],
            );
        }
      }
      location.containers = containers;
      const identity = key(kind, version, name),
        previous = kubernetes.get(identity) ?? [];
      previous.push({ namespace: ns, site: location });
      kubernetes.set(identity, previous);
      resourceTypes.set(key(kind, version, ""), { apiVersion: version, kind });
    }
    for (const doc of parseAllDocuments(text, {
      lineCounter: counter,
      logLevel: "silent",
    })) {
      if (doc.errors.length || !isMap(doc.contents)) continue;
      kubeObject(doc.contents);
      const services = doc.get("services", true);
      if (!isMap(services) || doc.has("apiVersion")) continue;
      const name = doc.get("name");
      const data = compose.get(pathKey(relativePath)) ?? {
        project: typeof name === "string" ? name : undefined,
        services: new Map<string, Site>(),
        networkSites: new Map<string, Site>(),
      };
      for (const [mapping, target] of [
        [services, data.services],
        [doc.get("networks", true), data.networkSites],
      ] as const) {
        if (!isMap(mapping)) continue;
        for (const pair of mapping.items)
          if (
            isScalar(pair.key) &&
            typeof pair.key.value === "string" &&
            pair.key.range
          )
            target.set(pair.key.value, site(pair.key.value, pair.key.range[0]));
      }
      compose.set(pathKey(relativePath), data);
    }
  }

  async function walk(directory: string) {
    if (++directories > 3200) {
      limited = true;
      return;
    }
    const entries = await fs
      .readdir(directory, { withFileTypes: true })
      .catch(() => []);
    for (const entry of entries) {
      if (limited) return;
      if (
        entry.name.startsWith(".") ||
        ignored.test(entry.name) ||
        entry.isSymbolicLink()
      )
        continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile() && sourceExtension.test(entry.name)) {
        if (++files > 900 || bytes > 28_000_000) {
          limited = true;
          return;
        }
        const checked = await within(root!, file).catch(() => undefined);
        if (!checked) continue;
        const size = (await fs.stat(checked).catch(() => undefined))?.size;
        if (!size || size > 600_000) continue;
        bytes += size;
        const text = await fs.readFile(checked, "utf8").catch(() => undefined);
        if (text && /^Chart\.ya?ml$/i.test(entry.name)) {
          const meta = parseAllDocuments(text, { logLevel: "silent" })[0];
          const name = isMap(meta?.contents) && meta.get("name");
          if (typeof name === "string" && /^[a-z0-9][a-z0-9.-]*$/.test(name))
            charts.set(name, [
              ...(charts.get(name) ?? []),
              path.dirname(checked),
            ]);
        }
        if (text && /^kustomization\.ya?ml$/i.test(entry.name))
          overlays.push(
            path.relative(root!, checked).split(path.sep).join("/"),
          );
        if (text) index(checked, text);
      }
    }
  }
  if (root) await walk(root);

  async function explicit(value: unknown): Promise<DeploymentSource[]> {
    if (!root || typeof value !== "string" || !value || value.length > 500)
      return [];
    const hit = /^([^#\r\n]+?)(?:#L([1-9]\d{0,6}))?$/.exec(value);
    if (!hit || path.win32.isAbsolute(hit[1]) || path.posix.isAbsolute(hit[1]))
      return [];
    const file = await within(root, hit[1].replaceAll("\\", path.sep)).catch(
      () => undefined,
    );
    if (!file) return [];
    const stat = await fs.stat(file).catch(() => undefined);
    if (!stat?.isFile() || stat.size > 600_000) return [];
    const line = Number(hit[2] ?? 1),
      content = await fs.readFile(file, "utf8").catch(() => undefined);
    if (
      content === undefined ||
      content.includes("\0") ||
      line > content.split("\n").length
    )
      return [];
    return [
      {
        path: file,
        relativePath: path.relative(root, file).split(path.sep).join("/"),
        line,
        column: 1,
        label: "sreda.dev/source",
      },
    ];
  }

  function helmManifest(text: string, releaseNamespace: string) {
    const records = new Map<string, string[]>();
    for (const chunk of text.split(/^---[ \t]*\r?$/m)) {
      const origin = /^# Source: ([^\r\n]+)$/m.exec(chunk)?.[1];
      if (!origin) continue;
      const doc = parseAllDocuments(chunk, { logLevel: "silent" })[0];
      const version = doc?.get("apiVersion"),
        kind = doc?.get("kind"),
        name = doc?.getIn(["metadata", "name"]);
      if (
        doc?.errors.length ||
        typeof version !== "string" ||
        typeof kind !== "string" ||
        typeof name !== "string" ||
        kind === "Secret"
      )
        continue;
      const ns = doc.getIn(["metadata", "namespace"]) ?? null;
      const id = JSON.stringify([key(kind, version, name), ns]);
      records.set(id, [...(records.get(id) ?? []), origin]);
    }
    return async (
      owner: WorkloadRef,
      containers: string[] = [],
    ): Promise<DeploymentSource[]> => {
      const identity = key(owner.kind, owner.apiVersion, owner.name);
      const origins =
        records.get(JSON.stringify([identity, owner.namespace])) ??
        (!owner.namespace || owner.namespace === releaseNamespace
          ? records.get(JSON.stringify([identity, null]))
          : undefined) ??
        [];
      const matched = new Map<string, DeploymentSource>();
      for (const origin of origins) {
        const [chart, ...segments] = origin.split("/");
        if (
          segments.length < 2 ||
          segments.some(
            (segment) =>
              !segment ||
              segment === ".." ||
              segment === "." ||
              !/^[\w.-]+$/.test(segment),
          ) ||
          (!segments.includes("templates") && !segments.includes("crds"))
        )
          continue;
        for (const directory of charts.get(chart) ?? []) {
          const file = await within(
            root!,
            path.join(directory, ...segments),
          ).catch(() => undefined);
          if (!file) continue;
          const stat = await fs.stat(file).catch(() => undefined);
          if (!stat?.isFile() || stat.size > 600_000) continue;
          const content = await fs
            .readFile(file, "utf8")
            .catch(() => undefined);
          if (!content) continue;
          const lines = content.split(/\r?\n/),
            candidates = lines.flatMap((line, index) => {
              const kind = /^\s*kind:\s*([\w]+)\s*(?:#.*)?$/.exec(line)?.[1];
              return kind === owner.kind ? [index + 1] : [];
            });
          const line = candidates.length === 1 ? candidates[0] : 1;
          const blocks =
            candidates.length === 1 && containers.length
              ? helmContainerLines(lines, line, containers)
              : [];
          const location = {
            path: file,
            relativePath: path.relative(root!, file).split(path.sep).join("/"),
            column: 1,
            label: "Helm · " + owner.kind + "/" + owner.name,
          };
          if (!blocks.length) matched.set(file, { ...location, line });
          for (const block of blocks)
            matched.set(file + "#" + block.line, {
              ...location,
              line: block.line,
              label: location.label + " · " + block.name,
            });
        }
      }
      return [...matched.values()];
    };
  }

  return {
    limited,
    resourceTypes: [...resourceTypes.values()],
    hasCharts: charts.size > 0,
    overlays,
    explicit,
    helmManifest,
    compose(
      labels: Record<string, string>,
      network = false,
    ): DeploymentSource[] {
      if (!root) return [];
      const name =
        labels[
          network ? "com.docker.compose.network" : "com.docker.compose.service"
        ];
      const project = labels["com.docker.compose.project"],
        base = labels["com.docker.compose.project.working_dir"];
      if (!project || !name) return [];
      const matches = new Map<string, Site>();
      for (const raw of (
        labels["com.docker.compose.project.config_files"] ?? ""
      ).split(",")) {
        if (!raw) continue;
        const syntax = /^[A-Za-z]:|^\\\\/.test(raw) ? path.win32 : path.posix;
        const local =
          syntax === (process.platform === "win32" ? path.win32 : path.posix) &&
          exactRelative(root, raw, syntax);
        const relocated = base && exactRelative(base, raw, syntax);
        const direct =
          typeof local === "string" ? compose.get(pathKey(local)) : undefined;
        const candidate = relocated
          ? compose.get(pathKey(relocated))
          : undefined;
        const index =
          direct ??
          (candidate &&
          (candidate.project === project ||
            path.basename(root).toLowerCase() === project)
            ? candidate
            : undefined);
        const location =
          index && (network ? index.networkSites : index.services).get(name);
        if (location) matches.set(location.path, location);
      }
      return [...matches.values()];
    },
    workload(
      owner: WorkloadRef,
      containers: string[] = [],
    ): DeploymentSource[] {
      const found =
        kubernetes.get(key(owner.kind, owner.apiVersion, owner.name)) ?? [];
      const matching = found.filter((x) => x.namespace === owner.namespace);
      return (
        matching.length
          ? matching
          : found.filter((x) => x.namespace === undefined)
      ).flatMap(({ site }) => {
        const blocks = containers.flatMap(
          (name) => site.containers?.[name] ?? [],
        );
        return blocks.length ? blocks : [site];
      });
    },
  };
}
