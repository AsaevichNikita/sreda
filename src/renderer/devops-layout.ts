import type { DevOpsNode, DevOpsLink } from "../shared/devops";

export const cardWidth = 208,
  cardHeight = 70;
export function workloadKey(node: DevOpsNode) {
  const name =
    node.owner ??
    (/^(Deployment|StatefulSet|DaemonSet|Job|CronJob|ReplicaSet|ReplicationController|Rollout)$/.test(
      node.resourceKind ?? "",
    )
      ? node.resourceKind + "/" + node.name
      : "");
  return name ? (node.scope ?? "default") + "/" + name : "";
}

export function mapLayout(
  nodes: DevOpsNode[],
  links: DevOpsLink[],
  viewportWidth: number,
) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const owners = new Map<string, Set<string>>();
  for (const edge of links) {
    if (edge.kind !== "endpoint") continue;
    const target = byId.get(edge.to);
    const key = target && workloadKey(target);
    if (!key) continue;
    const set = owners.get(edge.from) ?? new Set<string>();
    set.add(key);
    owners.set(edge.from, set);
  }
  const groups = new Map<string, DevOpsNode[]>();
  for (const node of nodes) {
    const linked = owners.get(node.id);
    const key = workloadKey(node) || (linked?.size === 1 ? [...linked][0] : "");
    const group = groups.get(key) ?? [];
    group.push(node);
    groups.set(key, group);
  }
  const positions = new Map<string, { x: number; y: number }>();
  const frames: {
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
    count: number;
  }[] = [];
  const gap = groups.size > 1 ? 46 : 24,
    row = cardHeight + 16;
  const maxCols = Math.max(
    1,
    Math.floor((viewportWidth - 48) / (cardWidth + gap)),
  );
  const blocks = [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, members]) => {
      members.sort(
        (a, b) =>
          a.kind.localeCompare(b.kind) ||
          (a.host ?? "").localeCompare(b.host ?? "") ||
          a.name.localeCompare(b.name),
      );
      const cols = Math.min(
        groups.size === 1 ? maxCols : 3,
        Math.ceil(Math.sqrt(members.length)),
      );
      return {
        key,
        members,
        cols,
        w: 32 + cols * cardWidth + (cols - 1) * gap,
        h: (key ? 52 : 24) + Math.ceil(members.length / cols) * row,
      };
    });
  const across = Math.ceil(Math.sqrt(blocks.length));
  let y = 16,
    right = 0;
  for (let i = 0; i < blocks.length; i += across) {
    let x = 16,
      rowHeight = 0;
    for (const block of blocks.slice(i, i + across)) {
      const { key, members, cols, w, h } = block;
      if (key)
        frames.push({
          key,
          x,
          y,
          width: w,
          height: h,
          count: members.filter((n) => n.kind === "pod").length,
        });
      members.forEach((n, j) =>
        positions.set(n.id, {
          x: x + 16 + (j % cols) * (cardWidth + gap),
          y: y + (key ? 44 : 12) + Math.floor(j / cols) * row,
        }),
      );
      x += w + gap;
      rowHeight = Math.max(rowHeight, h);
    }
    right = Math.max(right, x);
    y += rowHeight + gap;
  }
  return { positions, frames, width: Math.max(1, right), height: y };
}
