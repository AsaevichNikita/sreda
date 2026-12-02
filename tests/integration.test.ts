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
import { DebugService } from "../src/main/debug";
import type { IDEEvent } from "../src/shared/types";

test(
  "real CMake build, target run, clangd include completion, failure diagnostics, and LLDB breakpoint",
  { timeout: 120000 },
  async (context) => {
    const tools = new ToolRegistry(() => ({
      theme: "system",
      locale: "en",
      fontSize: 14,
      tools: {},
      recent: [],
    }));
    if (!(await tools.find("cmake")) || !(await tools.find("cc"))) {
      context.skip("CMake and a C/C++ compiler are required");
      return;
    }
    const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-cpp-"));
    const root = await createTemplate(parent, "sample", "cpp", "cmake");
    await fs.appendFile(
      path.join(root, "CMakeLists.txt"),
      "add_executable(second src/second.cpp)\n",
    );
    await fs.writeFile(
      path.join(root, "src/second.cpp"),
      "int main() { return 0; }\n",
    );
    const workspace = await inspectWorkspace(root);
    const events: IDEEvent[] = [];
    const emit = (event: IDEEvent) => events.push(event);
    const project = new ProjectService(workspace, tools, emit);
    const language = new LanguageService(workspace, tools, emit);
    const debug = new DebugService(root, tools, emit);
    context.after(async () => {
      language.close();
      await debug.close();
      await project.stop();
    });
    await project.configure();
    assert.deepEqual(
      workspace.targets
        .filter((item) => item.kind === "EXECUTABLE")
        .map((item) => item.name),
      ["sample", "second"],
    );
    assert.equal((await project.build("sample")).code, 0);
    await project.run("sample", []);
    await until(() => events.some((event) => event.type === "runExit"));
    assert.ok(
      events.some(
        (event) =>
          event.type === "output" &&
          event.channel === "run" &&
          event.text.includes("Hello from Sreda! 42"),
      ),
    );
    const file = path.join(root, "src", "main.cpp");
    const original = await fs.readFile(file, "utf8");
    if (await tools.find("clangd")) {
      const uri = pathToFileURL(file).href;
      await language.notify("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId: "cpp",
          version: 1,
          text: "#include <iostream>\nint main() { std::vec }\n",
        },
      });
      let vector: any;
      for (let attempt = 0; attempt < 40 && !vector; attempt++) {
        const completion = await language.request("textDocument/completion", {
          textDocument: { uri },
          position: { line: 1, character: 21 },
        });
        vector = (completion.items ?? completion).find((item: any) =>
          item.label.includes("vector"),
        );
        if (!vector) await new Promise((resolve) => setTimeout(resolve, 250));
      }
      assert.ok(
        vector,
        "Semantic completion includes std::vector. " +
          events
            .filter(
              (event) =>
                event.type === "output" && event.channel === "language",
            )
            .map((event) => (event as any).text)
            .join("")
            .slice(-5000),
      );
      assert.ok(
        vector.additionalTextEdits?.some((edit: any) =>
          edit.newText.includes("#include <vector>"),
        ),
        "Completion adds required header",
      );
      await language.notify("textDocument/didChange", {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: original }],
      });
      const formatted = await language.request("textDocument/formatting", {
        textDocument: { uri },
        options: { tabSize: 4, insertSpaces: true },
      });
      assert.ok(Array.isArray(formatted));
    }
    await fs.writeFile(
      file,
      original.replace(
        "const int answer = 42;",
        "const int answer = undefined_name;",
      ),
    );
    const failed = await project.build("sample");
    assert.notEqual(failed.code, 0);
    assert.ok(
      failed.diagnostics.some(
        (item) => item.line === 4 && item.severity === "error",
      ),
    );
    await fs.writeFile(file, original);
    assert.equal((await project.build("sample")).code, 0);
    if ((await tools.find("lldb-dap")) || (await tools.find("codelldb"))) {
      await debug.start(
        await project.executable("sample"),
        { [file]: [5] },
        [],
      );
      await until(() => debug.state.status === "paused");
      assert.equal(debug.state.frames[0].line, 5);
      assert.ok(
        debug.state.variables.some(
          (variable) =>
            variable.name === "answer" && variable.value.includes("42"),
        ),
      );
      await debug.command("next");
      await until(
        () =>
          debug.state.status === "paused" && debug.state.frames[0]?.line !== 5,
      );
      await debug.command("continue");
      await until(() => debug.state.status === "idle");
    }
  },
);

async function until(check: () => boolean, timeout = 15000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Condition timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

test(
  "real Make C project discovers its executable and accepts stdin",
  { timeout: 30000 },
  async (context) => {
    const tools = new ToolRegistry(() => ({
      theme: "system",
      locale: "en",
      fontSize: 14,
      tools: {},
      recent: [],
    }));
    if (!(await tools.find("make")) || !(await tools.find("cc"))) {
      context.skip("Make and a C compiler are required");
      return;
    }
    const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-make-real-"));
    const root = await createTemplate(parent, "c_sample", "c", "make");
    await fs.writeFile(
      path.join(root, "src/main.c"),
      '#include <stdio.h>\nint main(void) { int value = 0; scanf("%d", &value); printf("VALUE=%d\\n", value); return 0; }\n',
    );
    const events: IDEEvent[] = [];
    const project = new ProjectService(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    context.after(() => project.stop());
    await project.configure();
    assert.ok(
      project.workspace.targets.find((item) => item.name === "all")?.executable,
    );
    const commands = JSON.parse(
      await fs.readFile(
        path.join(project.workspace.buildDir, "compile_commands.json"),
        "utf8",
      ),
    );
    assert.ok(commands[0].arguments.includes("-std=c17"));
    await project.run("all", []);
    project.input("73\n");
    await until(() => events.some((event) => event.type === "runExit"));
    assert.ok(
      events.some(
        (event) =>
          event.type === "output" &&
          event.channel === "run" &&
          event.text.includes("VALUE=73"),
      ),
    );
  },
);
