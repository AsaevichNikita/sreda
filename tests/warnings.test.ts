import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createTemplate, inspectWorkspace } from "../src/main/workspace";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { LanguageService } from "../src/main/language";
import type { IDEEvent } from "../src/shared/types";

test(
  "uninitialized a is diagnosed in legacy projects; initializing both operands prints 30",
  { timeout: 30000 },
  async (context) => {
    const tools = new ToolRegistry(() => ({
      theme: "system",
      locale: "en",
      fontSize: 14,
      tools: {},
      recent: [],
    }));
    if (!(await tools.find("cmake")) || !(await tools.find("clangd"))) {
      context.skip("C/C++ toolchain required");
      return;
    }
    const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-warning-"));
    const root = await createTemplate(parent, "sum", "cpp", "cmake");
    const cmake = path.join(root, "CMakeLists.txt");
    // Reproduce an existing project created with 0.1, without warning flags.
    const originalCmake = (await fs.readFile(cmake, "utf8")).replace(
      /if\(MSVC\)[\s\S]*endif\(\)\n/,
      "",
    );
    await fs.writeFile(cmake, originalCmake);
    const file = path.join(root, "src/main.cpp");
    const broken =
      "#include <iostream>\nint main() {\n    int a, b = 15;\n    std::cout << a + b;\n    return 0;\n}\n";
    await fs.writeFile(file, broken);
    const events: IDEEvent[] = [];
    const project = new ProjectService(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    await project.configure();
    const originalDb = await fs.readFile(
      path.join(project.workspace.buildDir, "compile_commands.json"),
      "utf8",
    );
    const language = new LanguageService(project.workspace, tools, (event) =>
      events.push(event),
    );
    context.after(async () => {
      language.close();
      await project.stop();
    });
    const uri = pathToFileURL(file).href;
    await language.notify("textDocument/didOpen", {
      textDocument: { uri, languageId: "cpp", version: 1, text: broken },
    });
    await until(() =>
      events.some(
        (event) =>
          event.type === "lsp" &&
          event.method === "textDocument/publishDiagnostics" &&
          event.params.diagnostics.some((d: any) =>
            /uninitialized/i.test(d.message),
          ),
      ),
    );
    const fixed = broken.replace("int a, b = 15;", "int a = 15, b = 15;");
    events.length = 0;
    await language.notify("textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: fixed }],
    });
    await until(() =>
      events.some(
        (event) =>
          event.type === "lsp" &&
          event.method === "textDocument/publishDiagnostics" &&
          event.params.diagnostics.length === 0,
      ),
    );
    assert.equal(await fs.readFile(cmake, "utf8"), originalCmake);
    assert.equal(
      await fs.readFile(
        path.join(project.workspace.buildDir, "compile_commands.json"),
        "utf8",
      ),
      originalDb,
    );
    await fs.writeFile(file, fixed);
    await project.run("sum", []);
    await until(() => events.some((event) => event.type === "runExit"));
    assert.ok(
      events.some(
        (event) =>
          event.type === "output" &&
          event.channel === "run" &&
          event.text === "30",
      ),
    );
  },
);
async function until(check: () => boolean) {
  const deadline = Date.now() + 15000;
  while (!check()) {
    if (Date.now() > deadline)
      throw new Error("Expected diagnostics did not arrive");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
