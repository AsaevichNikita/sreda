import { renderOverlay } from "./devops-overlay";
import { execute } from "./process";
import path from "node:path";
import { isMap, LineCounter, parseAllDocuments, type YAMLMap } from "yaml";
import type {
  DeploymentSource,
  DevOpsConfigQuery,
  DevOpsLink,
  DevOpsNode,
  DevOpsSnapshot,
} from "../shared/devops";
import type { ToolRegistry } from "./tools";
import {
  configLocation,
  readGitHubConfigs,
  readProjectConfigs,
  type ConfigFile,
  type ConfigInventory,
} from "./devops-config-files";
import {
  renderConfigurationCharts,
  type RenderedChart,
} from "./devops-config-helm";

import { kubeContainers } from "../shared/kubernetes-containers";

type Fields = Record<string, any>;
const fields = (value: unknown): Fields =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Fields)
    : {};
const array = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const string = (value: unknown) => (typeof value === "string" ? value : "");
const workloadKinds = new Set([
  "Pod",
  "Deployment",
  "StatefulSet",
  "ReplicaSet",
  "ReplicationController",
  "DaemonSet",
  "Job",
  "CronJob",
  "Rollout",
]);
const composeName = /^(?:docker-)?compose(?:[.-].+)?\.ya?ml$/i;
const chartName = /(?:^|\/)Chart\.ya?ml$/i;
type KubeRecord = {
  node: DevOpsNode;
  doc: Fields;
  space: string;
  group: string;
  labels: Fields;
  pod: Fields;
};
type ComposeRecord = { node: DevOpsNode; doc: Fields; networks: Set<string> };

function configHost(value: unknown) {
  if (typeof value !== "string" || !/^\w[\w+.-]*:\/\//.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.hostname.includes("$"))
      return { hostname: url.hostname, port: url.port };
  } catch {
    /* Incomplete interpolation or an invalid URL. */
  }
}

function containerEnv(containers: Fields[]) {
  return containers.flatMap((container) =>
    array(container.env).map((env) => env?.value),
  );
}

function composeEnv(environment: unknown) {
  if (Array.isArray(environment))
    return environment.flatMap((item) =>
      typeof item === "string" && item.includes("=")
        ? [item.slice(item.indexOf("=") + 1)]
        : [],
    );
  return Object.values(fields(environment));
}

type Locate = (label: string, key?: string) => DeploymentSource;

