import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { inspectWorkspace } from "../src/main/workspace";
import type { IDEEvent } from "../src/shared/types";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const samples: {
  name: string;
  build: string;
  files: Record<string, string>;
}[] = [
  {
    name: "python",
    build: "python",
    files: { "scripts/calculate.py": "print(15 + 15)\n" },
  },
  {
    name: "go without go.mod",
    build: "go",
    files: {
      "cmd/app.go":
        'package main\nimport "fmt"\nfunc main() { fmt.Println(sum()) }\n',
      "cmd/sum.go": "package main\nfunc sum() int { return 15 + 15 }\n",
    },
  },
  {
    name: "java",
    build: "java",
    files: {
      "src/labs/Calculate.java":
        "package labs; public class Calculate { public static void main(String[] args) { System.out.println(15 + 15); } }\n",
    },
  },
  {
    name: "nested dotnet project",
    build: "dotnet",
    files: {
      "src/Console/Console.csproj":
        '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework><OutputType>Exe</OutputType></PropertyGroup></Project>',
      "src/Console/Program.cs": "System.Console.WriteLine(15 + 15);\n",
    },
  },
  {
    name: "lua",
    build: "lua",
    files: { "scripts/calculate.lua": "print(15 + 15)\n" },
  },
  {
    name: "bash",
    build: "shell",
    files: {
      "scripts/calculate.sh":
        '#!/usr/bin/env bash\nprintf "%s\\n" "$((15 + 15))"\n',
    },
  },
];
async function folder(files: Record<string, string>) {
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), "sreda-existing-")),
  );
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  }
  return root;
}
async function run(project: ProjectService, events: IDEEvent[], name: string) {
  events.length = 0;
  await project.run(name, []);
  const start = Date.now();
  while (
    !events.some((event) => event.type === "runExit") &&
    Date.now() - start < 15000
  )
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(
    events.some((event) => event.type === "runExit" && event.code === 0),
    JSON.stringify(events),
  );
  assert.match(
    events
      .filter((event) => event.type === "output" && event.channel === "run")
      .map((event) => (event as any).text)
      .join(""),
    /30/,
  );
}
for (const sample of samples)
  test(
    `open and run existing ${sample.name} without Sreda metadata`,
    { timeout: 120000 },
    async (context) => {
      const root = await folder(sample.files);
      const workspace = await inspectWorkspace(root);
      assert.equal(workspace.buildSystem, sample.build);
      const events: IDEEvent[] = [];
      const project = new ProjectService(workspace, tools, (event) =>
        events.push(event),
      );
      context.after(() => project.stop());
      await project.configure();
      assert.equal(workspace.targets.length, 1);
      await run(project, events, workspace.targets[0].name);
      for (const [file, text] of Object.entries(sample.files))
        assert.equal(await fs.readFile(path.join(root, file), "utf8"), text);
    },
  );

test(
  "native labs retain compiler flags, isolate entry points and preserve diagnostics",
  { timeout: 120000 },
  async (context) => {
    const root = await folder({
      "lab1/main.cpp":
        '#include <iostream>\n#include "answer.h"\nint main() { int unused; std::cout << answer(); }\n',
      "lab1/answer.cpp":
        '#include "answer.h"\n#include <numbers>\nint answer() { return VALUE + int(std::numbers::pi) - 3; }\n',
      "headers/answer.h": "#pragma once\nint answer();\n",
      "lab2/main.cpp":
        "#include <iostream>\nint main() { std::cout << answer(); }\n",
      "lab2/answer.cpp": "int answer() { return 100; }\n",
    });
    const database = JSON.stringify(
      ["lab1/main.cpp", "lab1/answer.cpp"].map((file) => ({
        directory: root,
        file: path.join(root, file),
        arguments: [
          "clang++",
          "-std=c++23",
          "-DVALUE=30",
          "-I",
          "headers",
          "-c",
          file,
        ],
      })),
    );
    await fs.writeFile(path.join(root, "compile_commands.json"), database);
    const workspace = await inspectWorkspace(root),
      events: IDEEvent[] = [];
    assert.equal(workspace.buildSystem, "native");
    const project = new ProjectService(workspace, tools, (event) =>
      events.push(event),
    );
    context.after(() => project.stop());
    await project.configure();
    assert.deepEqual(
      workspace.targets.map((target) => target.name),
      ["lab1/main.cpp", "lab2/main.cpp"],
    );
    await run(project, events, "lab1/main.cpp");
    assert.ok(
      events.some(
        (event) =>
          event.type === "diagnostics" &&
          event.items.some((item) => /unused/.test(item.message)),
      ),
      JSON.stringify(events),
    );
    assert.equal(
      await fs.readFile(path.join(root, "compile_commands.json"), "utf8"),
      database,
    );
    assert.equal(
      await fs.access(path.join(root, "CMakeLists.txt")).then(
        () => true,
        () => false,
      ),
      false,
    );
  },
);

test(
  "existing FastAPI package discovers its module and application variable",
  { timeout: 30000 },
  async (context) => {
    const root = await folder({
      "app/__init__.py": "",
      "app/server.py": "from fastapi import FastAPI\napplication = FastAPI()\n",
    });
    const workspace = await inspectWorkspace(root);
    const project = new ProjectService(workspace, tools, () => {});
    context.after(() => project.stop());
    await project.configure();
    assert.equal(workspace.targets[0].entry, "app.server:application");
    const spec = await project.launchSpec(workspace.targets[0].name, []);
    assert.ok(spec.args.includes("app.server:application"));
  },
);
