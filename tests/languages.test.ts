import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createLanguageTemplate } from "../src/main/templates";
import { inspectWorkspace } from "../src/main/workspace";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { LanguageManager } from "../src/main/language";
import { DebugService } from "../src/main/debug";
import { debugSpec } from "../src/main/debug-spec";
import { formatDocument } from "../src/main/format";
import type { IDEEvent } from "../src/shared/types";

const cases = [
  { language: "python", file: "main.py", line: 3 },
  { language: "go", file: "main.go", line: 7 },
  { language: "java", file: "src/Main.java", line: 4 },
  { language: "csharp", file: "Program.cs", line: 2 },
  { language: "lua", file: "main.lua", line: 3 },
] as const;
export async function until(check: () => boolean, timeout = 30000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Condition timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
for (const item of cases)
  test(
    `real ${item.language}: template, build, run, language server, formatter, debugger`,
    { timeout: 300000 },
    async (context) => {
      const tools = new ToolRegistry(() => ({
        theme: "system",
        locale: "en",
        fontSize: 14,
        tools: {},
        recent: [],
      }));
      const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-lang-"));
      const root = await fs.realpath(
        await createLanguageTemplate(
          parent,
          "sample",
          `${item.language}-console`,
        ),
      );
      const events: IDEEvent[] = [],
        emit = (event: IDEEvent) => events.push(event);
      const project = new ProjectService(
        await inspectWorkspace(root),
        tools,
        emit,
      );
      const languages = new LanguageManager(project.workspace, tools, emit);
      const debug = new DebugService(root, tools, emit);
      context.after(async () => {
        await debug.close();
        languages.close();
        await project.stop();
      });
      const log = () =>
        events
          .filter((event) => event.type === "output")
          .map((event) => (event as any).text)
          .join("")
          .slice(-12000);
      try {
        await project.configure();
        assert.equal(project.workspace.targets.length, 1);
        const target = project.workspace.targets[0].name;
        await project.run(target, []);
        await until(() => events.some((event) => event.type === "runExit"));
        assert.ok(
          events.some((event) => event.type === "runExit" && event.code === 0),
          log(),
        );
        assert.ok(
          events.some(
            (event) =>
              event.type === "output" &&
              event.channel === "run" &&
              event.text.includes("Hello from Sreda! 42"),
          ),
          log(),
        );
        const file = path.join(root, item.file),
          text = await fs.readFile(file, "utf8"),
          uri = pathToFileURL(file).href;
        await languages.notify("textDocument/didOpen", {
          textDocument: { uri, languageId: item.language, version: 1, text },
        });
        let hover: any;
        const variableLine = text
          .split("\n")
          .findIndex((line) => /answer\s*(?::?=)/.test(line));
        const character = text.split("\n")[variableLine].indexOf("answer") + 2;
        for (let attempt = 0; attempt < 60 && !hover; attempt++) {
          hover = await languages.request("textDocument/hover", {
            textDocument: { uri },
            position: { line: variableLine, character },
          });
          if (!hover) await new Promise((resolve) => setTimeout(resolve, 500));
        }
        assert.ok(hover?.contents, "Language server resolves local variable");
        const formatted = await formatDocument(
          file,
          text,
          root,
          tools,
          languages,
        );
        assert.ok(formatted.includes("42"));
        await debug.startSpec(
          await debugSpec(project, tools, languages, target, []),
          { [file]: [item.line] },
        );
        await until(() => debug.state.status === "paused");
        assert.equal(debug.state.frames[0]?.line, item.line, log());
        assert.ok(
          debug.state.variables.some(
            (variable) =>
              variable.name === "answer" && variable.value.includes("42"),
          ),
          JSON.stringify(debug.state) + log(),
        );
        await debug.command("continue");
        await until(() => debug.state.status === "idle");
        if (item.language === "python" || item.language === "go")
          assert.equal((await project.test()).code, 0, log());
      } catch (error) {
        throw new Error(`${error}\nProject: ${root}\n${log()}`, {
          cause: error,
        });
      }
    },
  );