export function configurationGraph(
  inventory: ConfigInventory,
  rendered: RenderedChart[] = [],
  extra: DevOpsSnapshot["notices"] = [],
  capture?: (id: string, doc: Fields) => void,
): DevOpsSnapshot {
  const { files, limited, revision } = inventory;
  const nodes = new Map<string, DevOpsNode>(),
    links = new Map<string, DevOpsLink>();
  const snapshot: DevOpsSnapshot = {
    nodes: [],
    links: [],
    contexts: [],
    sampledAt: Date.now(),
    configuration: { files: files.length, revision },
    notices: [...extra],
  };
  if (limited) snapshot.notices.push({ code: "sources" });
  const kube = new Map<string, KubeRecord>(),
    compose = new Map<string, Map<string, ComposeRecord>>();
  const problems = new Set<string>();
  const charts = files
    .filter((file) => chartName.test(file.relativePath))
    .map((file) => path.posix.dirname(file.relativePath));
  const locateKube = (
    group: string,
    space: string,
    kind: string,
    name: string,
  ) => JSON.stringify(["k8s", group, space, kind, name]);
  function node(data: DevOpsNode) {
    const previous = nodes.get(data.id);
    if (previous) {
      for (const source of data.sources)
        if (
          !previous.sources.some(
            (item) =>
              item.relativePath === source.relativePath &&
              item.line === source.line,
          )
        )
          previous.sources.push(source);
      return previous;
    }
    nodes.set(data.id, data);
    return data;
  }
  function connect(
    from: string,
    to: string,
    kind: DevOpsLink["kind"],
    detail?: string,
  ) {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const id = JSON.stringify([from, to, kind, detail]);
    links.set(id, { from, to, kind, detail });
  }
  function addKube(
    doc: Fields,
    locate: Locate,
    group: string,
    defaultSpace: string,
  ) {
    const kind = string(doc.kind),
      api = string(doc.apiVersion),
      metadata = fields(doc.metadata);
    if (!kind || !api) return;
    if (kind === "List" && api === "v1") {
      for (const entry of array(doc.items))
        addKube(fields(entry), locate, group, defaultSpace);
      return;
    }
    const name = string(metadata.name),
      spec = fields(doc.spec);
    if (!name || kind === "Secret") return;
    const space =
      kind === "Namespace" ? name : string(metadata.namespace) || defaultSpace;
    const id = locateKube(group, space, kind, name);
    capture?.(id, doc);
    const template =
      kind === "Pod"
        ? doc
        : fields(
            kind === "CronJob"
              ? spec.jobTemplate?.spec?.template
              : spec.template,
          );
    const pod = fields(template.spec);
    const labels = fields(fields(template.metadata).labels);
    const workload = workloadKinds.has(kind);
    const live = node({
      id,
      kind: workload ? "pod" : kind === "Service" ? "service" : "resource",
      name,
      scope: space,
      resourceKind: kind,
      apiGroup: api.includes("/") ? api.split("/")[0] : "",
      containers: workload ? kubeContainers(pod) : undefined,
      images: workload
        ? array(pod.containers)
            .map((container) => string(container?.image))
            .filter(Boolean)
        : undefined,
      sources: [locate(kind + "/" + name, "kind")],
    });
    if (!kube.has(id))
      kube.set(id, { node: live, doc, space, group, labels, pod });
  }
  function addCompose(
    doc: Fields,
    yaml: YAMLMap,
    file: ConfigFile,
    locate: Locate,
    counter: LineCounter,
  ) {
    const basename = path.posix.basename(file.relativePath),
      services = fields(doc.services);
    if (!Object.keys(services).length || doc.apiVersion) return;
    if (
      !composeName.test(basename) &&
      !Object.values(services).some(
        (s) => s && typeof s === "object" && (s.image || s.build),
      )
    )
      return;
    if (/^(?:docker-)?compose[.-]override\.ya?ml$/i.test(basename)) {
      snapshot.notices.push({
        code: "config-compose",
        detail: file.relativePath,
      });
      return;
    }
    const project = string(doc.name) || basename.replace(/\.ya?ml$/i, "");
    const group = file.relativePath,
      application = new Map<string, ComposeRecord>();
    compose.set(group, application);
    function declaration(section: string, name: string) {
      const map = yaml.get(section, true);
      const key = isMap(map)
        ? (map.items.find(
            (item) => String((item.key as { value?: unknown })?.value) === name,
          )?.key as { range?: number[] } | undefined)
        : undefined;
      if (!key?.range) return locate(section + "/" + name, section);
      const p = counter.linePos(key.range[0]);
      return configLocation(file, p.line, p.col, section + "/" + name);
    }
    const network = (name: string, implicit: DeploymentSource) =>
      node({
        id: JSON.stringify(["compose", group, "network", name]),
        kind: "network",
        name,
        scope: project,
        resourceKind: "Compose network",
        sources: [
          Object.hasOwn(fields(doc.networks), name)
            ? declaration("networks", name)
            : implicit,
        ],
      });
    for (const [name, value] of Object.entries(services)) {
      if (!value || typeof value !== "object") continue;
      const service = fields(value),
        site = declaration("services", name);
      const current = node({
        id: JSON.stringify(["compose", group, "service", name]),
        kind: "container",
        resourceKind: "Compose service",
        name,
        scope: project,
        images: service.image ? [string(service.image)] : undefined,
        sources: [site],
      });
      const configured = Array.isArray(service.networks)
        ? service.networks.filter((name: unknown) => typeof name === "string")
        : Object.keys(fields(service.networks));
      const networks = new Set<string>(
        service.network_mode
          ? []
          : configured.length
            ? configured
            : ["default"],
      );
      application.set(name, { node: current, doc: service, networks });
      for (const id of networks)
        connect(current.id, network(id, site).id, "network");
    }
  }
  function parse(
    file: ConfigFile,
    renderedSource?: ConfigFile,
    group = "",
    space = "default",
  ) {
    if (
      !/\.(?:ya?ml|json)$/i.test(file.relativePath) ||
      !/(?:apiVersion|services|static_resources)/.test(file.text)
    )
      return;
    const counter = new LineCounter();
    for (const document of parseAllDocuments(file.text, {
      lineCounter: counter,
      logLevel: "silent",
    })) {
      const yaml = document.contents;
      if (document.errors.length) {
        const line = counter.linePos(document.errors[0].pos[0]).line;
        if (problems.size < 5)
          problems.add((renderedSource ?? file).relativePath + ":" + line);
        continue;
      }
      if (!isMap(yaml)) continue;
      let doc: Fields;
      try {
        doc = fields(document.toJS({ maxAliasCount: 50 }));
      } catch {
        if (problems.size < 5)
          problems.add((renderedSource ?? file).relativePath);
        continue;
      }
      const locate: Locate = (label, key = "kind") => {
        if (renderedSource) {
          const lines = renderedSource.text.split(/\r?\n/);
          const matches = lines.flatMap((line, index) =>
            /^\s*kind:\s*([\w]+)\s*(?:#.*)?$/.exec(line)?.[1] === doc.kind
              ? [index + 1]
              : [],
          );
          return configLocation(
            renderedSource,
            matches.length === 1 ? matches[0] : 1,
            1,
            label,
          );
        }
        const field = yaml.items.find(
          (pair) => (pair.key as { value?: unknown })?.value === key,
        )?.key as { range?: number[] } | undefined;
        const position = counter.linePos(
          field?.range?.[0] ?? yaml.range?.[0] ?? 0,
        );
        return configLocation(file, position.line, position.col, label);
      };
      if (doc.static_resources) {
        const resources = fields(doc.static_resources),
          scope = file.relativePath;
        const named = (kind: string, name: string) =>
          JSON.stringify(["envoy", scope, kind, name]);
        for (const cluster of array(resources.clusters)) {
          if (!cluster?.name) continue;
          const id = named("cluster", cluster.name);
          const hosts = array(cluster.load_assignment?.endpoints).flatMap(
            (ep) =>
              array(ep?.lb_endpoints)
                .map((lb) => lb?.endpoint?.address?.socket_address)
                .filter(Boolean),
          );
          node({
            id,
            kind: "service",
            resourceKind: "Envoy cluster",
            name: cluster.name,
            scope,
            addresses: hosts.map((h) => h.address + ":" + h.port_value),
            sources: [locate(cluster.name, "static_resources")],
          });
        }
        for (const listener of array(resources.listeners)) {
          if (!listener?.name) continue;
          const id = named("listener", listener.name);
          node({
            id,
            kind: "resource",
            name: listener.name,
            resourceKind: "Envoy listener",
            scope,
            sources: [locate(listener.name, "static_resources")],
          });
          for (const chain of array(listener.filter_chains))
            for (const filter of array(chain?.filters)) {
              const cfg = filter?.typed_config;
              if (cfg?.cluster)
                connect(id, named("cluster", cfg.cluster), "route");
              for (const host of array(cfg?.route_config?.virtual_hosts))
                for (const route of array(host?.routes)) {
                  const names = [
                    route?.route?.cluster,
                    ...array(route?.route?.weighted_clusters?.clusters).map(
                      (c) => c?.name,
                    ),
                  ];
                  for (const name of names)
                    if (name)
                      connect(
                        id,
                        named("cluster", name),
                        "route",
                        route?.match?.prefix,
                      );
                }
            }
        }
      } else if (doc.apiVersion && doc.kind) addKube(doc, locate, group, space);
      else if (!renderedSource) addCompose(doc, yaml, file, locate, counter);
    }
  }
  for (const file of files) {
    if (
      charts.some(
        (chart) =>
          (chart === "." || file.relativePath.startsWith(chart + "/")) &&
          /(?:^|\/)(?:templates|charts)\//.test(
            chart === "."
              ? file.relativePath
              : file.relativePath.slice(chart.length + 1),
          ),
      )
    )
      continue;
    parse(file);
  }
  for (const chart of rendered) {
    for (const entry of chart.manifests)
      parse(
        { ...entry.source, text: entry.text, relativePath: "rendered.yaml" },
        entry.source,
        chart.directory,
        chart.namespace,
      );
  }
  for (const problem of problems)
    snapshot.notices.push({ code: "config-yaml", detail: problem });

  for (const [composePath, services] of compose) {
    for (const service of services.values())
      for (const mount of array(service.doc.volumes)) {
        const local =
          typeof mount === "string"
            ? mount.split(":")[0]
            : mount?.type === "bind"
              ? mount.source
              : undefined;
        if (typeof local !== "string" || !local.startsWith(".")) continue;
        const config = path.posix.normalize(
          path.posix.join(path.posix.dirname(composePath), local),
        );
        for (const listener of nodes.values())
          if (
            listener.scope === config &&
            listener.resourceKind === "Envoy listener"
          )
            connect(service.node.id, listener.id, "reference", "volume");
        for (const upstream of nodes.values())
          if (
            upstream.scope === config &&
            upstream.resourceKind === "Envoy cluster"
          ) {
            for (const endpoint of upstream.addresses ?? []) {
              const target = services.get(endpoint.split(":")[0]);
              if (
                target &&
                [...target.networks].some((net) => service.networks.has(net))
              )
                connect(upstream.id, target.node.id, "route", endpoint);
            }
          }
      }
  }
  for (const map of compose.values())
    for (const service of map.values()) {
      const dependencies = service.doc.depends_on;
      const names = Array.isArray(dependencies)
        ? dependencies
        : Object.keys(fields(dependencies));
      for (const name of names) {
        const target = map.get(name);
        if (target)
          connect(service.node.id, target.node.id, "dependency", "depends_on");
      }
      for (const link of array(service.doc.links)) {
        const target = map.get(string(link).split(":")[0]);
        if (target)
          connect(service.node.id, target.node.id, "dependency", "links");
      }
      const networkMode = string(service.doc.network_mode);
      const shared = networkMode.startsWith("service:")
        ? map.get(networkMode.slice(8))
        : undefined;
      if (shared)
        connect(service.node.id, shared.node.id, "network", "network_mode");
      for (const value of composeEnv(service.doc.environment)) {
        const url = configHost(value),
          target = url && map.get(url.hostname);
        if (
          target &&
          [...service.networks].some((network) => target.networks.has(network))
        )
          connect(
            service.node.id,
            target.node.id,
            "reference",
            url.port ? ":" + url.port : undefined,
          );
      }
    }

  const get = (
    record: KubeRecord,
    kind: string,
    name: unknown,
    space = record.space,
  ) => kube.get(locateKube(record.group, space, kind, string(name)));
  const workloads = [...kube.values()].filter((item) =>
    workloadKinds.has(string(item.doc.kind)),
  );
  for (const item of kube.values()) {
    const { doc, node: resource } = item,
      spec = fields(doc.spec);
    const connectTo = (
      target: KubeRecord | undefined,
      kind: DevOpsLink["kind"],
      detail?: string,
    ) => {
      if (target) connect(resource.id, target.node.id, kind, detail);
    };
    if (doc.kind === "Service" && spec.type !== "ExternalName") {
      const selector = Object.entries(fields(spec.selector));
      if (selector.length)
        for (const workload of workloads) {
          if (
            workload.group === item.group &&
            workload.space === item.space &&
            selector.every(
              ([key, value]) =>
                typeof value === "string" && workload.labels[key] === value,
            )
          )
            connectTo(
              workload,
              "endpoint",
              array(spec.ports)
                .map((port) => port?.targetPort ?? port?.port)
                .filter(Boolean)
                .join(", ") || undefined,
            );
        }
    }
    if (doc.kind === "EndpointSlice") {
      const service = get(
        item,
        "Service",
        doc.metadata?.labels?.["kubernetes.io/service-name"],
      );
      if (service)
        for (const endpoint of array(doc.endpoints)) {
          const ref = endpoint?.targetRef,
            target =
              ref?.kind === "Pod"
                ? get(item, "Pod", ref.name, ref.namespace || item.space)
                : undefined;
          if (target)
            connect(
              service.node.id,
              target.node.id,
              "endpoint",
              "EndpointSlice",
            );
        }
    }
    if (doc.kind === "Ingress") {
      connectTo(
        get(item, "Service", spec.defaultBackend?.service?.name),
        "route",
        "defaultBackend",
      );
      for (const rule of array(spec.rules))
        for (const route of array(rule?.http?.paths))
          connectTo(
            get(item, "Service", route?.backend?.service?.name),
            "route",
            [string(rule?.host), string(route?.path)]
              .filter(Boolean)
              .join(" ") || undefined,
          );
    }
    if (!workloadKinds.has(doc.kind)) continue;
    const containers = [
      ...array(item.pod.containers),
      ...array(item.pod.initContainers),
    ];
    for (const value of containerEnv(containers)) {
      const url = configHost(value);
      if (!url) continue;
      const segments = url.hostname.split(".");
      if (segments.length !== 1 && segments[2] !== "svc") continue;
      connectTo(
        get(item, "Service", segments[0], segments[1] || item.space),
        "reference",
        url.port ? ":" + url.port : undefined,
      );
    }
    for (const volume of array(item.pod.volumes)) {
      connectTo(
        get(item, "ConfigMap", volume?.configMap?.name),
        "reference",
        "volume",
      );
      connectTo(
        get(
          item,
          "PersistentVolumeClaim",
          volume?.persistentVolumeClaim?.claimName,
        ),
        "reference",
        "volume",
      );
    }
    for (const container of containers)
      for (const env of array(container?.envFrom))
        connectTo(
          get(item, "ConfigMap", env?.configMapRef?.name),
          "reference",
          "envFrom",
        );
  }
  snapshot.nodes = [...nodes.values()];
  snapshot.links = [...links.values()];
  return snapshot;
}

