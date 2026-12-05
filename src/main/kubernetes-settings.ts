import type { KubernetesSettingsPreview, KubernetesSettingChange } from "../shared/devops";
import {
  containerKey, kubeContainerFields, kubeContainerKinds, kubePodSpecPath, type KubeContainerRef,
} from "../shared/kubernetes-containers";
import { previousDeclaration } from "./kubernetes-diff";

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
const list = (value: unknown) => Array.isArray(value) ? value.map(fields) : [];
const text = (value: unknown) => typeof value === "string" ? value : "";
const number = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const named = (row: Fields) => text(row.name);
const scalable = new Set(["Deployment", "StatefulSet", "ReplicaSet", "ReplicationController", "Rollout"]);

type Entry = { key: string; label: string; signature: string; detail: string };
const entry = (key: string, label: string, detail: string, signature = detail): Entry =>
  ({ key, label, detail, signature });

const portKey = (port: Fields, value: number) => named(port) || `${value}/${text(port.protocol) || "TCP"}`;

function portEntries(spec: Fields, service: boolean, nodePorts?: Set<string>) {
  return list(spec.ports).flatMap(port => {
    const portNumber = number(service ? port.port : port.containerPort);
    if (!portNumber) return [];
    const protocol = text(port.protocol) || "TCP", key = portKey(port, portNumber);
    let detail = `${portNumber}/${protocol}`;
    if (service) {
      detail += ` (targetPort ${text(port.targetPort) || number(port.targetPort) || portNumber})`;
      if (number(port.nodePort) && (!nodePorts || nodePorts.has(key))) detail += ` · NodePort ${port.nodePort}`;
      if (text(port.appProtocol)) detail += ` · ${port.appProtocol}`;
    } else if (number(port.hostPort) || text(port.hostIP)) {
      const host = text(port.hostIP);
      detail += ` · host ${host.includes(":") ? "[" + host + "]" : host || "*"}:${number(port.hostPort) || "—"}`;
    }
    return [entry(key, key, detail)];
  });
}

function reference(value: unknown, kind: string) {
  const ref = fields(value);
  if (!named(ref)) return;
  const key = text(ref.key);
  return `${kind}/${ref.name}${key ? ":" + key : ""}${ref.optional === true ? " (optional)" : ""}`;
}

function environmentEntries(spec: Fields) {
  return list(spec.env).flatMap(env => {
    const name = named(env);
    if (!name) return [];
    const valueFrom = fields(env.valueFrom);
    const field = fields(valueFrom.fieldRef), resource = fields(valueFrom.resourceFieldRef);
    const detail = reference(valueFrom.secretKeyRef, "Secret") ??
      reference(valueFrom.configMapKeyRef, "ConfigMap") ??
      (field.fieldPath ? `fieldRef: ${text(field.fieldPath)}` : undefined) ??
      (resource.resource ? `resourceFieldRef: ${[resource.containerName, resource.resource].filter(Boolean).join("/")}${resource.divisor && resource.divisor !== "1" ? " ÷ " + resource.divisor : ""}` : undefined);
    return [entry(name, name, detail ?? "", JSON.stringify(detail === undefined ? ["literal", env.value ?? ""] : ["reference", detail]))];
  });
}

function environmentSources(spec: Fields) {
  return list(spec.envFrom).flatMap(source => {
    const secret = fields(source.secretRef), configMap = fields(source.configMapRef);
    const ref = named(secret) ? secret : configMap;
    const kind = named(secret) ? "Secret" : "ConfigMap";
    const detail = reference(ref, kind);
    if (!detail) return [];
    const name = kind + "/" + ref.name, prefix = text(source.prefix);
    return [entry(name + ":" + prefix, "envFrom · " + name, detail + (prefix ? " · prefix " + prefix : ""))];
  });
}

function collectChanges(
  changes: KubernetesSettingChange[], kind: KubernetesSettingChange["kind"],
  before: Entry[], after: Entry[], container?: KubeContainerRef, orderLabel?: string,
) {
  const byKey = new Map(before.map(row => [row.key, row]));
  const current = new Map(after.map(row => [row.key, row]));
  // Duplicate declarations can be invalid or order-dependent. Compare their
  // sequence directly, since matching them by name would drop an entry.
  if (byKey.size !== before.length || current.size !== after.length) {
    if (orderLabel && JSON.stringify(before) !== JSON.stringify(after)) {
      changes.push({ kind, container, name: orderLabel });
    }
    return;
  }
  for (const [key, row] of current) {
    const old = byKey.get(key);
    if (!old || old.signature !== row.signature) {
      changes.push({ kind, container, name: row.label, before: old?.detail, after: row.detail });
    }
  }
  for (const [key, row] of byKey) {
    if (!current.has(key)) changes.push({ kind, container, name: row.label, before: row.detail });
  }
  if (!orderLabel) return;
  const orderAfter = after.filter(row => byKey.has(row.key));
  if (before.filter(row => current.has(row.key)).some((row, i) => row.key !== orderAfter[i]?.key))
    changes.push({ kind, container, name: orderLabel, order: true });
}

export function kubernetesPodSpec(document: Fields, kind: string) {
  return kubePodSpecPath(kind).reduce((value, key) => fields(value[key]), document);
}

function containerSpecs(pod: Fields) {
  const containers = new Map<string, { ref: KubeContainerRef; spec: Fields }>();
  for (const kind of kubeContainerKinds) {
    for (const spec of list(pod[kubeContainerFields[kind]])) {
      const name = named(spec);
      if (!name) continue;
      const ref = { kind, name };
      containers.set(containerKey(ref), { ref, spec });
    }
  }
  return containers;
}

export function kubernetesSettings(id: string, desired: Fields, live: Fields): KubernetesSettingsPreview {
  const changes: KubernetesSettingChange[] = [];
  const result: KubernetesSettingsPreview = { id, fields: changes };
  const kind = text(desired.kind);
  if (kind === "Service") {
    const after = portEntries(fields(desired.spec), true);
    // Kubernetes can allocate NodePorts automatically. Preserve an allocated
    // port when the local declaration does not specify a NodePort.
    const declaredNodePorts = new Set([
      ...list(fields(desired.spec).ports),
      ...list(fields(previousDeclaration(live)?.spec).ports),
    ].filter(p => number(p.nodePort) && number(p.port)).map(p => portKey(p, number(p.port)!)));
    const before = portEntries(fields(live.spec), true, declaredNodePorts);
    collectChanges(changes, "port", before, after);
    return result;
  }
  if (scalable.has(kind)) {
    const before = number(fields(live.spec).replicas) ?? 1;
    const desiredSpec = fields(desired.spec);
    const after = Object.hasOwn(desiredSpec, "replicas")
      ? number(desiredSpec.replicas)
      : number(fields(previousDeclaration(live)?.spec).replicas) === undefined ? undefined : 1;
    if (after !== undefined && before !== after) result.replicas = { before, after };
  }
  const before = containerSpecs(kubernetesPodSpec(live, kind));
  const after = containerSpecs(kubernetesPodSpec(desired, kind));
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key), next = after.get(key);
    if (kind === "Pod" && !next) continue; // An admission webhook may have injected it.
    const ref = (next ?? old)!.ref, a = old?.spec ?? {}, b = next?.spec ?? {};
    collectChanges(changes, "port", portEntries(a, false), portEntries(b, false), ref);
    collectChanges(changes, "environment", environmentEntries(a), environmentEntries(b), ref, "env");
    collectChanges(changes, "environment", environmentSources(a), environmentSources(b), ref, "envFrom");
  }
  return result;
}
