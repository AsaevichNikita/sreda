import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { inspectWorkspace } from "../src/main/workspace";
import { createLanguageTemplate } from "../src/main/templates";

for (const item of [
  {
    template: "python-console",
    name: "colorama",
    version: "0.4.6",
    manifest: "requirements.txt",
    source: "main.py",
    code: 'from colorama import Fore\nprint(Fore.GREEN + "dependency-ok")\n',
  },
  {
    template: "go-console",
    name: "github.com/google/uuid",
    version: "v1.6.0",
    manifest: "go.mod",
    source: "main.go",
    code: 'package main\nimport ("fmt"; "github.com/google/uuid")\nfunc main() { fmt.Println(uuid.NewString()) }\n',
  },
  {
    template: "csharp-console",
    name: "Newtonsoft.Json",
    version: "13.0.3",
    manifest: "dependencies.csproj",
    source: "Program.cs",
    code: 'using Newtonsoft.Json;\nConsole.WriteLine(JsonConvert.SerializeObject(new { message = "dependency-ok" }));\n',
  },
  {
    template: "java-gradle",
    name: "org.apache.commons:commons-lang3",
    version: "3.17.0",
    manifest: "build.gradle",
    source: "src/main/java/local/sreda/Main.java",
    code: 'package local.sreda;\nimport org.apache.commons.lang3.StringUtils;\npublic class Main { public static void main(String[] args) { System.out.println(StringUtils.capitalize("ok")); } }',
  },
  {
    template: "java-spring",
    name: "org.apache.commons:commons-lang3",
    version: "3.17.0",
    manifest: "pom.xml",
  },
] as const)
  test(
    `install project dependency: ${item.template}`,
    { timeout: 360000 },
    async (context) => {
      const tools = new ToolRegistry(() => ({
        theme: "system",
        locale: "en",
        fontSize: 14,
        tools: {},
        recent: [],
      }));
      const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-deps-"));
      const root = await fs.realpath(
        await createLanguageTemplate(parent, "dependencies", item.template),
      );
      let output = "";
      const project = new ProjectService(
        await inspectWorkspace(root),
        tools,
        (event) => {
          if (event.type === "output") output += event.text;
        },
      );
      context.after(() => project.stop());
      await project.configure();
      await project.addDependency(item.name, item.version);
      const manifest = await fs.readFile(
        path.join(root, item.manifest),
        "utf8",
      );
      assert.ok(manifest.includes(item.name.split(":").at(-1)!), manifest);
      assert.ok(manifest.includes(item.version), manifest);
      if (item.source && item.code) {
        await fs.writeFile(path.join(root, item.source), item.code);
        assert.equal(
          (await project.build(project.workspace.targets[0].name)).code,
          0,
          output.slice(-3000),
        );
      }
    },
  );
