import type { DevOpsSnapshot } from "./devops";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AssistantFile = { name: string; language: string; content: string };
export interface AssistantRequest {
  id: string;
  provider?: "builtin" | "custom";
  endpoint: string;
  model: string;
  key: string;
  history: ChatTurn[];
  question: string;
  file?: AssistantFile;
  topology?: string;
  edit: boolean;
  inline?: boolean;
  mcp?: { endpoint: string; uri: string };
}

// Only the projected fields are available to the model. Inspector data stays in Sreda.
export function describeTopology(snapshot: DevOpsSnapshot) {
  const index = new Map(snapshot.nodes.map((node, id) => [node.id, id]));
  return JSON.stringify({
    nodes: snapshot.nodes.map((node, id) => ({
      id,
      kind: node.resourceKind ?? node.kind,
      name: node.name,
      namespace: node.scope,
    })),
    links: snapshot.links.map((link) => ({
      from: index.get(link.from),
      to: index.get(link.to),
      kind: link.kind,
    })),
  });
}

export function replacement(answer: string) {
  const match = /^\s*`{3}[^\r\n`]*\r?\n([\s\S]*?)\r?\n`{3}\s*$/.exec(answer);
  return match?.[1];
}