export async function devopsConfiguration(
  query: DevOpsConfigQuery,
  root: string | undefined,
  tools: ToolRegistry,
  capture?: (id: string, doc: Fields) => void,
) {
  if (query?.kind !== "local" && query?.kind !== "github")
    throw new Error("DEVOPS_CONFIG_INPUT");
  if (query.kind === "local" && !root) throw new Error("DEVOPS_CONFIG_PROJECT");
  if (query.kind === "local" && query.workspace) {
    if (!root || path.relative(root, query.workspace.root) !== "")
      throw new Error("DEVOPS_PROFILE_WORKSPACE");
    if (query.workspace.branch) {
      const git = await tools.require("git");
      const branch = await execute(git, ["symbolic-ref", "--quiet", "--short", "HEAD"], root);
      if (branch.code || branch.stdout.trim() !== query.workspace.branch)
        throw new Error("DEVOPS_PROFILE_BRANCH " + query.workspace.branch);
    }
  }
  const inventory =
    query.kind === "local"
      ? await readProjectConfigs(
          root!,
          Array.isArray(query.drafts) ? query.drafts : [],
        )
      : await readGitHubConfigs(query.repository, query.ref, query.folder);
  const inputPath = (value: string | undefined) =>
    value
      ?.trim()
      .replaceAll("\\", "/")
      .replace(/^(?:\.\/)+/, "");
  const valuesFiles = [query.valuesFile, ...(query.valuesFiles ?? [])].flatMap(value => {
    const file = inputPath(value);
    return file ? [file] : [];
  });
  const overlay = inputPath(query.overlay);
  const chart = inputPath(query.chart)?.replace(/\/+$/, "");
  const release = query.release?.trim(), releaseNamespace = query.releaseNamespace?.trim();
  if (valuesFiles.some(value => !inventory.files.some(file => file.relativePath === value)))
    throw new Error("DEVOPS_VALUES");
  if ((release && !/^[a-z0-9](?:[a-z0-9.-]{0,51}[a-z0-9])?$/.test(release)) ||
      (releaseNamespace && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(releaseNamespace)) ||
      (overlay && (chart || release || valuesFiles.length))) throw new Error("DEVOPS_PROFILE_INPUT");
  const build = async (input: ConfigInventory, callback?: typeof capture) => {
    if (overlay) {
      const rendered = await renderOverlay(input, overlay, tools);
      return configurationGraph(
        { ...input, files: [] },
        [rendered],
        [],
        callback,
      );
    }
    const { rendered, notices } = await renderConfigurationCharts(
      input,
      tools,
      { valuesFiles, chart, release, releaseNamespace },
    );
    return configurationGraph(input, rendered, notices, callback);
  };
  const graph = await build(inventory, capture);
  if (query.kind === "local" && query.drafts.length && !capture) {
    const baseline = await build(await readProjectConfigs(root!, []));
    const edges = (snapshot: DevOpsSnapshot) => {
      const names = new Map(snapshot.nodes.map((n) => [n.id, n.name]));
      return new Map(
        snapshot.links.map((l) => [
          JSON.stringify(l),
          names.get(l.from) + " → " + names.get(l.to) + " (" + l.kind + ")",
        ]),
      );
    };
    const savedIds = new Set(baseline.nodes.map((n) => n.id));
    graph.comparison = {
      baseline: "disk",
      added: graph.nodes.filter((n) => !savedIds.has(n.id)).map((n) => n.id),
      unverified: [],
    };
    const before = edges(baseline),
      after = edges(graph);
    graph.changes = [
      ...[...after]
        .filter(([key]) => !before.has(key))
        .map(([, label]) => "+ " + label),
      ...[...before]
        .filter(([key]) => !after.has(key))
        .map(([, label]) => "− " + label),
    ];
  }
  return graph;
}
