import type { DevOpsLink, DevOpsNode, DevOpsSnapshot } from "../shared/devops";
import { workloadKey } from "./devops-layout";

const resourceKey = (node: DevOpsNode) =>
  JSON.stringify([node.scope ?? "default", node.resourceKind, node.name]);

export function projectNode(node: DevOpsNode) {
  return node.sources.some(source => !!source.path);
}

export function platformNode(node: DevOpsNode) {
  return ["kube-system", "kube-public", "kube-node-lease"].includes(node.scope ?? "") ||
    (node.scope === "local-path-storage" &&
      (node.owner === "Deployment/local-path-provisioner" || /^local-path-provisioner(?:-|$)/.test(node.name))) ||
    (node.scope === "default" && node.resourceKind === "Service" && node.name === "kubernetes");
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
