import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { askAssistant } from "../src/main/assistant";
import { replacement, type AssistantRequest } from "../src/shared/assistant";

const request: AssistantRequest = {
  id: "test",
  endpoint: "",
  key: "test-key",
  model: "local",
  edit: false,
  history: [],
  question: "Explain this API",
};
test("external MCP resource reaches model; only the model receives its key", async () => {
  const methods: string[] = [];
  let received = "",
    mcpCredentials = false,
    modelAuth = "";
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const data of req) body += data;
    if (req.url === "/v1/chat/completions") {
      received = body;
      modelAuth = req.headers.authorization ?? "";
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [
            { message: { content: "API overview" }, finish_reason: "stop" },
          ],
        }),
      );
      return;
    }
    mcpCredentials ||= !!req.headers.authorization;
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const rpc = JSON.parse(body);
    methods.push(rpc.method);
    if (!("id" in rpc)) {
      res.writeHead(202).end();
      return;
    }
    const result =
      rpc.method === "initialize"
        ? {
            protocolVersion: rpc.params.protocolVersion,
            capabilities: { resources: {} },
            serverInfo: { name: "docs", version: "1" },
          }
        : {
            contents: [
              {
                uri: "docs://api/hello",
                text: "The greeting API accepts a name.",
              },
            ],
          };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const root = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  try {
    assert.equal(
      (
        await askAssistant({
          ...request,
          endpoint: root + "/v1",
          mcp: { endpoint: root + "/mcp", uri: "docs://api/hello" },
        })
      ).answer,
      "API overview",
    );
    assert.ok(methods.includes("resources/read"));
    assert.ok(!methods.includes("tools/call"));
    assert.match(received, /greeting API/);
    assert.equal(modelAuth, "Bearer test-key");
    assert.equal(mcpCredentials, false);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
test("reject remote plain HTTP; only a complete fenced response is applicable", async () => {
  await assert.rejects(
    askAssistant({ ...request, endpoint: "http://example.org/v1" }),
    /AI_ENDPOINT/,
  );
  assert.equal(replacement("```go\npackage main\n```"), "package main");
  assert.equal(replacement("```go\npackage main"), undefined);
});
