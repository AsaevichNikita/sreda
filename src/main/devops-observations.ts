import { isIP } from "node:net";
import type { DevOpsLink, DevOpsNode } from "../shared/devops";

export function normalizedAddress(address: string) {
  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return;
  const normalized = new URL("http://[" + address + "]").hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f\d]{1,4}):([a-f\d]{1,4})$/.exec(normalized);
  if (!mapped) return normalized;
  const high = parseInt(mapped[1], 16),
    low = parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

function procEndpoint(value: string) {
  const match = /^([0-9a-f]{8}|[0-9a-f]{32}):([0-9a-f]{4})$/i.exec(value);
  if (!match) return;
  const raw = Buffer.from(match[1], "hex");
  // Linux prints each 32-bit word in host byte order on the supported x86/ARM engines.
  for (let i = 0; i < raw.length; i += 4) raw.subarray(i, i + 4).reverse();
  const address =
    raw.length === 4
      ? [...raw].join(".")
      : normalizedAddress(raw.toString("hex").match(/.{4}/g)!.join(":"));
  if (address) return { address, port: parseInt(match[2], 16) };
}

export function tcpConnections(
  nodes: DevOpsNode[],
  tables: Map<string, string>,
  membership?: DevOpsLink[],
): DevOpsLink[] {
  const addresses = new Map<string, string | null>(),
    networks = new Map<string, Set<string>>();
  for (const node of nodes)
    for (const address of node.addresses ?? []) {
      const key = normalizedAddress(address);
      if (key)
        addresses.set(
          key,
          addresses.has(key) && addresses.get(key) !== node.id ? null : node.id,
        );
    }
  for (const link of membership ?? []) {
    const ids = networks.get(link.from) ?? new Set<string>();
    ids.add(link.to);
    networks.set(link.from, ids);
  }
  const connections = new Set<string>(),
    edges = new Map<string, DevOpsLink>();
  for (const [id, table] of tables)
    for (const row of table.split(/\r?\n/)) {
      const [, local, remote, state] = row.trim().split(/\s+/, 4);
      if (state !== "01") continue;
      const source = procEndpoint(local),
        target = procEndpoint(remote);
      if (!source || !target || addresses.get(source.address) !== id) continue;
      const other = addresses.get(target.address);
      if (
        !other ||
        id === other ||
        (membership &&
          ![...(networks.get(id) ?? [])].some((network) =>
            networks.get(other)?.has(network),
          ))
      )
        continue;
      const [from, to] = id < other ? [id, other] : [other, id];
      const first = id === from ? source : target,
        second = id === from ? target : source;
      const connection = JSON.stringify([first, second]);
      if (connections.has(connection)) continue;
      connections.add(connection);
      const key = JSON.stringify([from, to]);
      const edge = edges.get(key) ?? {
        from,
        to,
        kind: "tcp",
        count: 0,
        detail: `TCP ${first.port} ↔ ${second.port}`,
      };
      edge.count!++;
      edges.set(key, edge);
    }
  return [...edges.values()];
}

export function hubbleConnections(
  nodes: DevOpsNode[],
  output: string,
): DevOpsLink[] {
  const map = new Map(
    nodes
      .filter((node) => node.kind === "pod")
      .map((node) => [JSON.stringify([node.scope, node.name]), node]),
  );
  const edges = new Map<string, DevOpsLink>();
  const match = (
    endpoint: { namespace?: string; pod_name?: string } | undefined,
    ip: unknown,
  ) => {
    const address = typeof ip === "string" && normalizedAddress(ip);
    const node =
      endpoint &&
      map.get(JSON.stringify([endpoint.namespace, endpoint.pod_name]));
    return address &&
      node?.addresses?.some(
        (candidate) => normalizedAddress(candidate) === address,
      )
      ? node.id
      : undefined;
  };
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let flow: any;
    try {
      flow = JSON.parse(line).flow;
    } catch {
      continue;
    }
    const kind =
      flow?.verdict === "FORWARDED"
        ? "forwarded"
        : flow?.verdict === "DROPPED"
          ? "dropped"
          : undefined;
    if (!kind) continue;
    const from = match(flow.source, flow.IP?.source),
      to = match(flow.destination, flow.IP?.destination);
    if (!from || !to || from === to) continue;
    const protocol = flow.l4?.TCP ? "TCP" : flow.l4?.UDP ? "UDP" : undefined;
    const port = protocol && flow.l4[protocol]?.destination_port;
    const detail = protocol
      ? protocol +
        (Number.isInteger(port) && port > 0 && port <= 65535 ? ` :${port}` : "")
      : undefined;
    const key = JSON.stringify([from, to, kind, detail]);
    const edge = edges.get(key) ?? { from, to, kind, detail, count: 0 };
    edge.count!++;
    edges.set(key, edge);
  }
  return [...edges.values()];
}
