import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { createLanguageTemplate } from "../src/main/templates";
import { inspectWorkspace } from "../src/main/workspace";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import { javaTemplate } from "../src/shared/project-options";
import { LanguageManager } from "../src/main/language";
import { DebugService } from "../src/main/debug";
import { debugSpec } from "../src/main/debug-spec";
import { pathToFileURL } from "node:url";
import type { IDEEvent } from "../src/shared/types";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
test(
  "import a Gradle build without a wrapper or Sreda metadata",
  { timeout: 120000 },
  async (context) => {
    const root = await fs.mkdtemp(
      path.join(os.tmpdir(), "sreda-import-gradle-"),
    );
    const sources = path.join(root, "app/src/main/java/example");
    await fs.mkdir(sources, { recursive: true });
    await fs.writeFile(
      path.join(root, "settings.gradle"),
      "rootProject.name = 'external'\ninclude 'app'\n",
    );
    await fs.writeFile(
      path.join(root, "app/build.gradle"),
      "plugins { id 'java' }\n",
    );
    await fs.writeFile(
      path.join(sources, "Application.java"),
      'package example; public class Application { public static void main(String[] args) { System.out.println("external-ok"); } }',
    );
    const events: IDEEvent[] = [];
    const project = new ProjectService(
      await inspectWorkspace(root),
      tools,
      (e) => events.push(e),
    );
    context.after(() => project.stop());
    await project.configure();
    const [target] = project.workspace.targets;
    assert.equal(target.mainClass, "example.Application");
    assert.equal(target.buildTask, ":app:classes");
    await project.run(target.name, []);
    for (let i = 0; i < 100 && !events.some((e) => e.type === "runExit"); i++)
      await new Promise((r) => setTimeout(r, 50));
    assert.ok(
      events.some(
        (e) =>
          e.type === "output" &&
          e.channel === "run" &&
          e.text.includes("external-ok"),
      ),
    );
  },
);
for (const build of ["maven", "groovy", "kotlin"] as const) {
  test(
    `Java console project with ${build}: detect, build, execute and test`,
    { timeout: 360000 },
    async (context) => {
      const base = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-builder-"));
      const system = build === "maven" ? "maven" : "gradle";
      const root = await createLanguageTemplate(
        base,
        "console",
        javaTemplate("console", system, build === "kotlin" ? build : "groovy"),
      );
      const events: IDEEvent[] = [];
      const project = new ProjectService(
        await inspectWorkspace(root),
        tools,
        (e) => events.push(e),
      );
      context.after(() => project.stop());
      assert.equal(project.workspace.buildSystem, system);
      const log = () =>
        events
          .filter((e) => e.type === "output")
          .map((e) => e.text)
          .join("")
          .slice(-6000);
      await project.configure();
      assert.equal(project.workspace.targets[0]?.name, "local.sreda.Main");
      await project.run("local.sreda.Main", []);
      for (let i = 0; i < 150 && !events.some((e) => e.type === "runExit"); i++)
        await new Promise((r) => setTimeout(r, 50));
      assert.match(log(), /Hello from Sreda! 42/);
      assert.equal((await project.test()).code, 0, log());
      if (build === "groovy") {
        const target = project.workspace.targets[0];
        const manager = new LanguageManager(project.workspace, tools, (e) =>
          events.push(e),
        );
        const debug = new DebugService(root, tools, (e) => events.push(e));
        context.after(async () => {
          await debug.close();
          manager.close();
        });
        const file = target.entry!;
        const text = await fs.readFile(file, "utf8");
        const line =
          text
            .split("\n")
            .findIndex((value) => value.includes("System.out.println")) + 1;
        await manager.notify("textDocument/didOpen", {
          textDocument: {
            uri: pathToFileURL(file).href,
            languageId: "java",
            version: 1,
            text,
          },
        });
        await debug.startSpec(
          await debugSpec(project, tools, manager, target.name, []),
          { [file]: [line] },
        );
        for (let i = 0; i < 300 && debug.state.status !== "paused"; i++)
          await new Promise((r) => setTimeout(r, 100));
        assert.equal(debug.state.frames[0]?.line, line, log());
        assert.ok(
          debug.state.variables.some(
            (variable) => variable.name === "answer" && variable.value === "42",
          ),
        );
        await debug.command("continue");
      }
      if (build === "maven" || build === "groovy") {
        if (build === "maven") {
          const pom = path.join(root, "pom.xml");
          const text = await fs.readFile(pom, "utf8");
          await fs.writeFile(
            pom,
            text.replace(
              "</version></plugin>",
              "</version><configuration><showWarnings>true</showWarnings><compilerArgs><arg>-Xlint:rawtypes</arg></compilerArgs></configuration></plugin>",
            ),
          );
        } else {
          await fs.appendFile(
            path.join(root, "build.gradle"),
            "\ntasks.withType(JavaCompile).configureEach { options.compilerArgs += ['-Xlint:rawtypes'] }\n",
          );
        }
        const file = path.join(
          path.dirname(project.workspace.targets[0].entry!),
          "Пример.java",
        );
        const source =
          "package local.sreda;\nclass Пример {\n    java.util.List значения;\n}\n";
        await fs.writeFile(file, source);
        const result = await project.build("local.sreda.Main");
        assert.equal(result.code, 0, log());
        const issue = result.diagnostics.find((d) => d.code === "rawtypes");
        assert.equal(
          issue?.severity,
          "warning",
          JSON.stringify(result.diagnostics) +
            "\n" +
            log()
              .split("\n")
              .filter((s) => /rawtypes|raw type|warning|Пример/i.test(s))
              .join("\n"),
        );
        assert.equal(issue.path, file, log());
        assert.equal(issue.line, 3);
        await fs.writeFile(file, source.replace("List ", "List<String> "));
        const fixed = await project.build("local.sreda.Main");
        assert.equal(fixed.code, 0, log());
        assert(!fixed.diagnostics.some((d) => d.code === "rawtypes"));
      }
    },
  );
}
