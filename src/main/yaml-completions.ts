import { CST, isMap, isScalar, isSeq, Lexer, parseDocument } from "yaml";
import { infrastructureNames, infrastructureProfile } from "../shared/infrastructure";
import { schemaFile } from "./infrastructure";
import { schemaSnapshot } from "./schema-diagnostics";
import { schemasAt, type Schema } from "../shared/config-schema";
import { bundledCustomResources, yamlCompletionOverlays, yamlCompletionSchemas } from "./config-completion-schemas";
import type { KubernetesSchemas } from "./kubernetes-completion-schemas";

type Position = { line: number; character: number };
type Path = (string | number)[];
type Scalar = string | boolean | number | null;
type Candidate = { label: string; insert: string; description?: string; kind: number; unquote?: boolean };

const marker = "__sreda_completion__";
const separator = /^(?:---|\.\.\.)(?:[ \t]|$)/;
const resourceVersion = /^apiVersion:[ \t]*['"]?(?:[\w.-]+\/)?v\d/i;
const definitions = new Map<string, Map<string, string>>();

function kubernetesProfile(profile: string | undefined) {
  return profile === "kubernetes" || profile === "kustomize" || profile === "prometheus-monitors" ||
    !!profile?.startsWith("argocd-") || !!profile?.startsWith("prometheus-oper");
}

function flowEntry(previous: string[], line: string) {
  if (!/[{\[]/.test(line) && !previous.some(row => /\{[^}]*$|\[[^\]]*$/.test(row))) return;
  const completedLines = previous.length ? previous.join("\n") + "\n" : "";
  const stack: { sequence: boolean; entry: number }[] = [];
  let end = 0;
  for (const token of new Lexer().lex(completedLines + line)) {
    const type = CST.tokenType(token);
    if (type === "flow-error-end") stack.length = 0;
    if (type === "doc-mode" || type === "scalar" || type === "flow-error-end") continue;
    end += token.length;
    if (type === "flow-map-start" || type === "flow-seq-start") {
      stack.push({ sequence: type === "flow-seq-start", entry: end });
    } else if (type === "flow-map-end" || type === "flow-seq-end") {
      stack.pop();
    } else if (type === "comma" && stack.length) {
      stack.at(-1)!.entry = end;
    }
  }
  const current = stack.at(-1);
  if (current) return { text: line.slice(Math.max(0, current.entry - completedLines.length)), sequence: current.sequence };
}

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


// The Kubernetes OpenAPI snapshot describes these enum values in prose.
const protocols = ["TCP", "UDP", "SCTP"];
const accessModes = ["ReadWriteOnce", "ReadOnlyMany", "ReadWriteMany", "ReadWriteOncePod"];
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
  "networking.v1.NetworkPolicySpec": { policyTypes: ["Ingress", "Egress"] },
  "v1.LabelSelectorRequirement": { operator: ["In", "NotIn", "Exists", "DoesNotExist"] },
  "io.k8s.apiextensions-apiserver.pkg.apis.apiextensions.v1.JSONSchemaProps": {
    type: ["object", "array", "string", "number", "integer", "boolean"],
  },
  "core.v1.VolumeMount": { mountPropagation: ["None", "HostToContainer", "Bidirectional"] },
  "core.v1.Toleration": {
    operator: ["Equal", "Exists"],
    effect: ["NoSchedule", "PreferNoSchedule", "NoExecute"],
  },
  "core.v1.PersistentVolumeClaimSpec": { volumeMode: ["Filesystem", "Block"], accessModes },
  "core.v1.PersistentVolumeSpec": { volumeMode: ["Filesystem", "Block"], persistentVolumeReclaimPolicy: ["Retain", "Delete", "Recycle"], accessModes },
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
  pull_policy: ["always", "never", "missing", "build", "daily", "weekly"],
  "ports.mode": ["host", "ingress"],
  "ports.protocol": ["tcp", "udp"],
  "volumes.type": ["volume", "bind", "tmpfs", "image", "npipe", "cluster"],
  "volumes.bind.propagation": ["private", "rprivate", "shared", "rshared", "slave", "rslave"],
  "volumes.bind.selinux": ["z", "Z"],
  "deploy.mode": ["replicated", "global", "replicated-job", "global-job"],
  "deploy.endpoint_mode": ["vip", "dnsrr"],
  "deploy.restart_policy.condition": ["none", "on-failure", "any"],
  "deploy.update_config.order": ["start-first", "stop-first"],
  "deploy.rollback_config.order": ["start-first", "stop-first"],
};

const composeReferences: Record<string, string> = {
  depends_on: "services", networks: "networks", "secrets.source": "secrets", secrets: "secrets",
  "configs.source": "configs", configs: "configs", "volumes.source": "volumes",
};

const quotaResources = ["cpu", "memory", "pods", "services", "services.loadbalancers", "services.nodeports",
  "configmaps", "secrets", "replicationcontrollers", "resourcequotas", "persistentvolumeclaims", "requests.cpu",
  "requests.memory", "requests.storage", "requests.ephemeral-storage", "limits.cpu", "limits.memory",
  "limits.ephemeral-storage"];
const syncOptions = ["CreateNamespace", "PruneLast", "ApplyOutOfSyncOnly", "ServerSideApply", "Replace", "Force",
  "FailOnSharedResource", "RespectIgnoreDifferences", "SkipDryRunOnMissingResource"].map(key => `${key}=true`);

function composeReferenceNames(doc: ReturnType<typeof parseDocument>, path: Path, keys: boolean) {
  const [section, owner, relation, item] = path;
  if ((section !== "services" && section !== "jobs") || typeof owner !== "string") return [];
  const field = path.slice(2).filter(part => typeof part === "string").join(".");
  if (!Object.hasOwn(composeReferences, field)) return [];
  const mapping = relation === "depends_on" || relation === "networks";
  if (keys ? !mapping || path.length !== 3 : typeof item !== "number") return [];
  if (field === "volumes.source" && doc.getIn([section, owner, relation, item, "type"]) !== "volume") return [];
  const definitions = doc.get(composeReferences[field], true);
  if (!isMap(definitions)) return [];
  return definitions.items.flatMap(({ key }) => isScalar(key) && typeof key.value === "string" &&
    (relation !== "depends_on" || section !== "services" || key.value !== owner) ? [key.value] : []);
}

function scalarText(value: Scalar, quote: string) {
  if (quote === "'") return String(value).replaceAll("'", "''");
  if (quote === '"') return JSON.stringify(String(value)).slice(1, -1);
  return typeof value === "string" && /^[\w][\w./-]*$/.test(value) &&
    !/^(?:yes|no|on|off|true|false|null|[+-]?\d+(?:\.\d+)?)$/i.test(value) ? value : JSON.stringify(value);
}

export function yamlCompletionInComment(text: string, position: Position) {
  if (text.length > 1_000_000) return false;
  const prefix = text.split(/\r?\n/, position.line + 1)[position.line]?.slice(0, position.character);
  if (!prefix?.includes("#")) return false;
  return [...new Lexer().lex(prefix)].some(token => CST.tokenType(token) === "comment");
}

export function yamlSchemaCompletions(file: string, text: string, position: Position, helm: boolean, helmValues?: Schema, customResources?: KubernetesSchemas) {
  if (text.length > 1_000_000) return;
  const lines = text.split(/\r?\n/);
  const line = lines[position.line];
  if (line === undefined || position.character > line.length) return;
  const before = line.slice(0, position.character), after = line.slice(position.character);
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
  const flow = flowEntry(scope.slice(0, position.line - from), before);
  const entry = flow?.text ?? before;
  const value = /^ *(?:- +)?[\w./"'-]+:([ \t]*)(["']?)([\w./=-]*)$/.exec(entry);
  const key = !value && !flow?.sequence && /^ *(?:- +)?(["']?)([\w./-]*)$/.exec(entry);
  const item = !value && (flow?.sequence ? /^ *(["']?)([\w./=-]*)$/ : /^ *- +(["']?)([\w./=-]*)$/).exec(entry);
  if (!value && !key && !item) return;
  const quote = value?.[2] ?? (item ? item[1] : key ? key[1] : "");
  const prefix = value?.[3] ?? (item ? item[2] : key ? key[2] : "");
  const trailing = /^[\w./=-]*/.exec(after)![0];
  const start = position.character - prefix.length, end = position.character + trailing.length;
  const closingQuote = quote && line[end] === quote ? 1 : 0;
  const hasColon = /^[ \t]*:/.test(line.slice(end + closingQuote));
  const scalarItem = !!item && !hasColon;
  const replaceQuotedKey = !value && !scalarItem && !!quote;
  const document = scope.join("\n");
  if (/yaml-language-server:\s*\$schema=|^\$schema:/m.test(document)) return;
  let profile = helmValues ? "helm-values" : infrastructureProfile(file, document);
  if (!profile && /^apiVersion:/m.test(document)) profile = "kubernetes";
  if (!profile && key && scope.every((row, i) => row.trim() === "" || i === position.line - from)) {
    let previous = from - 2;
    while (previous >= 0 && !separator.test(lines[previous])) previous--;
    const adjacent = from > 1 && kubernetesProfile(infrastructureProfile(file, lines.slice(previous + 1, from - 1).join("\n")));
    if (adjacent || /^ki(?:n(?:d)?)?$/i.test(prefix) || prefix.length >= 4 && "apiversion".startsWith(prefix.toLowerCase())) profile = "kubernetes";
  }
  if (!profile) return;
  const suffix = line.slice(end + closingQuote);
  const gap = value && !value[1] && !quote ? " " : "";
  scope[position.line - from] = line.slice(0, start - quote.length) +
    (value || scalarItem ? (value && !value[1] ? " " : "") + JSON.stringify(marker) + suffix
      : marker + (hasColon ? "" : ": null") + suffix);
  const input = scope.join("\n");
  const parsed = parseDocument(helm || profile === "helmfile" ? input.replace(/{{-?[\s\S]*?-?}}/g, (_template, offset) =>
    input.slice(input.lastIndexOf("\n", offset - 1) + 1, offset).trim() ? "sreda-template-value" : ""
  ) : input, { logLevel: "silent" });
  const target = location(parsed.contents);
  if (!target || (!value && !scalarItem && !target.siblings)) return;
  const version = isMap(parsed.contents) ? parsed.get("apiVersion") : undefined;
  const kind = isMap(parsed.contents) ? parsed.get("kind") : undefined;
  const leaf = target.path.at(-1);
  const values = (items: Scalar[], description?: string): Candidate[] => items.map(item => {
    const unquote = !!quote && typeof item !== "string";
    const addQuote = !!quote && !closingQuote && !unquote;
    const space = unquote && value && !value[1] ? " " : gap;
    return { label: String(item), insert: space + scalarText(item, unquote ? "" : quote) + (addQuote ? quote : ""),
      kind: 12, description, unquote };
  });
  const source = infrastructureNames[profile] ?? "Kubernetes";
  const candidates: Candidate[] = [];
  const kubernetes = kubernetesProfile(profile);
  const bundled = typeof version === "string" && Object.hasOwn(bundledCustomResources, version) ? bundledCustomResources[version] : undefined;
  const custom = profile === "kubernetes" && typeof version === "string" && typeof kind === "string"
    ? customResources?.get(version)?.get(kind) ?? (bundled && Object.hasOwn(bundled, kind) ? bundled[kind] : undefined) : undefined;
  const header = kubernetes && value && target.path.length === 1 && (leaf === "kind" || leaf === "apiVersion");
  let exclusive = false;
  let lookupCustom = false;
  try {
    if (header) {
      const types = catalog(schemaSnapshot(schemaFile("kubernetes")));
      const groups = new Map<string, readonly string[]>([
        ...[...types].map(([api, kinds]): [string, string[]] => [api, [...kinds.keys()]]),
        ...extensionKinds,
        ...Object.entries(bundledCustomResources).map(([api, kinds]): [string, string[]] => [api, Object.keys(kinds)]),
      ]);
      lookupCustom = !customResources && (leaf === "apiVersion" || typeof version !== "string" || !types.has(version));
      for (const [api, kinds] of customResources ?? []) {
        groups.set(api, [...new Set([...(groups.get(api) ?? []), ...kinds.keys()])]);
      }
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
      const root = profile === "helm-values" && helmValues ? helmValues
        : Object.hasOwn(yamlCompletionSchemas, profile) ? yamlCompletionSchemas[profile] : schemaSnapshot(schemaFile(profile));
      let schema = root;
      if (profile === "kubernetes") {
        const ref = typeof kind === "string" && typeof version === "string" ? catalog(root).get(version)?.get(kind) : undefined;
        lookupCustom = !customResources && !ref && typeof kind === "string" && typeof version === "string" && version.includes("/");
        schema = ref ? { $ref: ref } : { properties: {
          apiVersion: { type: "string" },
          kind: { type: "string" },
          metadata: { $ref: "#/definitions/io.k8s.apimachinery.pkg.apis.meta.v1.ObjectMeta" },
        } };
      }
      const overlay = (!schema.$ref ? custom : undefined) ??
        (Object.hasOwn(yamlCompletionOverlays, profile) ? yamlCompletionOverlays[profile] : undefined);
      const applicable = [...schemasAt(root, schema, target.path), ...(overlay ? schemasAt(overlay, overlay, target.path) : [])];
      const monitor = profile === "prometheus-monitors" && (kind === "ServiceMonitor" || kind === "PodMonitor")
        ? schemaSnapshot(schemaFile(kind === "ServiceMonitor" ? "servicemonitors-spec" : "podmonitors-spec")) : undefined;
      const monitorSpec = monitor && target.path[0] === "spec";
      if (monitorSpec) applicable.push(...schemasAt(monitor, monitor, target.path.slice(1)));
      const kubernetesKeys = profile === "kubernetes" && (schema.$ref || custom || !target.path.length || target.path[0] === "metadata");
      if ((monitorSpec || kubernetesKeys) && !value &&
          applicable.some(field => field.properties) &&
          applicable.every(field => !field.additionalProperties && !field.patternProperties && !field["x-kubernetes-preserve-unknown-fields"])) {
        exclusive = true;
      }
      if (value || scalarItem) {
        for (const field of applicable) {
          const known = [field.const, ...(field.enum ?? []), field.default, ...(field.type === "boolean" ? [true, false] : [])]
            .filter((v): v is Scalar => v === null || typeof v === "string" || typeof v === "boolean" || typeof v === "number");
          candidates.push(...values(known, field.markdownDescription ?? field.description));
        }
        if (profile === "compose" && (target.path[0] === "services" || target.path[0] === "jobs")) {
          const field = target.path.slice(2).filter(part => typeof part === "string").join(".");
          if (Object.hasOwn(composeServiceValues, field)) candidates.push(...values(composeServiceValues[field]));
          candidates.push(...values(composeReferenceNames(parsed, target.path, false)));
        }
        if (profile === "argocd-application" && target.path.slice(0, -1).join(".") === "spec.syncPolicy.syncOptions") {
          candidates.push(...values(syncOptions));
        }
        if (monitor && leaf === "scheme") candidates.push(...values(["http", "https"]));
        const yamlField = typeof leaf === "number" ? target.path.at(-2) : leaf;
        if (profile === "kubernetes" && typeof yamlField === "string") {
          for (const parent of schemasAt(root, schema, target.path.slice(0, typeof leaf === "number" ? -2 : -1))) {
            const fixed = parent.$ref?.split("/").at(-1)?.replace(/^io\.k8s\.(?:api\.|apimachinery\.pkg\.apis\.meta\.)/, "");
            if (yamlField === "restartPolicy" && fixed === "core.v1.PodSpec") {
              const accepted = kind === "Job" || kind === "CronJob" ? ["OnFailure", "Never"]
                : kind === "Pod" || kind === "PodTemplate" ? kubeFieldValues[fixed][yamlField] : ["Always"];
              candidates.push(...values(accepted));
            } else if (fixed && Object.hasOwn(kubeFieldValues, fixed) && Object.hasOwn(kubeFieldValues[fixed], yamlField)) {
              candidates.push(...values(kubeFieldValues[fixed][yamlField]));
            }
          }
        }
      }
      const insertKey = (label: string) => (replaceQuotedKey ? quote + scalarText(label, quote) + quote : scalarText(label, "")) + (hasColon ? "" : ": ");
      if (!value && (!quote || replaceQuotedKey)) for (const field of applicable) {
        for (const [label, child] of Object.entries(field.properties ?? {})) {
          if (target.siblings?.has(label)) continue;
          candidates.push({ label, insert: insertKey(label), kind: 10,
            description: child.markdownDescription ?? child.description });
        }
      }
      if (profile === "compose" && target.siblings) {
        for (const label of composeReferenceNames(parsed, target.path, true)) {
          if (!target.siblings.has(label)) candidates.push({ label, insert: insertKey(label), kind: 10 });
        }
      }
      if (profile === "kubernetes" && kind === "ResourceQuota" && target.siblings && target.path.join(".") === "spec.hard") {
        for (const label of quotaResources) {
          if (!target.siblings.has(label)) candidates.push({ label, insert: insertKey(label), kind: 10 });
        }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const range = (replaceQuotes: boolean) => ({
    start: { line: position.line, character: start - (replaceQuotes ? 1 : 0) },
    end: { line: position.line, character: end + (replaceQuotes ? closingQuote : 0) },
  });
  const matches = candidates.filter(item => item.label.toLowerCase().startsWith(prefix.toLowerCase()));
  return {
    exclusive,
    ...(lookupCustom ? { lookupCustom } : {}),
    items: [...new Map(matches.map(item => [item.label, item])).values()].map(item => ({
      label: item.label,
      filterText: replaceQuotedKey || item.unquote ? quote + item.label : undefined,
      kind: item.kind,
      detail: source,
      documentation: item.description,
      textEdit: { range: range(replaceQuotedKey || !!item.unquote), newText: item.insert },
      data: { sredaYamlSchema: true },
    })),
  };
}
