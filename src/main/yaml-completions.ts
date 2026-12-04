import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import { infrastructureNames, infrastructureProfile } from "../shared/infrastructure";
import { schemaFile } from "./infrastructure";
import { dereference, schemaSnapshot, type Schema } from "./schema-diagnostics";

type Position = { line: number; character: number };
type Path = (string | number)[];
type Scalar = string | boolean | number | null;
type Candidate = { label: string; insert: string; description?: string; kind: number };

const marker = "__sreda_completion__";
const separator = /^(?:---|\.\.\.)(?:[ \t]|$)/;
const resourceVersion = /^apiVersion:[ \t]*['"]?(?:[\w.-]+\/)?v\d/i;
const definitions = new Map<string, Map<string, string>>();

function catalog(schema: Schema) {
  if (!definitions.size) {
    for (const variant of schema.oneOf ?? []) {
      const tags = variant.allOf?.[1]?.properties;
      const api = tags?.apiVersion?.const, kind = tags?.kind?.const;
      const ref = variant.allOf?.[0]?.$ref;
      if (typeof api !== "string" || typeof kind !== "string" || !ref) continue;
      let group = definitions.get(api);
      if (!group) definitions.set(api, group = new Map());
      group.set(kind, ref);
    }
  }
  return definitions;
}

const extensionKinds = new Map([
  ["argoproj.io/v1alpha1", ["Application", "ApplicationSet", "AppProject"]],
  ["monitoring.coreos.com/v1", ["PrometheusRule", "ServiceMonitor", "PodMonitor"]],
  ["kustomize.config.k8s.io/v1beta1", ["Kustomization"]],
]);

function location(node: unknown, path: Path = []): { path: Path; siblings?: Set<string> } | undefined {
  if (isScalar(node) && node.value === marker) return { path };
  if (isMap(node)) {
    const siblings = new Set(node.items.flatMap(({ key }) =>
      isScalar(key) && typeof key.value === "string" ? [key.value] : [],
    ));
    if (siblings.has(marker)) return { path, siblings };
    for (const { key, value } of node.items) {
      if (!isScalar(key) || typeof key.value !== "string") continue;
      const found = location(value, [...path, key.value]);
      if (found) return found;
    }
  } else if (isSeq(node)) {
    for (const [index, item] of node.items.entries()) {
      const found = location(item, [...path, index]);
      if (found) return found;
    }
  }
}

function variants(root: Schema, node: Schema, seen = new Set<Schema>()): Schema[] {
  if (seen.has(node)) return [];
  seen.add(node);
  const resolved = node.$ref && dereference(root, node.$ref);
  return [
    node,
    ...(resolved ? variants(root, resolved, seen) : []),
    ...[node.allOf, node.oneOf, node.anyOf].flatMap(branches =>
      (branches ?? []).flatMap(branch => variants(root, branch, seen)),
    ),
  ];
}

function schemasAt(root: Schema, schema: Schema, path: Path) {
  let definitions = [schema];
  for (const part of path) {
    definitions = [...new Set(definitions.flatMap(definition =>
      variants(root, definition).flatMap(node => {
        if (typeof part === "number") return node.items ? [node.items] : [];
        if (node.properties && Object.hasOwn(node.properties, part)) return [node.properties[part]];
        const patterns = Object.entries(node.patternProperties ?? {})
          .filter(([pattern]) => new RegExp(pattern).test(part)).map(([, value]) => value);
        if (patterns.length) return patterns;
        return typeof node.additionalProperties === "object" ? [node.additionalProperties] : [];
      }),
    ))];
    if (!definitions.length) break;
  }
  return definitions.flatMap(node => variants(root, node));
}

// The Kubernetes OpenAPI snapshot describes these enum values in prose.
const protocols = ["TCP", "UDP", "SCTP"];
const kubeFieldValues: Record<string, Record<string, string[]>> = {
  "core.v1.PodSpec": {
    restartPolicy: ["Always", "OnFailure", "Never"],
    dnsPolicy: ["ClusterFirst", "ClusterFirstWithHostNet", "Default", "None"],
  },
  "core.v1.Container": { imagePullPolicy: ["Always", "IfNotPresent", "Never"] },
  "core.v1.ServiceSpec": {
    type: ["ClusterIP", "ExternalName", "LoadBalancer", "NodePort"],
    sessionAffinity: ["None", "ClientIP"],
    internalTrafficPolicy: ["Cluster", "Local"],
    externalTrafficPolicy: ["Cluster", "Local"],
    ipFamilyPolicy: ["SingleStack", "PreferDualStack", "RequireDualStack"],
  },
  "core.v1.ServicePort": { protocol: protocols },
  "core.v1.ContainerPort": { protocol: protocols },
  "networking.v1.NetworkPolicyPort": { protocol: protocols },
  "core.v1.VolumeMount": { mountPropagation: ["None", "HostToContainer", "Bidirectional"] },
  "core.v1.Toleration": {
    operator: ["Equal", "Exists"],
    effect: ["NoSchedule", "PreferNoSchedule", "NoExecute"],
  },
  "core.v1.PersistentVolumeClaimSpec": { volumeMode: ["Filesystem", "Block"] },
  "core.v1.PersistentVolumeSpec": { volumeMode: ["Filesystem", "Block"], persistentVolumeReclaimPolicy: ["Retain", "Delete", "Recycle"] },
  "apps.v1.DeploymentStrategy": { type: ["Recreate", "RollingUpdate"] },
  "apps.v1.DaemonSetUpdateStrategy": { type: ["OnDelete", "RollingUpdate"] },
  "apps.v1.StatefulSetUpdateStrategy": { type: ["OnDelete", "RollingUpdate"] },
  "apps.v1.StatefulSetSpec": { podManagementPolicy: ["OrderedReady", "Parallel"] },
  "batch.v1.CronJobSpec": { concurrencyPolicy: ["Allow", "Forbid", "Replace"] },
  "batch.v1.JobSpec": { completionMode: ["NonIndexed", "Indexed"] },
  "storage.v1.StorageClass": { reclaimPolicy: ["Delete", "Retain"], volumeBindingMode: ["Immediate", "WaitForFirstConsumer"] },
};
const composeServiceValues: Record<string, string[]> = {
  restart: ["no", "always", "on-failure", "unless-stopped"],
  "deploy.mode": ["replicated", "global", "replicated-job", "global-job"],
  "deploy.endpoint_mode": ["vip", "dnsrr"],
  "deploy.restart_policy.condition": ["none", "on-failure", "any"],
  "deploy.update_config.order": ["start-first", "stop-first"],
  "deploy.rollback_config.order": ["start-first", "stop-first"],
};

function scalarText(value: Scalar, quote: string) {
  if (quote === "'") return String(value).replaceAll("'", "''");
  if (quote === '"') return JSON.stringify(String(value)).slice(1, -1);
  return typeof value === "string" && /^[\w][\w./-]*$/.test(value) &&
    !/^(?:yes|no|on|off|true|false|null|[+-]?\d+(?:\.\d+)?)$/i.test(value) ? value : JSON.stringify(value);
}

export function yamlSchemaCompletions(file: string, text: string, position: Position, helm: boolean) {
  if (text.length > 1_000_000) return;
  const lines = text.split(/\r?\n/);
  const line = lines[position.line];
  if (line === undefined || position.character > line.length) return;
  const before = line.slice(0, position.character), after = line.slice(position.character);
  const value = /^ *(?:- +)?[\w."'-]+:([ \t]*)(["']?)([\w./-]*)$/.exec(before);
  const key = !value && /^ *(?:- +)?([\w.-]*)$/.exec(before);
  if (!value && !key) return;
  const quote = value?.[2] ?? "";
  const prefix = value?.[3] ?? (key ? key[1] : "");
  const trailing = (value ? /^[\w./-]*/ : /^[\w.-]*/).exec(after)![0];
  const start = position.character - prefix.length, end = position.character + trailing.length;
  const hasColon = /^[ \t]*:/.test(line.slice(end));
  let from = position.line, to = position.line + 1;
  while (from > 0 && !separator.test(lines[from - 1])) from--;
  while (to < lines.length && !separator.test(lines[to])) to++;
  // Keep the new resource's context while the user is still typing its header.
  let resourceStart = -1;
  for (let i = from; i <= position.line; i++) {
    if (!resourceVersion.test(lines[i])) continue;
    if (resourceStart !== -1) from = i;
    resourceStart = i;
  }
  const scope = lines.slice(from, to);
  const document = scope.join("\n");
  if (/yaml-language-server:\s*\$schema=|^\$schema:/m.test(document)) return;
  const profile = infrastructureProfile(file, document)
    ?? (/^apiVersion:/m.test(document) ? "kubernetes" : undefined);
  if (!profile) return;
  const suffix = value
    ? line.slice(end + (quote && line[end] === quote ? 1 : 0))
    : line.slice(end);
  const gap = value && !value[1] && !quote ? " " : "";
  scope[position.line - from] = line.slice(0, start - quote.length) +
    (value ? (!value[1] ? " " : "") + JSON.stringify(marker) + suffix
      : marker + (hasColon ? "" : ": null") + suffix);
  const input = scope.join("\n");
  const parsed = parseDocument(helm ? input.replace(/{{-?[\s\S]*?-?}}/g, (template, offset) =>
    input.slice(input.lastIndexOf("\n", offset - 1) + 1, offset).trim() ? "sreda-template-value" : ""
  ) : input, { logLevel: "silent" });
  const target = location(parsed.contents);
  if (!target || (!value && !target.siblings)) return;
  const version = isMap(parsed.contents) ? parsed.get("apiVersion") : undefined;
  const kind = isMap(parsed.contents) ? parsed.get("kind") : undefined;
  const leaf = target.path.at(-1);
  const values = (items: Scalar[], description?: string): Candidate[] => items.map(item =>
    ({ label: String(item), insert: gap + scalarText(item, quote), kind: 12, description }));
  const source = infrastructureNames[profile] ?? "Kubernetes";
  const candidates: Candidate[] = [];
  const kubernetes = profile === "kubernetes" || profile.startsWith("argocd-") || profile.startsWith("prometheus-oper") ||
    profile === "prometheus-monitors" || profile === "kustomize";
  let exclusive = false;
  try {
    if (kubernetes && value && target.path.length === 1 && (leaf === "kind" || leaf === "apiVersion")) {
      const types = catalog(schemaSnapshot(schemaFile("kubernetes")));
      const groups = new Map<string, readonly string[]>([
        ...[...types].map(([api, kinds]): [string, string[]] => [api, [...kinds.keys()]]),
        ...extensionKinds,
      ]);
      const matching = leaf === "kind" && typeof version === "string" ? groups.get(version) : undefined;
      if (leaf === "kind") {
        candidates.push(...values(matching ? [...matching] : version ? [] : [...new Set([...groups.values()].flat())]));
        exclusive = matching !== undefined;
      } else {
        const apis = [...groups].filter(([, kinds]) => !kind || typeof kind !== "string" || kinds.includes(kind));
        candidates.push(...values((apis.length ? apis.map(([api]) => api) : [...groups.keys()])));
        exclusive = apis.length > 0;
      }
    } else {
      const root = schemaSnapshot(schemaFile(profile));
      let schema = root;
      if (profile === "kubernetes") {
        const ref = typeof kind === "string" && typeof version === "string" ? catalog(root).get(version)?.get(kind) : undefined;
        if (ref) schema = { $ref: ref };
        else schema = { properties: {
          apiVersion: { type: "string" },
          kind: { type: "string" },
          metadata: { $ref: "#/definitions/io.k8s.apimachinery.pkg.apis.meta.v1.ObjectMeta" },
        } };
      }
      const applicable = schemasAt(root, schema, target.path);
      if (profile === "kubernetes" && schema.$ref && !value &&
          applicable.some(field => field.properties) &&
          applicable.every(field => !field.additionalProperties && !field.patternProperties)) {
        exclusive = true;
      }
      if (value) {
        for (const field of applicable) {
          const known = [field.const, ...(field.enum ?? []), field.default, ...(field.type === "boolean" ? [true, false] : [])]
            .filter((v): v is Scalar => v === null || typeof v === "string" || typeof v === "boolean" || typeof v === "number");
          candidates.push(...values(known, field.markdownDescription ?? field.description));
        }
        if (profile === "compose" && target.path[0] === "services") {
          const field = target.path.slice(2).join(".");
          if (Object.hasOwn(composeServiceValues, field)) candidates.push(...values(composeServiceValues[field]));
        }
        if (profile === "kubernetes" && typeof leaf === "string") {
          for (const parent of schemasAt(root, schema, target.path.slice(0, -1))) {
            const fixed = parent.$ref?.split("/").at(-1)?.replace(/^io\.k8s\.api\./, "");
            if (leaf === "restartPolicy" && fixed === "core.v1.PodSpec") {
              const accepted = kind === "Job" || kind === "CronJob" ? ["OnFailure", "Never"]
                : kind === "Pod" || kind === "PodTemplate" ? kubeFieldValues[fixed][leaf] : ["Always"];
              candidates.push(...values(accepted));
            } else if (fixed && Object.hasOwn(kubeFieldValues, fixed) && Object.hasOwn(kubeFieldValues[fixed], leaf)) {
              candidates.push(...values(kubeFieldValues[fixed][leaf]));
            }
          }
        }
      } else for (const field of applicable) {
        for (const [label, child] of Object.entries(field.properties ?? {})) {
          if (target.siblings?.has(label)) continue;
          candidates.push({ label, insert: scalarText(label, "") + (hasColon ? "" : ": "), kind: 10,
            description: child.markdownDescription ?? child.description });
        }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const range = { start: { line: position.line, character: start }, end: { line: position.line, character: end } };
  const matches = candidates.filter(item => item.label.toLowerCase().startsWith(prefix.toLowerCase()));
  return {
    exclusive,
    items: [...new Map(matches.map(item => [item.label, item])).values()].map(item => ({
      label: item.label,
      kind: item.kind,
      detail: source,
      documentation: item.description,
      textEdit: { range, newText: item.insert },
      data: { sredaYamlSchema: true },
    })),
  };
}
