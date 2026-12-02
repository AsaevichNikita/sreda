import fs from "node:fs/promises";
import path from "node:path";
import type { Workspace, Target, Diagnostic, GoTestSelection } from "../shared/types";
import { pipManifest, type PipManifest } from "./pip-manifest";
import { pipDiagnostics, pipBuildProblem } from "./pip-diagnostics";
import { goModuleDiagnostics } from "./go-module-diagnostics";
import { parseDiagnostics } from "./diagnostics";
import type { ToolRegistry } from "./tools";
import { javaOutputEncoding, type Result } from "./process";
import { exists, within } from "./workspace";
import { readText, writeText } from "./workspace";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { discoverSources } from "./source-project";
import { GradleProject } from "./gradle";

export interface LaunchSpec {
  command: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
}
type Run = (
  command: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
) => Promise<Result>;
export async function projectPython(root: string, tools: ToolRegistry) {
  const candidate = path.join(
    root,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  return (await exists(candidate)) ? candidate : tools.require("python");
}
export async function sourceFiles(
  root: string,
  extension: string,
): Promise<string[]> {
  const skip = new Set([
    ".sreda",
    ".venv",
    ".git",
    "node_modules",
    "target",
    "bin",
    "obj",
    "__pycache__",
  ]);
  const files: string[] = [];
  async function visit(directory: string) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || skip.has(entry.name)) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.name.endsWith(extension)) files.push(file);
    }
  }
  await visit(root);
  return files;
}
export async function mavenCommand(
  tools: ToolRegistry,
  root: string,
  args: string[],
): Promise<LaunchSpec> {
  const home =
    process.env.MAVEN_HOME ?? path.join(await tools.localDirectory(), "maven");
  const bootstrap = (
    await fs.readdir(path.join(home, "boot")).catch(() => [])
  ).find((name) => /^plexus-classworlds.*\.jar$/.test(name));
  if (!bootstrap) throw new Error("TOOL_MISSING:Maven");
  return {
    command: await tools.require("java"),
    args: [
      ...javaOutputEncoding,
      `-Dmaven.home=${home}`,
      `-Dmaven.multiModuleProjectDirectory=${root}`,
      `-Dclassworlds.conf=${path.join(home, "bin", "m2.conf")}`,
      "-classpath",
      path.join(home, "boot", bootstrap),
      "org.codehaus.plexus.classworlds.launcher.Launcher",
      "-B",
      "-ntp",
      `-Dmaven.repo.local=${path.join(root, ".sreda", "m2")}`,
      ...args,
    ],
  };
}

