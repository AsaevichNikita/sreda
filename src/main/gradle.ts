import fs from "node:fs/promises";
import path from "node:path";
import type { ToolRegistry } from "./tools";
import type { Target, Workspace } from "../shared/types";
import { javaOutputEncoding, type Result } from "./process";
import { exists, readText, writeText } from "./workspace";

export const gradleVersion = "9.9.1";
export const gradleHome = async (tools: ToolRegistry) =>
  process.env.GRADLE_HOME ??
  path.join(await tools.localDirectory(), `gradle-${gradleVersion}`);
export async function gradleCommand(
  tools: ToolRegistry,
  root: string,
  args: string[],
  wrapper = true,
) {
  const local = await tools.localDirectory();
  const wrapperJar = path.join(root, "gradle/wrapper/gradle-wrapper.jar");
  let jar = wrapper && (await exists(wrapperJar)) ? wrapperJar : "";
  let main = "org.gradle.wrapper.GradleWrapperMain";
  if (!jar) {
    const home = await gradleHome(tools);
    const entry = (
      await fs.readdir(path.join(home, "lib")).catch(() => [])
    ).find((name) =>
      /^gradle-(?:gradle-cli-main|launcher)-[\d.]+\.jar$/.test(name),
    );
    if (!entry) throw new Error("TOOL_MISSING:Gradle");
    jar = path.join(home, "lib", entry);
    main = "org.gradle.launcher.GradleMain";
  }
  return {
    command: await tools.require("java"),
    args: [
      ...javaOutputEncoding,
      "-classpath",
      jar,
      main,
      "--no-daemon",
      "--console=plain",
      "--gradle-user-home",
      path.join(local, "gradle-user-home"),
      "--project-dir",
      root,
      ...args,
    ],
  };
}
type Run = (command: string, args: string[]) => Promise<Result>;
export class GradleProject {
  constructor(
    private workspace: Workspace,
    private tools: ToolRegistry,
    private run: Run,
  ) {}
  async command(args: string[]) {
    const spec = await gradleCommand(this.tools, this.workspace.root, args);
    return this.run(spec.command, spec.args);
  }
  async configure(): Promise<Target[]> {
    const directory = path.join(this.workspace.root, ".sreda");
    await fs.mkdir(directory, { recursive: true });
    const init = path.join(directory, "model.init.gradle");
    await fs.writeFile(
      init,
      `gradle.projectsEvaluated {
  rootProject.tasks.register('sredaProjectModel') {
    doLast {
      def model = rootProject.allprojects.collect { p ->
        def sources = p.extensions.findByName('sourceSets')?.findByName('main')
        sources == null ? null : [path: p.path, classpath: sources.runtimeClasspath.asPath, files: sources.allJava.files.collect { it.absolutePath }]
      }.findAll { it != null }
      new File(rootProject.projectDir, '.sreda/gradle-model.json').text = groovy.json.JsonOutput.toJson(model)
    }
  }
}
`,
    );
    const result = await this.command([
      "--no-configuration-cache",
      "--init-script",
      init,
      ":sredaProjectModel",
    ]);
    if (result.code !== 0) throw new Error(result.stderr || result.stdout);
    const model = JSON.parse(
      await fs.readFile(path.join(directory, "gradle-model.json"), "utf8"),
    );
    const targets: Target[] = [];
    for (const module of model)
      for (const file of module.files) {
        const text = await fs.readFile(file, "utf8");
        if (!/\bstatic\s+void\s+main\s*\(/.test(text)) continue;
        const prefix = /\bpackage\s+([\w.]+)\s*;/.exec(text)?.[1];
        const mainClass =
          (prefix ? prefix + "." : "") + path.basename(file, ".java");
        targets.push({
          name:
            module.path === ":" ? mainClass : `${module.path} · ${mainClass}`,
          kind: "JAVA",
          entry: file,
          mainClass,
          classpath: module.classpath,
          buildTask: `${module.path === ":" ? "" : module.path}:classes`,
        });
      }
    return targets;
  }
  async addDependency(name: string, version: string) {
    if (
      !/^[A-Za-z0-9][\w.-]*:[A-Za-z0-9][\w.-]*$/.test(name) ||
      !/^[A-Za-z0-9][\w.+-]*$/.test(version)
    )
      throw new Error("Gradle requires groupId:artifactId and a version");
    const file = path.join(
      this.workspace.root,
      (await exists(path.join(this.workspace.root, "build.gradle.kts")))
        ? "build.gradle.kts"
        : "build.gradle",
    );
    const before = await readText(this.workspace.root, file);
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(
      `^(\\s*implementation\\s*\\(?\\s*)(["'])${escaped}:[^"'\\r\\n]+\\2`,
      "m",
    );
    const text = pattern.test(before.content)
      ? before.content.replace(pattern, `$1$2${name}:${version}$2`)
      : before.content.trimEnd() +
        `\n\ndependencies {\n    implementation("${name}:${version}")\n}\n`;
    const updated = await writeText(
      this.workspace.root,
      file,
      text,
      before.stamp,
    );
    try {
      await this.configure();
    } catch (error) {
      await writeText(this.workspace.root, file, before.content, updated.stamp);
      throw error;
    }
  }
}
