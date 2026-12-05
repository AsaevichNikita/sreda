import { stringify } from "yaml";
import { kubeContainerFields, kubeContainers, kubePodSpecPath } from "../shared/kubernetes-containers";

type Fields = Record<string, unknown>;
const object = (value: unknown): Fields | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Fields : undefined;
const lastAppliedKey = "kubectl.kubernetes.io/last-applied-configuration";

function clean(document: Fields, includeNamespace: boolean): Fields {
  const { status, metadata, ...body } = document;
  const {
    uid, resourceVersion, generation, creationTimestamp, managedFields, selfLink,
    annotations: rawAnnotations, namespace, ...declaration
  } = object(metadata) ?? {};
  const {
    [lastAppliedKey]: lastApplied,
    "config.kubernetes.io/origin": origin,
    "deployment.kubernetes.io/revision": revision,
    ...annotations
  } = object(rawAnnotations) ?? {};
  return {
    ...body,
    metadata: {
      ...declaration,
      ...(includeNamespace && namespace !== undefined ? { namespace } : {}),
      ...(Object.keys(annotations).length ? { annotations } : {}),
    },
  };
}

function previousDeclaration(live: Fields): Fields | undefined {
  const metadata = object(live.metadata);
  const raw = object(metadata?.annotations)?.[lastAppliedKey];
  if (typeof raw !== "string") return;
  try {
    const previous = object(JSON.parse(raw));
    const old = object(previous?.metadata);
    if (previous && previous.kind === live.kind && previous.apiVersion === live.apiVersion &&
        old?.name === metadata?.name && (!old?.namespace || old.namespace === metadata?.namespace)) {
      return previous;
    }
  } catch {
    // The local declaration still defines the comparison when this annotation is invalid.
  }
}

function templateContainerBaseline(live: Fields): Fields | undefined {
  if (typeof live.kind !== "string" || live.kind === "Pod") return;
  const path = kubePodSpecPath(live.kind);
  const spec = path.reduce<Fields | undefined>((value, key) => object(value?.[key]), live);
  if (!spec) return;
  const lists: Record<string, { name: string; image?: string }[]> = {};
  for (const { kind, name, image } of kubeContainers(spec)) {
    (lists[kubeContainerFields[kind]] ??= []).push({ name, image });
  }
  // A controller template provides the container baseline even for Helm or SSA
  // objects that have no kubectl last-applied annotation.
  return path.reduceRight<Fields>((value, key) => ({ [key]: value }), lists);
}

// Use the paths declared now or in the last applied manifest. Keep the actual
// values from the API, including drift and removals of previously declared fields.
function declaredValues(live: unknown, desired: unknown, previous: unknown): unknown {
  if (Array.isArray(live)) {
    if ((desired !== undefined && !Array.isArray(desired)) ||
        (!Array.isArray(desired) && !Array.isArray(previous))) return live;
    const after = Array.isArray(desired) ? desired : [];
    const before = Array.isArray(previous) ? previous : [];
    const identifies = (item: unknown) => object(item)?.name;
    if ([...live, ...after, ...before].every((item) => typeof identifies(item) === "string")) {
      const byName = (list: unknown[]) => new Map(list.map(item => [identifies(item), item]));
      const currentItems = byName(after), previousItems = byName(before);
      return live.filter(item => currentItems.has(identifies(item)) || previousItems.has(identifies(item)))
        .map(item => declaredValues(item, currentItems.get(identifies(item)), previousItems.get(identifies(item))));
    }
    return live.map((item, index) => declaredValues(item, after[index], before[index]));
  }
  const fields = object(live);
  const expected = object(desired), old = object(previous);
  if (!fields || (desired !== undefined && !expected) || (!expected && !old)) return live;
  return Object.fromEntries(Object.entries(fields)
    .filter(([key]) => Object.hasOwn(expected ?? {}, key) || Object.hasOwn(old ?? {}, key))
    .map(([key, value]) => [key, declaredValues(value, expected?.[key], old?.[key])]));
}

export function kubernetesDiff(desired: Fields, live?: Fields) {
  const includeNamespace = Object.hasOwn(object(desired.metadata) ?? {}, "namespace");
  const declared = clean(desired, includeNamespace);
  const previous = live && previousDeclaration(live);
  const actual = live && declaredValues(
    clean(live, includeNamespace), declared,
    previous ? clean(previous, includeNamespace) : templateContainerBaseline(live),
  );
  const yaml = (value: unknown) => stringify(value, { sortMapEntries: true });
  return { original: live ? yaml(actual) : "", modified: yaml(declared) };
}