export class ManagedProject {
  constructor(
    private workspace: Workspace,
    private tools: ToolRegistry,
    private run: Run,
    private reportDiagnostics?: (items: Diagnostic[], failed: boolean) => void,
  ) {}
  private async checked(
    command: string,
    args: string[],
    env?: NodeJS.ProcessEnv,
    report?: (result: Result) => void,
  ) {
    const result = await this.run(command, args, env);
    report?.(result);
    if (result.code !== 0)
      throw new Error(
        result.stderr || result.stdout || `Command failed (${result.code})`,
      );
    return result;
  }
  private async maven(args: string[]) {
    const spec = await mavenCommand(this.tools, this.workspace.root, args);
    return this.checked(spec.command, spec.args);
  }
  private async checkedGo(go: string, args: string[]) {
    const started = Date.now();
    const result = await this.run(go, args);
    if (result.code !== 0) {
      const output = (result.stderr || result.stdout).trim();
      const issues = await goModuleDiagnostics(output, this.workspace.root, started);
      if (!issues.length) issues.push(...parseDiagnostics(output, this.workspace.root));
      if (!issues.length) issues.push({path:"",line:1,column:1,severity:"error",source:"go",message:output || "Go command failed"});
      this.reportDiagnostics?.(issues, true);
      throw new Error(output || "Go command failed");
    }
    this.reportDiagnostics?.([], false);
    return result;
  }
  private async goPackages(go: string) {
    const root = this.workspace.root;
    if (await exists(path.join(root,"go.mod")) || !(await exists(path.join(root,"go.work")))) return ["./..."];
    const result = await this.checkedGo(go, ["list","-m","-f","{{.Path}}"]);
    return result.stdout.trim().split(/\r?\n/).filter(Boolean).map(module => module + "/...");
  }
  private async ensurePython() {
    const directory = path.join(this.workspace.root, ".venv");
    const interpreter = path.join(directory, process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    if (!(await exists(interpreter)))
      await this.checked(await this.tools.require("python"), ["-m", "venv", directory]);
    return interpreter;
  }
  private async installPip(python: string, args: string[], manifest: PipManifest) {
    const started = Date.now();
    const result = await this.run(python,
      ["-m", "pip", "install", "--disable-pip-version-check", ...args],
      { PYTHONIOENCODING: "utf-8" });
    const packaging = await pipBuildProblem(result, this.workspace.root, manifest, started);
    let items = pipDiagnostics(result, manifest, started);
    if (packaging) {
      // Keep unrelated install warnings and group the native backend traceback in one problem.
      items = [...items.filter(d => d.severity === "warning"), packaging];
    }
    this.reportDiagnostics?.(items, result.code !== 0);
    if (result.code !== 0) throw new Error(result.stderr || result.stdout || "pip install failed");
  }
  async configure(onRestore?: (file: string, result: Result) => void): Promise<Target[]> {
    const { root, buildSystem, buildDir } = this.workspace;
    await fs.mkdir(buildDir, { recursive: true });
    if (buildSystem === "gradle") return new GradleProject(this.workspace, this.tools, this.run).configure();
    if (buildSystem === "python") {
      const python = await this.ensurePython();
      const requirements = path.join(root, "requirements.txt");
      if (await exists(requirements)) {
        const manifest = await pipManifest(root, requirements);
        if (!manifest.empty) await this.installPip(python, ["-r", requirements], manifest);
        else this.reportDiagnostics?.([], false);
      } else this.reportDiagnostics?.([], false);
      const pythonFiles = await discoverSources(root, /\.py$/);
      const applications: Target[] = [];
      for (const file of pythonFiles) {
        const content = await fs.readFile(file, "utf8");
        const variable = /^([A-Za-z_]\w*)\s*=\s*FastAPI\s*\(/m.exec(
          content,
        )?.[1];
        if (variable) {
          const module = path
            .relative(root, file)
            .slice(0, -3)
            .split(path.sep)
            .join(".");
          applications.push({
            name:
              module === "main" && variable === "app"
                ? "FastAPI"
                : `FastAPI · ${module}:${variable}`,
            kind: "PYTHON_MODULE",
            entry: `${module}:${variable}`,
          });
        }
      }
      if (applications.length) return applications;
      const files = pythonFiles
        .filter(
          (file) =>
            !path.basename(file).startsWith("test_") &&
            path.basename(file) !== "__init__.py",
        )
        .map((file) => path.relative(root, file));
      return files
        .sort((a, b) => Number(b === "main.py") - Number(a === "main.py"))
        .map((name) => ({
          name,
          kind: "PYTHON",
          entry: path.join(root, name),
        }));
    }
    if (buildSystem === "go") {
      const go = await this.tools.require("go");
      if (!(await exists(path.join(root, "go.mod"))) && !(await exists(path.join(root,"go.work")))) {
        const files = await discoverSources(root, /\.go$/);
        const directories = new Set<string>();
        for (const file of files)
          if (/\bfunc\s+main\s*\(/.test(await fs.readFile(file, "utf8")))
            directories.add(path.dirname(file));
        return [...directories].map((directory) => ({
          name: path.relative(root, directory) || path.basename(root),
          kind: "GO_FILES",
          entry: directory,
          executable: path.join(
            buildDir,
            (path.relative(root, directory) || path.basename(root))
              .replaceAll("\\", "_")
              .replaceAll("/", "_") +
              (process.platform === "win32" ? ".exe" : ""),
          ),
        }));
      }
      await this.checkedGo(go, ["mod", "download"]);
      const packages = await this.goPackages(go);
      if (!packages.length) return [];
      const result = await this.checkedGo(go, [
        "list",
        "-f",
        "{{.ImportPath}}|{{.Dir}}|{{.Name}}",
        ...packages,
      ]);
      return result.stdout
        .trim()
        .split(/\r?\n/)
        .flatMap((line) => {
          const [module, directory, name] = line.split("|");
          if (name !== "main") return [];
          const relative = path.relative(root, directory).replaceAll("\\", "/");
          const outside = path.isAbsolute(relative) || relative === ".." || relative.startsWith("../");
          const target = outside ? module : relative || path.basename(module);
          return [
            {
              name: target,
              kind: "GO",
              entry: outside ? module : relative ? "./" + relative : ".",
              executable: path.join(
                buildDir,
                target.replaceAll("/", "_") +
                  (process.platform === "win32" ? ".exe" : ""),
              ),
            },
          ];
        });
    }
    if (buildSystem === "dotnet") {
      const dotnet = await this.tools.require("dotnet");
      const projects = await discoverSources(root, /\.csproj$/);
      for (const file of projects)
        await this.checked(dotnet, ["restore", file, "--nologo"], {
          NUGET_PACKAGES: path.join(root, ".sreda", "nuget"),
        }, result => onRestore?.(file, result));
      return projects.map((file) => ({
        name: path.relative(root, file).slice(0, -7).replaceAll("\\", "/"),
        kind: "DOTNET",
        entry: file,
      }));
    }
    if (buildSystem === "java" || buildSystem === "maven") {
      const targets: Target[] = [];
      for (const file of await sourceFiles(root, ".java")) {
        const content = await fs.readFile(file, "utf8");
        if (!/\bstatic\s+void\s+main\s*\(/.test(content)) continue;
        const prefix = /\bpackage\s+([\w.]+)\s*;/.exec(content)?.[1];
        const mainClass =
          (prefix ? prefix + "." : "") + path.basename(file, ".java");
        targets.push({ name: mainClass, kind: "JAVA", entry: file, mainClass });
      }
      return targets;
    }
    if (buildSystem === "lua") {
      const files = (await discoverSources(root, /\.lua$/)).map((file) =>
        path.relative(root, file),
      );
      return files
        .sort((a, b) => Number(b === "main.lua") - Number(a === "main.lua"))
        .map((file) => ({
          name: file,
          kind: "LUA",
          entry: path.join(root, file),
        }));
    }
    if (buildSystem === "shell")
      return (await discoverSources(root, /\.(sh|bash)$/)).map((file) => ({
        name: path.relative(root, file),
        kind: "SHELL",
        entry: file,
      }));
    return [];
  }
  target(name?: string) {
    const target =
      this.workspace.targets.find((value) => value.name === name) ??
      (!name ? this.workspace.targets[0] : undefined);
    if (!target) throw new Error("Select a runnable project target");
    return target;
  }
  async build(name?: string): Promise<Result> {
    const { root, buildDir, buildSystem } = this.workspace;
    if (buildSystem === "maven") {
      const args = ["compile"];
      if (this.workspace.targets.length) {
        this.target(name);
        args.push("dependency:build-classpath", `-Dmdep.outputFile=${path.join(buildDir, "classpath.txt")}`);
      }
      const spec = await mavenCommand(this.tools, root, args);
      return this.run(spec.command, spec.args);
    }
    const target = this.target(name);
    if (buildSystem === "gradle") return new GradleProject(this.workspace, this.tools, this.run).command([target.buildTask!]);
    if (buildSystem === "python")
      return this.run(await projectPython(root, this.tools), [
        "-m",
        "compileall",
        "-q",
        ...(await sourceFiles(root, ".py")),
      ]);
    if (buildSystem === "shell")
      return this.run(await this.tools.require("bash"), ["-n", target.entry!]);
    if (buildSystem === "go")
      return this.run(await this.tools.require("go"), [
        "build",
        "-gcflags=all=-N -l",
        "-o",
        target.executable!,
        ...(target.kind === "GO_FILES"
          ? (await fs.readdir(target.entry!))
              .filter(
                (file) => file.endsWith(".go") && !file.endsWith("_test.go"),
              )
              .map((file) => path.join(target.entry!, file))
          : [target.entry!]),
      ]);
    if (buildSystem === "dotnet")
      return this.run(
        await this.tools.require("dotnet"),
        [
          "build",
          target.entry!,
          "--configuration",
          "Debug",
          "--output",
          path.join(buildDir, target.name),
          "--nologo",
        ],
        { NUGET_PACKAGES: path.join(root, ".sreda", "nuget") },
      );
    if (buildSystem === "java")
      return this.run(await this.tools.require("javac"), [
        ...javaOutputEncoding.map((option) => "-J" + option),
        "-g",
        "-encoding",
        "UTF-8",
        "-Xlint:all",
        "-d",
        buildDir,
        ...(await sourceFiles(root, ".java")),
      ]);
    if (buildSystem === "lua")
      return this.run(await this.tools.require("lua"), [
        "-e",
        'local f,e=loadfile(arg[0]); if not f then io.stderr:write(e,"\\n"); os.exit(1) end; os.exit(0)',
        "--",
        target.entry!,
      ]);
    throw new Error("Unsupported build system");
  }
  async launch(name: string, args: string[]): Promise<LaunchSpec> {
    const target = this.target(name);
    const { root, buildDir, buildSystem } = this.workspace;
    if (buildSystem === "python")
      return {
        command: await projectPython(root, this.tools),
        args:
          target.kind === "PYTHON_MODULE"
            ? [
                "-u",
                "-m",
                "uvicorn",
                target.entry!,
                "--host",
                "127.0.0.1",
                ...args,
              ]
            : ["-u", target.entry!, ...args],
        env: {
          PYTHONUTF8: "1",
          PYTHONPATH:
            root +
            (process.env.PYTHONPATH
              ? path.delimiter + process.env.PYTHONPATH
              : ""),
        },
      };
    if (buildSystem === "go") return { command: target.executable!, args };
    if (buildSystem === "shell")
      return {
        command: await this.tools.require("bash"),
        args: [target.entry!, ...args],
      };
    if (buildSystem === "dotnet") {
      const source = await fs.readFile(target.entry!, "utf8");
      const assembly =
        /<AssemblyName>([^<]+)<\/AssemblyName>/.exec(source)?.[1] ??
        path.basename(target.entry!, ".csproj");
      return {
        command: await this.tools.require("dotnet"),
        args: [path.join(buildDir, target.name, assembly + ".dll"), ...args],
        env: { ASPNETCORE_URLS: "http://127.0.0.1:8080" },
      };
    }
    if (buildSystem === "java" || buildSystem === "maven" || buildSystem === "gradle") {
      const classpath =
        buildSystem === "gradle" ? target.classpath! : buildSystem === "java"
          ? buildDir
          : path.join(root, "target", "classes") +
            path.delimiter +
            (
              await fs.readFile(path.join(buildDir, "classpath.txt"), "utf8")
            ).trim();
      return {
        command: await this.tools.require("java"),
        args: ["-cp", classpath, ...javaOutputEncoding, target.mainClass!, ...args],
      };
    }
    if (buildSystem === "lua")
      return {
        command: await this.tools.require("lua"),
        args: [target.entry!, ...args],
      };
    throw new Error("Unsupported run target");
  }
  async test(scope?: GoTestSelection): Promise<Result> {
    const { root, buildSystem } = this.workspace;
    if (scope) {
      const file = await within(root, scope.file);
      if (!file.endsWith("_test.go") || !(await fs.stat(file)).isFile() ||
          !Array.isArray(scope.tests) || !Array.isArray(scope.benchmarks) ||
          !scope.tests.every(s=>typeof s==="string" && /^Test[\p{L}\p{Nd}_]*$/u.test(s)) ||
          !scope.benchmarks.every(s=>typeof s==="string" && /^Benchmark[\p{L}\p{Nd}_]*$/u.test(s)) ||
          scope.tests.length+scope.benchmarks.length===0) throw new Error("Invalid Go test selection");
      const exact = (names:string[]) => names.length ? "^("+[...new Set(names)].join("|")+")$" : "^$";
      const args=["-C",path.dirname(file),"test","-v","-count=1","-run",exact(scope.tests)];
      if(scope.benchmarks.length) args.push("-bench",exact(scope.benchmarks));
      return this.run(await this.tools.require("go"),[...args,"."]);
    }
    if (buildSystem === "gradle") return new GradleProject(this.workspace, this.tools, this.run).command(["test"]);
    if (buildSystem === "python")
      return this.run(await projectPython(root, this.tools), [
        "-m",
        "unittest",
        "discover",
        "-v",
      ]);
    if (buildSystem === "go") {
      const go = await this.tools.require("go");
      return this.run(go, ["test", ...await this.goPackages(go)]);
    }
    if (buildSystem === "dotnet")
      return this.run(await this.tools.require("dotnet"), ["test", "--nologo"]);
    if (buildSystem === "maven") {
      const spec = await mavenCommand(this.tools, root, ["test"]);
      return this.run(spec.command, spec.args);
    }
    throw new Error("No test runner configured for this project");
  }
  async addDependency(name: string, version: string) {
    const { root, buildSystem } = this.workspace;
    if (buildSystem === "gradle") return new GradleProject(this.workspace, this.tools, this.run).addDependency(name, version);
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._/@:-]*$/.test(name) ||
      (version && !/^[A-Za-z0-9][A-Za-z0-9.+_-]*$/.test(version))
    )
      throw new Error("Invalid package name or version");
    if (buildSystem === "python") {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
        throw new Error("Use a PyPI package name");
      const manifest = path.join(root, "requirements.txt");
      if (!(await exists(manifest)))
        await fs.writeFile(manifest, "", { flag: "wx" });
      const before = await readText(root, manifest);
      const python = await this.ensurePython();
      await this.installPip(python, [version ? name + "==" + version : name], { entry: manifest, rows: [] });
      const resolved = await this.checked(python, [
        "-c",
        "import importlib.metadata,sys;print(importlib.metadata.version(sys.argv[1]))",
        name,
      ]);
      const canonical = (value: string) =>
        value.toLowerCase().replace(/[_.-]+/g, "-");
      const lines = before.content
        .split(/\r?\n/)
        .filter(
          (line) => canonical(line.split(/[<>=!~\[\s]/)[0]) !== canonical(name),
        );
      await writeText(
        root,
        manifest,
        lines.join("\n").trimEnd() + `\n${name}==${resolved.stdout.trim()}\n`,
        before.stamp,
      );
      const lock = await this.checked(python, ["-m", "pip", "freeze"]);
      await fs.writeFile(path.join(root, "requirements.lock.txt"), lock.stdout);
      return;
    }
    if (buildSystem === "go") {
      if (name.includes("@"))
        throw new Error("Enter the version in its own field");
      await this.checkedGo(await this.tools.require("go"), [
        "get",
        `${name}@${version || "latest"}`,
      ]);
      return;
    }
    if (buildSystem === "dotnet") {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))
        throw new Error("Use a NuGet package name");
      const projects = this.workspace.targets;
      if (projects.length !== 1)
        throw new Error("Open a single .csproj folder to add a package");
      await this.checked(
        await this.tools.require("dotnet"),
        [
          "add",
          projects[0].entry!,
          "package",
          name,
          ...(version ? ["--version", version] : []),
        ],
        { NUGET_PACKAGES: path.join(root, ".sreda", "nuget") },
      );
      return;
    }
    if (buildSystem === "maven") {
      const parts = name.split(":");
      if (
        parts.length !== 2 ||
        !version ||
        !parts.every((value) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value))
      )
        throw new Error("Maven requires groupId:artifactId and a version");
      const manifest = path.join(root, "pom.xml"),
        before = await readText(root, manifest);
      const doc = new DOMParser().parseFromString(
        before.content,
        "application/xml",
      );
      const project = doc.documentElement!;
      if (project.localName !== "project")
        throw new Error("Invalid Maven project");
      const child = (element: any, tag: string): any =>
        Array.from(element.childNodes).find(
          (item: any) => item.nodeType === 1 && item.localName === tag,
        );
      let dependencies = child(project, "dependencies");
      if (!dependencies) {
        dependencies = doc.createElementNS(
          project.namespaceURI,
          "dependencies",
        );
        project.appendChild(dependencies);
      }
      let dependency: any = Array.from(dependencies.childNodes).find(
        (item: any) =>
          item.nodeType === 1 &&
          item.localName === "dependency" &&
          child(item, "groupId")?.textContent === parts[0] &&
          child(item, "artifactId")?.textContent === parts[1],
      );
      if (!dependency) {
        dependency = doc.createElementNS(project.namespaceURI, "dependency");
        dependencies.appendChild(dependency);
      }
      for (const [tag, value] of [
        ["groupId", parts[0]],
        ["artifactId", parts[1]],
        ["version", version],
      ]) {
        let element = child(dependency, tag);
        if (!element) {
          element = doc.createElementNS(project.namespaceURI, tag);
          dependency.appendChild(element);
        }
        element.textContent = value;
      }
      await this.maven(["dependency:get", `-Dartifact=${name}:${version}`]);
      await writeText(
        root,
        manifest,
        new XMLSerializer().serializeToString(doc),
        before.stamp,
      );
      return;
    }
    throw new Error(
      "This project has no supported package manager. Use a Python, Go, .NET or Maven project.",
    );
  }
}
