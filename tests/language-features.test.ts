import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { LanguageManager } from "../src/main/language";
import { formatDocument } from "../src/main/format";
import { createLanguageTemplate } from "../src/main/templates";
import { inspectWorkspace } from "../src/main/workspace";
import type { IDEEvent } from "../src/shared/types";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
test(
  "typing during language-server startup preserves notification order and the latest buffer",
  { timeout: 30000 },
  async (context) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-lsp-order-"));
    const file = path.join(root, "main.py"),
      uri = pathToFileURL(file).href;
    await fs.writeFile(file, "value = 30\n");
    const events: IDEEvent[] = [];
    const manager = new LanguageManager(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    context.after(() => manager.close());
    await Promise.all([
      manager.notify("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId: "python",
          version: 1,
          text: "value = 30\n",
        },
      }),
      manager.notify("textDocument/didChange", {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: "value = 15 + 15\n" }],
      }),
      manager.notify("textDocument/didChange", {
        textDocument: { uri, version: 3 },
        contentChanges: [{ text: 'value = 15 + "15"\n' }],
      }),
    ]);
    const latest = () =>
      events
        .filter(
          (event) =>
            event.type === "lsp" &&
            event.method === "textDocument/publishDiagnostics",
        )
        .at(-1) as any;
    for (
      let attempt = 0;
      attempt < 300 &&
      !(latest()?.params.version === 3 && latest()?.params.diagnostics.length);
      attempt++
    )
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(
      latest()?.params.version,
      3,
      JSON.stringify(events).slice(-3000),
    );
    assert.ok(
      latest().params.diagnostics.some(
        (item: any) =>
          item.severity === 1 &&
          /operator|unsupported|not supported/i.test(item.message),
      ),
      JSON.stringify(latest()),
    );
  },
);
const cases = [
  {
    language: "python",
    file: "main.py",
    text: 'from pathlib import Path\nvalue = Path(".")\nvalue.reso',
    match: "resolve",
  },
  {
    language: "java",
    file: "src/Main.java",
    text: "public class Main {\n public static void main(String[] args) {\n  ArrayLis\n }\n}",
    line: 2,
    character: 10,
    match: "ArrayList",
    imports: true,
  },
  {
    language: "csharp",
    file: "Program.cs",
    text: "Console.Wri",
    match: "WriteLine",
  },
  {
    language: "go",
    file: "main.go",
    text: "package main\nfunc main() {\n fmt.Pr\n}\n",
    line: 2,
    character: 7,
    match: "Println",
    imports: true,
  },
  {
    language: "lua",
    file: "main.lua",
    text: "local value = math.si",
    match: "sin",
  },
] as const;
for (const item of cases)
  test(
    `semantic completion ${item.language}${"imports" in item ? " with import edit" : ""}`,
    { timeout: 180000 },
    async (context) => {
      const parent = await fs.mkdtemp(
        path.join(os.tmpdir(), "sreda-completion-"),
      );
      const root = await fs.realpath(
        await createLanguageTemplate(
          parent,
          "completion",
          `${item.language}-console`,
        ),
      );
      const events: IDEEvent[] = [];
      const project = new ProjectService(
        await inspectWorkspace(root),
        tools,
        (event) => events.push(event),
      );
      const manager = new LanguageManager(project.workspace, tools, (event) =>
        events.push(event),
      );
      context.after(async () => {
        manager.close();
        await project.stop();
      });
      await project.configure();
      if (item.language === "csharp")
        await project.build(project.workspace.targets[0].name);
      const uri = pathToFileURL(path.join(root, item.file)).href;
      await manager.notify("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId: item.language,
          version: 1,
          text: item.text,
        },
      });
      const line =
        "line" in item ? item.line : item.text.split("\n").length - 1;
      const character =
        "character" in item
          ? item.character
          : item.text.split("\n").at(-1)!.length;
      let completion: any, resolved: any;
      for (let attempt = 0; attempt < 80; attempt++) {
        const result = await manager.request("textDocument/completion", {
          textDocument: { uri },
          position: { line, character },
        });
        completion = (
          Array.isArray(result) ? result : (result?.items ?? [])
        ).find((value: any) => value.label.includes(item.match));
        if (completion) {
          resolved = await manager.request("completionItem/resolve", {
            uri,
            item: completion,
          });
          if (!("imports" in item) || resolved?.additionalTextEdits?.length)
            break;
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      const log = events
        .filter((event) => event.type === "output")
        .map((event) => (event as any).text)
        .join("")
        .slice(-4500);
      assert.ok(completion, `${item.match} missing: ${log}`);
      if ("imports" in item)
        assert.ok(
          resolved.additionalTextEdits?.length,
          `Missing import edit: ${JSON.stringify(resolved)} ${log}`,
        );
      if (item.language === "csharp") {
        await manager.notify("textDocument/didChange", {
          textDocument: { uri, version: 2 },
          contentChanges: [{ text: "var builder = new StringBuilder();\n" }],
        });
        const actions = await manager.request("textDocument/codeAction", {
          textDocument: { uri },
          range: {
            start: { line: 0, character: 18 },
            end: { line: 0, character: 31 },
          },
          context: { diagnostics: [], only: ["quickfix"] },
        });
        const action = actions?.find((item: any) =>
          /using System.Text/.test(item.title),
        );
        assert.ok(action, JSON.stringify(actions));
        const resolved = await manager.request("codeAction/resolve", {
          uri,
          item: action,
        });
        assert.ok(
          JSON.stringify(resolved.edit).includes("using System.Text"),
          JSON.stringify(resolved),
        );
      }
    },
  );

test(
  "YAML formatting, duplicate-key diagnostics and Compose schema completion",
  { timeout: 90000 },
  async (context) => {
    const root = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "sreda-yaml-")),
    );
    const file = path.join(root, "compose.yaml"),
      uri = pathToFileURL(file).href;
    const text = "services:\n  web:\n    image: nginx\n    image: busybox\n";
    await fs.writeFile(file, text);
    const events: IDEEvent[] = [];
    const manager = new LanguageManager(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    context.after(() => manager.close());
    await manager.notify("textDocument/didOpen", {
      textDocument: { uri, languageId: "yaml", version: 1, text },
    });
    for (
      let attempt = 0;
      attempt < 100 &&
      !events.some(
        (event) =>
          event.type === "lsp" &&
          event.method === "textDocument/publishDiagnostics" &&
          event.params.diagnostics.length,
      );
      attempt++
    )
      await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(
      events.some(
        (event) =>
          event.type === "lsp" &&
          event.method === "textDocument/publishDiagnostics" &&
          event.params.diagnostics.some((item: any) =>
            /duplicate|unique/i.test(item.message),
          ),
      ),
      JSON.stringify(events).slice(-3000),
    );
    const formatted = await formatDocument(file, text, root, tools, manager);
    assert.ok(formatted.includes("services:"));
    await manager.notify("textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: "services:\n  web:\n    " }],
    });
    let result: any;
    for (let attempt = 0; attempt < 60; attempt++) {
      result = await manager.request("textDocument/completion", {
        textDocument: { uri },
        position: { line: 2, character: 4 },
      });
      if (result.items?.some((item: any) => item.label === "image")) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(
      result.items?.some((item: any) => item.label === "image"),
      JSON.stringify(result).slice(0, 2000),
    );
  },
);
