import { test, expect, _electron as electron } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("opt-in inline suggestion reads MCP context and Tab accepts its insertion", async () => {
  const base = path.join(process.cwd(), ".sreda", "inline-" + Date.now()),
    workspace = path.join(base, "project");
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(
    path.join(workspace, "Editor.cs"),
    "// answer\nint result = ",
  );
  let requests = 0,
    reads = 0;
  let releaseFirst!: () => void;
  const firstResponse = new Promise<void>(resolve => { releaseFirst = resolve; });
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    const msg = JSON.parse(body);
    if (req.url === "/v1/chat/completions") {
      const first = ++requests === 1;
      if (first) await firstResponse;
      if (res.destroyed) return;
      const content = first ? "-999;" : body.includes("use the test constant 4729")
        ? "4729;"
        : "0;";
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [{ message: { content }, finish_reason: "stop" }],
        }),
      );
      return;
    }
    if (!("id" in msg)) {
      res.writeHead(202).end();
      return;
    }
    if (msg.method === "resources/read") reads++;
    const result =
      msg.method === "initialize"
        ? {
            protocolVersion: msg.params.protocolVersion,
            capabilities: { resources: {} },
            serverInfo: { name: "workspace-manual", version: "1" },
          }
        : {
            contents: [
              { uri: "docs://style", text: "use the test constant 4729" },
            ],
          };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const root = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    args: exe ? [] : [process.env.SREDA_TEST_APP ?? "."],
    env: {
      ...terminalTestEnvironment(),
      SREDA_WORKSPACE: workspace,
      SREDA_USER_DATA: path.join(base, "profile"),
    },
  });
  try {
    const page = await app.firstWindow(),
      editor = page.getByRole("textbox", { name: "Code editor" });
    // Existing profiles from before provider selection stored only these two values.
    await page.evaluate((endpoint) => {
      localStorage.setItem("assistant.endpoint", endpoint);
      localStorage.setItem("assistant.model", "test-inline");
    }, root + "/v1");
    await page.reload();
    await page
      .locator(".tree-item")
      .getByText("Editor.cs", { exact: true })
      .click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.getByRole("button", { name: "ИИ-чат", exact: true }).click();
    await page.locator(".assistant-chat summary").click();
    await expect(page.getByRole("combobox", { name: "Обработка запросов" })).toHaveValue("custom");
    await expect(page.getByLabel("API URL")).toHaveValue(root + "/v1");
    await expect(page.getByLabel("Модель", { exact: true })).toHaveValue("test-inline");
    await page.getByLabel("Приложить внешний ресурс MCP").check();
    await page.getByLabel("MCP URL").fill(root + "/mcp");
    await page.getByLabel("Resource URI").fill("docs://style");
    expect(requests).toBe(0);
    await page.getByLabel("Дополнять код при наборе").check();
    await page.getByRole("button", { name: "Закрыть чат" }).click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Alt+Backslash");
    await expect.poll(() => requests).toBe(1);
    await page.keyboard.press("Escape");
    releaseFirst();
    await page.keyboard.press("Alt+Backslash");
    await expect.poll(() => requests).toBeGreaterThan(1);
    await expect.poll(() => reads).toBeGreaterThan(0);
    await expect(page.locator(".view-lines").first()).toContainText("4729;");
    await page.keyboard.press("Tab");
    await expect(page.locator(".dirty-dot")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(() => fs.readFile(path.join(workspace, "Editor.cs"), "utf8"))
      .toBe("// answer\nint result = 4729;");
  } finally {
    releaseFirst();
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
    server.closeAllConnections();
    server.close();
  }
});
