import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { LanguageManager } from "../src/main/language";
import { ProjectService } from "../src/main/project";
import { ToolRegistry } from "../src/main/tools";
import { createLanguageTemplate } from "../src/main/templates";
import { inspectWorkspace } from "../src/main/workspace";
import type { TemplateId } from "../src/shared/languages";
import type { IDEEvent } from "../src/shared/types";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const cases = [
  {
    template: "cpp-cmake",
    language: "cpp",
    file: "src/main.cpp",
    text: "#include <iostream>\nint main() {\n  std::cout << 30\n}\n",
    line: 3,
    match: /;/,
  },
  {
    template: "python-console",
    language: "python",
    file: "main.py",
    text: "if True\n    print(30)\n",
    line: 0,
    match: /:/,
  },
  {
    template: "go-console",
    language: "go",
    file: "main.go",
    text: 'package main\nimport "fmt"\nfunc main() {}\n',
    line: 1,
    match: /import|fmt/i,
  },
  {
    template: "java-console",
    language: "java",
    file: "src/Main.java",
    text: "public class Main {\n public static void main(String[] args) {\n  ArrayList<String> values = new ArrayList<>();\n }\n}\n",
    line: 2,
    match: /import.*ArrayList/i,
  },
  {
    template: "csharp-console",
    language: "csharp",
    file: "Program.cs",
    text: "var text = new StringBuilder();\n",
    line: 0,
    match: /using System.Text/,
  },
  {
    template: "lua-console",
    language: "lua",
    file: "main.lua",
    text: "local answer = 1 != 2\nprint(answer)\n",
    line: 0,
    match: /~=|replace|fix|!=/i,
  },
  {
    template: "devops-compose",
    language: "yaml",
    file: "compose.yaml",
    text: "services:\n  web:\n    image: nginx\n    cgroup: privte\n",
    line: 3,
    match: /private/,
  },
  {
    template: "devops-bash",
    language: "shell",
    file: "main.sh",
    text: '#!/usr/bin/env bash\nname="$1"\necho $name\n',
    line: 2,
    match: /quote|2086/i,
  },
] as const;
for (const item of cases)
  test(
    `${item.language} quick fix produces a valid program or configuration`,
    { timeout: 180000 },
    async (context) => {
      const base = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-fix-"));
      const root = await fs.realpath(
        await createLanguageTemplate(
          base,
          "sample",
          item.template as TemplateId,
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
      if (project.workspace.buildSystem !== "none") await project.configure();
      const file = path.join(root, item.file),
        uri = pathToFileURL(file).href;
      await fs.writeFile(file, item.text);
      await manager.notify("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId: item.language,
          version: 1,
          text: item.text,
        },
      });
      for (
        let index = 0;
        index < 150 &&
        !events.some(
          (event) =>
            event.type === "lsp" &&
            event.method === "textDocument/publishDiagnostics" &&
            event.params.diagnostics.length,
        );
        index++
      )
        await new Promise((resolve) => setTimeout(resolve, 100));
      let actions: any[] = [];
      for (let index = 0; index < 40; index++) {
        actions =
          (await manager.request("textDocument/codeAction", {
            textDocument: { uri },
            range: {
              start: { line: item.line, character: 0 },
              end: {
                line: item.line,
                character: item.text.split("\n")[item.line].length,
              },
            },
            context: {
              diagnostics: [],
              only: ["quickfix", "source.organizeImports"],
            },
          })) ?? [];
        if (
          actions.some(
            (action) =>
              item.match.test(action.title) && (action.edit || action.data),
          )
        )
          break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const action = actions.find(
        (action) =>
          item.match.test(action.title) && (action.edit || action.data),
      );
      assert.ok(
        action,
        JSON.stringify({
          actions,
          diagnostics: events
            .filter(
              (event) =>
                event.type === "lsp" &&
                event.method === "textDocument/publishDiagnostics",
            )
            .slice(-3),
        }),
      );
      const resolved = action.edit
        ? action
        : await manager.request("codeAction/resolve", { uri, item: action });
      const sameFile = (other: string) =>
        process.platform === "win32"
          ? fileURLToPath(other).toLowerCase() === file.toLowerCase()
          : fileURLToPath(other) === file;
      const edits =
        (Object.entries(resolved.edit?.changes ?? {}).find(([other]) =>
          sameFile(other),
        )?.[1] as any[] | undefined) ??
        resolved.edit?.documentChanges?.find(
          (change: any) =>
            change.textDocument && sameFile(change.textDocument.uri),
        )?.edits;
      assert.ok(edits?.length, JSON.stringify(resolved));
      let text: string = item.text;
      const starts = [0];
      for (const line of text.split("\n"))
        starts.push(starts.at(-1)! + line.length + 1);
      const offset = (position: any) =>
        starts[position.line] + position.character;
      for (const edit of [...edits].sort(
        (a, b) => offset(b.range.start) - offset(a.range.start),
      ))
        text =
          text.slice(0, offset(edit.range.start)) +
          edit.newText +
          text.slice(offset(edit.range.end));
      await fs.writeFile(file, text);
      await manager.notify("textDocument/didChange", {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text }],
      });
      if (project.workspace.buildSystem !== "none") {
        const result = await project.build(project.workspace.targets[0].name);
        assert.equal(
          result.code,
          0,
          JSON.stringify({ text, result, events }).slice(-6000),
        );
      } else assert.ok(text.includes("cgroup: private"), text);
    },
  );
