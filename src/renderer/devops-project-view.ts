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

export function projectNode(node: DevOpsNode) {
  return node.sources.some(source => !!source.path);
}

export function platformNode(node: DevOpsNode) {
  return ["kube-system", "kube-public", "kube-node-lease"].includes(node.scope ?? "") ||
    (node.scope === "local-path-storage" &&
      (node.owner === "Deployment/local-path-provisioner" || /^local-path-provisioner(?:-|$)/.test(node.name))) ||
    (node.scope === "default" && node.resourceKind === "Service" && node.name === "kubernetes");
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
  for (const pod of live) {
    if (pod.kind !== "pod") continue;
    const manifest = declared.get(workloadKey(pod) || resourceKey(pod));
    if (!manifest) continue;
    const template = templateById.get(manifest.id)!;
    const local = containerChanges(template, manifest.containers ?? []);
    // Only the owning revision can verify a removal during rollout. A Pod may
    // also contain admission-injected containers absent from every template.
    const verifiedRemovals = new Set((pod.revisionContainers ?? []).map(containerKey));
    const inTemplate = pod.containers
      ? containerChanges(pod.containers, template, verifiedRemovals)
      : [];
    if (local.length || inTemplate.length) result.set(pod.id, { manifest, local, template: inTemplate });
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
    if (!manifest || platformNode(manifest)) continue;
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
  const nodes = (plan?.nodes ?? []).filter(node => added.has(node.id) && !platformNode(node));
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
