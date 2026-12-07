import type { DevOpsLink, DevOpsNode, DevOpsSnapshot, KubernetesSettingsPreview } from "../shared/devops";
import { workloadKey } from "./devops-layout";
import { containerKey, type KubeContainer } from "../shared/kubernetes-containers";

export type ContainerChange = {
  action: "add" | "remove" | "image";
  container: KubeContainer;
  previousImage?: string;
};

type ContainerPreview = {
  manifest: DevOpsNode;
  local: ContainerChange[];
  template: ContainerChange[];
};

function containerChanges(
  before: KubeContainer[],
  after: KubeContainer[],
  removable?: Set<string>,
): ContainerChange[] {
  const changes: ContainerChange[] = [];
  const previous = new Map(before.map(container => [containerKey(container), container]));
  for (const container of after) {
    const key = containerKey(container);
    const old = previous.get(key);
    if (!old) changes.push({ action: "add", container });
    else if (old.image && container.image && old.image !== container.image) {
      changes.push({ action: "image", container, previousImage: old.image });
    }
    previous.delete(key);
  }
  for (const [key, container] of previous) {
    if (!removable || removable.has(key)) changes.push({ action: "remove", container });
  }
  return changes;
}

const resourceKey = (node: DevOpsNode) =>
  JSON.stringify([node.scope ?? "default", node.resourceKind ?? (node.kind === "pod" ? "Pod" : node.kind === "service" ? "Service" : ""), node.name]);

export function profileSourceMatches(live: DevOpsNode[], plan: DevOpsSnapshot | null) {
  const verified = new Set(plan?.comparison?.matched);
  const resources = new Map<string, DevOpsNode | null>();
  const key = (scope: string | undefined, group: string | undefined, kind: string | undefined, name: string) =>
    JSON.stringify([scope || "default", group || "", kind, name]);
  for (const candidate of plan?.nodes ?? []) {
    if (!verified.has(candidate.id)) continue;
    const identity = key(candidate.scope, candidate.apiGroup, candidate.resourceKind, candidate.name);
    resources.set(identity, resources.has(identity) ? null : candidate);
  }
  const result = new Map<string, DevOpsNode>();
  for (const node of live) {
    const [ownerKind, ownerName] = node.owner?.split("/", 2) ?? [];
    const candidate = resources.get(key(node.scope, node.apiGroup, node.resourceKind, node.name)) ??
      (ownerName ? resources.get(key(node.scope, node.ownerApiGroup, ownerKind, ownerName)) : undefined);
    if (candidate) result.set(node.id, candidate);
  }
  return result;
}

export function workloadContainerPreviews(live: DevOpsNode[], plan: DevOpsSnapshot | null) {
  const result = new Map<string, ContainerPreview>();
  const verified = plan?.comparison?.workloadContainers;
  if (!plan || !verified?.length) return result;
  const declared = new Map<string, DevOpsNode | undefined>();
  const templateById = new Map(verified.map(({ id, containers }) => [id, containers]));
  for (const manifest of plan.nodes) {
    if (!templateById.has(manifest.id)) continue;
    const key = workloadKey(manifest) || resourceKey(manifest);
    declared.set(key, declared.has(key) ? undefined : manifest);
  }
  for (const node of live) {
    if (node.kind !== "pod" && (node.kind !== "resource" || node.owner)) continue;
    const manifest = declared.get(workloadKey(node) || resourceKey(node));
    if (!manifest) continue;
    const template = templateById.get(manifest.id)!;
    const local = containerChanges(template, manifest.containers ?? []);
    // Only the owning revision can verify a removal during rollout. A Pod may
    // also contain admission-injected containers absent from every template.
    const verifiedRemovals = new Set((node.revisionContainers ?? []).map(containerKey));
    const inTemplate = node.kind === "pod" && node.containers
      ? containerChanges(node.containers, template, verifiedRemovals)
      : [];
    if (local.length || inTemplate.length) result.set(node.id, { manifest, local, template: inTemplate });
  }
  return result;
}

export function kubernetesSettingsPreviews(live: DevOpsNode[], plan: DevOpsSnapshot | null, showUnrepresented: boolean) {
  const declarations = new Map((plan?.nodes ?? []).map(node => [node.id, node]));
  type Preview = { manifest: DevOpsNode; change: KubernetesSettingsPreview };
  const byWorkload = new Map<string, Preview>();
  const byResource = new Map<string, Preview>();
  const byNode = new Map<string, Preview>();
  const represented = new Set<string>();
  const unrepresented: DevOpsNode[] = [];
  for (const change of plan?.comparison?.kubernetesSettings ?? []) {
    const manifest = declarations.get(change.id);
    if (!manifest) continue;
    const preview = { manifest, change }, key = workloadKey(manifest);
    (key ? byWorkload : byResource).set(key || resourceKey(manifest), preview);
  }
  for (const node of live) {
    const key = workloadKey(node);
    const preview = byResource.get(resourceKey(node)) ?? byWorkload.get(key);
    if (!preview) continue;
    byNode.set(node.id, preview);
    represented.add(preview.manifest.id);
  }
  if (showUnrepresented) {
    for (const preview of [...byWorkload.values(), ...byResource.values()]) {
      const { manifest } = preview;
      if (represented.has(manifest.id)) continue;
      unrepresented.push({
        ...manifest, kind: manifest.kind === "service" ? "service" : "resource",
        containers: undefined, images: undefined,
      });
      byNode.set(manifest.id, preview);
    }
  }
  return { byNode, byWorkload, unrepresented };
}

export function plannedMap(live: DevOpsNode[], plan: DevOpsSnapshot | null) {
  const added = new Set(plan?.comparison?.added);
  const nodes = (plan?.nodes ?? []).filter(node => added.has(node.id));
  const planned = new Set(nodes.map(node => node.id));
  const liveResources = new Map(live.map(node => [resourceKey(node), node.id]));
  const liveWorkloads = new Map<string, string | undefined>();
  for (const node of live) {
    const key = workloadKey(node);
    if (key) liveWorkloads.set(key, liveWorkloads.has(key) ? undefined : node.id);
  }
  const endpoints = new Map<string, string>();
  for (const resource of plan?.nodes ?? []) {
    const direct = liveResources.get(resourceKey(resource));
    const workload = workloadKey(resource);
    const id = planned.has(resource.id) ? resource.id : direct || (workload && liveWorkloads.get(workload));
    if (id) endpoints.set(resource.id, id);
  }
  const links: DevOpsLink[] = [];
  for (const link of plan?.links ?? []) {
    if (!planned.has(link.from) && !planned.has(link.to)) continue;
    const from = endpoints.get(link.from), to = endpoints.get(link.to);
    if (from && to) links.push({ ...link, from, to });
  }
  return { nodes, links, planned };
}
