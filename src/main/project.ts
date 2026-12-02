import fs from "node:fs/promises";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { execute, killTree } from "./process";
import { cmakeTargets, exists, makeWorkspaceTargets, within } from "./workspace";
import { frameworkDiagnostic, parseDiagnostics } from "./diagnostics";
import { mavenModelDiagnostics, mavenFailure } from "./maven-diagnostics";
import { goModuleDiagnostics } from "./go-module-diagnostics";
import { compilationDatabase, makeLinkOutputs, makeMsvcEnvironment } from "./compilation";
import type { Diagnostic, GoTestSelection, IDEEvent, Workspace } from "../shared/types";
import type { ToolRegistry } from "./tools";
import { ManagedProject, type LaunchSpec } from "./managed-project";
import { SourceProject } from "./source-project";
import { locateLinkLibraries } from "./cmake-link-diagnostics";
import { locateDefinitionFileEdits, locateMismatchSettings } from "./msvc-link-diagnostics";
import { locateElfScriptIssues } from "./elf-linker-diagnostics";
import { implicitStandardHeader } from "../shared/cpp-standard-header";
import { locateClangBuildSites } from "./clang-instantiation";
import {cppRuntimeDiagnostic} from "../shared/cpp-runtime";
import { locateConfigureIssues } from "./cmake-configure-diagnostics";
import {presetDiagnostics, availablePresets} from "./cmake-presets";
import { collectMakeDiagnostics } from "./make-diagnostics";
import { collectNinjaDiagnostics, ninjaTargets } from "./ninja-diagnostics";
import { watchJavaTestReports } from "./java-test-reports";

export class ProjectService {
  child: ChildProcess | null = null;
  busy = false;
  get managed() {
    return !["cmake", "make", "ninja", "none", "native"].includes(
      this.workspace.buildSystem,
    );
  }
  private managedProject(collected?: Diagnostic[]) {
    return new ManagedProject(
      this.workspace,
      this.tools,
      (command, args, env) => this.command(command, args, env),
      (items, failed) => {
        collected?.push(...items);
        this.emit({type:"diagnostics",items,reveal:failed});
      },
    );
  }
  private sourceProject() {
    return new SourceProject(this.workspace, this.tools, (command, args, cwd) =>
      this.command(command, args, undefined, cwd),
    );
  }
  constructor(
    public workspace: Workspace,
    private tools: ToolRegistry,
    private emit: (event: IDEEvent) => void,
    private refreshAnalysis?: () => Promise<void>,
  ) {}
  private async command(
    executable: string,
    args: string[],
    extraEnv?: NodeJS.ProcessEnv,
    cwd = this.workspace.root,
  ) {
    this.emit({
      type: "output",
      channel: "build",
      text: `$ ${path.basename(executable)} ${args.join(" ")}\n`,
    });
    return execute(executable, args, cwd, {
      nativeBuildOutput: !this.managed,
      env: { ...(await this.tools.environment()), ...extraEnv },
      spawned: (child) => {
        this.child = child;
      },
      output: (text) => this.emit({ type: "output", channel: "build", text }),
    }).finally(() => {
      this.child = null;
    });
  }
  async configure(configureDiagnostics?: Diagnostic[]): Promise<Workspace> {
    if (this.busy) throw new Error("A build is already running");
    this.busy = true;
    try {
      const workspace = this.workspace;
      if (workspace.buildSystem === "native") {
        workspace.targets = await this.sourceProject().configure();
        await this.refreshAnalysis?.();
        return workspace;
      }
      if (this.managed) {
        if (workspace.buildSystem === "dotnet") {
          const started = Date.now(), diagnostics: Diagnostic[] = [];
          let failed = false;
          try {
            workspace.targets = await this.managedProject().configure((file, result) => {
              const output = result.stdout + "\n" + result.stderr;
              const items = parseDiagnostics(output, workspace.root, { project: file, started });
              failed = result.code !== 0;
              if (failed && !items.some(item => item.severity === "error"))
                items.push({path: file, line: 1, column: 1, severity: "error", source: "dotnet", message: output.trim().slice(-2000) || "dotnet restore failed"});
              diagnostics.push(...items);
            });
          } finally {
            configureDiagnostics?.push(...diagnostics);
            this.emit({type:"diagnostics", items: diagnostics, reveal: failed});
          }
        } else workspace.targets = await this.managedProject(configureDiagnostics).configure();
        return workspace;
      }
      if (workspace.buildSystem === "none")
        throw new Error("RUN_TARGET_MISSING");
      if (workspace.buildSystem === "ninja") {
        const result = await execute(await this.tools.require("ninja"), ["-t", "targets"], workspace.root,
          {env: await this.tools.environment()});
        workspace.targets = ninjaTargets(result.stdout, workspace.targets);
        return workspace;
      }
      if (workspace.buildSystem === "make") {
        const overrides = new Map(workspace.targets.filter(t => t.manualExecutable && t.executable).map(t=>[t.name,t.executable]));
        workspace.targets = await makeWorkspaceTargets(workspace.root);
        for (const item of workspace.targets) if (overrides.has(item.name)) {
          item.executable = overrides.get(item.name);
          item.manualExecutable = true;
        }
        await this.makeDatabase(undefined, true);
        return workspace;
      }
      const cmake=await this.tools.require("cmake");
      const configureStarted=Date.now();
      const failPresets=async (log:string)=>{
        const items=await presetDiagnostics(workspace.root,log,configureStarted);
        workspace.targets=[];
        configureDiagnostics?.push(...items);
        this.emit({type:"diagnostics",items,reveal:true});
        throw new Error(items[0]?.message ?? log.trim());
      };
      const hasPresets=await exists(path.join(workspace.root,"CMakePresets.json")) || await exists(path.join(workspace.root,"CMakeUserPresets.json"));
      if (hasPresets) {
        const list=await this.command(cmake,["--list-presets"]);
        if (list.code!==0) return await failPresets(list.stderr || list.stdout);
        const choices=availablePresets(list.stdout);
        workspace.configurePresets=choices;
        if (workspace.cmakePreset!=="" && !choices.includes(workspace.cmakePreset??""))
          workspace.cmakePreset=choices.includes("default")?"default":choices[0];
      } else {
        workspace.configurePresets=undefined;
        workspace.cmakePreset=undefined;
      }
      const preset=workspace.cmakePreset;
      workspace.targets=[];
      const queryFile=(dir:string)=>path.join(dir,".cmake","api","v1","query","codemodel-v2");
      const addQuery=async(dir:string)=>{
        const file=queryFile(dir);
        await fs.mkdir(path.dirname(file),{recursive:true});
        await fs.writeFile(file,"");
      };
      if (!preset) {
        workspace.buildDir=path.join(workspace.root,".sreda","build");
        await addQuery(workspace.buildDir);
      }
      const args = preset ? ["--preset",preset,"--log-level=STATUS"] : [
        "-S",
        workspace.root,
        "-B",
        workspace.buildDir,
        "-DCMAKE_BUILD_TYPE=Debug",
        "-DCMAKE_EXPORT_COMPILE_COMMANDS=ON",
      ];
      if (!preset && !(await exists(path.join(workspace.buildDir, "CMakeCache.txt")))) {
        if (await this.tools.find("ninja")) args.push("-G", "Ninja");
        const cc = await this.tools.find("cc"),
          cxx = await this.tools.find("cxx");
        if (cc) args.push(`-DCMAKE_C_COMPILER=${cc}`);
        if (cxx) args.push(`-DCMAKE_CXX_COMPILER=${cxx}`);
      }
      const invoke=()=>this.command(cmake,args,preset ? {CMAKE_EXPORT_COMPILE_COMMANDS:"ON"} : undefined);
      let result=await invoke();
      if (preset && result.code===0) {
        // CMake expands includes, inheritance and environment macros itself. Its
        // successful configure reports the actual binary directory in this process.
        const directory=[...result.stdout.matchAll(/^-- Build files have been written to: (.+)$/gm)].at(-1)?.[1].trim();
        if (!directory || !path.isAbsolute(directory) || !await exists(path.join(directory,"CMakeCache.txt")))
          throw new Error("CMake did not report its configured binary directory");
        workspace.buildDir=path.normalize(directory);
        if (!await exists(queryFile(workspace.buildDir))) {
          await addQuery(workspace.buildDir);
          result=await invoke();
        }
      }
      const diagnostics = parseDiagnostics(
        result.stdout + "\n" + result.stderr,
        workspace.root,
      );
      if (result.code !== 0 && !diagnostics.length)
        diagnostics.push({
          path: "",
          line: 1,
          column: 1,
          severity: "error",
          message:
            (result.stderr || result.stdout).trim().slice(-2000) ||
            `Command failed (${result.code})`,
        });
      if (result.code !== 0) await locateConfigureIssues(diagnostics, workspace.root, configureStarted);
      configureDiagnostics?.push(...diagnostics);
      this.emit({ type: "diagnostics", items: diagnostics, reveal: result.code !== 0 });
      if (result.code !== 0)
        throw new Error(
          `CMake configure failed (${result.code}). ${result.stderr.slice(-1500)}`,
        );
      workspace.targets = await cmakeTargets(workspace.buildDir,name=>workspace.cmakeConfiguration=name);
      await this.refreshAnalysis?.();
      return workspace;
    } finally {
      this.busy = false;
    }
  }
  async build(target?: string) {
    if (this.busy || this.child)
      throw new Error("A build or program is already running");
    if (target && target.startsWith("-")) throw new Error("Invalid target");
    const configureDiagnostics: Diagnostic[] = [];
    if (this.managed) await this.configure(configureDiagnostics);
    if (this.workspace.buildSystem === "cmake") await this.configure(configureDiagnostics);
    if (this.workspace.buildSystem === "native") await this.configure();
    const makeEnv = this.workspace.buildSystem === "make" ? await this.makeDatabase(target) : undefined;
    this.busy = true;
    try {
      const workspace = this.workspace;
      if (workspace.buildSystem === "none")
        throw new Error("No build system found");
      if (target && !workspace.targets.some((item) => item.name === target))
        throw new Error(
          "Target no longer exists. Refresh project configuration.",
        );
      const buildStarted = Date.now();
      const result = this.managed
        ? await this.managedProject().build(target)
        : workspace.buildSystem === "native"
          ? await this.sourceProject().build(target)
          : workspace.buildSystem === "cmake"
            ? await this.command(await this.tools.require("cmake"), [
                "--build",
                workspace.buildDir,
                ...(workspace.cmakeConfiguration ? ["--config",workspace.cmakeConfiguration] : []),
                ...(target ? ["--target", target] : []),
                "--parallel",
              ])
            : workspace.buildSystem === "ninja"
              ? await this.command(await this.tools.require("ninja"), target ? [target] : [])
            : await this.command(await this.tools.require("make"), [
                ...(target ? [target] : []),
                "-j2",
              ], makeEnv);
      const make = workspace.buildSystem === "make"
        ? await collectMakeDiagnostics(result.stderr, result.stdout, workspace.root, buildStarted) : undefined;
      const output = result.stdout + "\n" + (make?.remaining ?? result.stderr);
      const diagnostics = parseDiagnostics(output, workspace.root, { started: buildStarted,
        project: (target ? workspace.targets.find(item => item.name === target) : workspace.targets[0])?.entry });
      await locateClangBuildSites(diagnostics,workspace.root,buildStarted);
      await locateElfScriptIssues(diagnostics,workspace.root,workspace.buildSystem==="cmake"?workspace.buildDir:workspace.root,buildStarted);
      if (diagnostics.some(issue=>issue.code === "LNK4017"))
        await locateDefinitionFileEdits(diagnostics, workspace.root, buildStarted);
      await locateMismatchSettings(diagnostics,workspace,buildStarted,async ()=>{
        const database = await execute(await this.tools.require("ninja"),["-t","compdb"],workspace.root,{env:await this.tools.environment()});
        return database.code === 0 ? database.stdout : "[]";
      });
      if (make) diagnostics.unshift(...make.issues);
      if (result.code !== 0 && (workspace.buildSystem === "ninja" || workspace.buildSystem === "cmake")) {
        const directory = workspace.buildSystem === "ninja" ? workspace.root : workspace.buildDir;
        diagnostics.unshift(...await collectNinjaDiagnostics(result.stderr, workspace.root, directory, buildStarted));
      }
      if (workspace.buildSystem === "go" && result.code !== 0)
        diagnostics.unshift(...await goModuleDiagnostics(result.stderr, workspace.root, buildStarted));
      if (workspace.buildSystem === "cmake" && result.code !== 0)
        await locateLinkLibraries(diagnostics, workspace, target, buildStarted);
      if (workspace.buildSystem === "maven")
        diagnostics.unshift(...mavenModelDiagnostics(output, workspace.root, buildStarted));
      {
        const stamps = new Map<string, number | undefined>();
        for (const issue of diagnostics) {
          const provider = issue.reference?.provider;
          if (!issue.path || !(provider === "dotnet-analyzers" && issue.code === "CA1825" ||
              provider === "aspnet-analyzers" && issue.code === "ASP0019" ||
              provider === "clang" && issue.reportedSourceLine && implicitStandardHeader(issue.reference!.code))) continue;
          if (!stamps.has(issue.path)) {
            const stat = await within(workspace.root, issue.path).then(file => fs.stat(file)).catch(() => undefined);
            stamps.set(issue.path, stat?.isFile() && stat.mtimeMs < buildStarted ? stat.mtimeMs : undefined);
          }
          issue.buildSourceStamp = stamps.get(issue.path);
        }
      }
      if (workspace.buildSystem === "maven" && result.code !== 0 && !diagnostics.some(issue=>issue.severity==="error"))
        diagnostics.push(mavenFailure(output));
      if (result.code !== 0 && !diagnostics.length)
        diagnostics.push({
          path: "",
          line: 1,
          column: 1,
          severity: "error",
          message:
            (result.stderr || result.stdout).trim().slice(-2000) ||
            `Command failed (${result.code})`,
        });
      if (configureDiagnostics.length) {
        const emitted = new Set(diagnostics.map(item => JSON.stringify(item)));
        const earlier = configureDiagnostics.filter(item => {
          const key = JSON.stringify(item);
          if (emitted.has(key)) return false;
          emitted.add(key);
          return true;
        });
        diagnostics.unshift(...earlier);
      }
      const reveal = result.code !== 0 && diagnostics.some(d => d.source === "Linker" || d.source === "Make" ||
        d.source === "Ninja" || (d.severity === "error" && d.reference?.provider === "clang"));
      this.emit({ type: "diagnostics", items: diagnostics, reveal });
      this.emit({
        type: "output",
        channel: "build",
        text: `\n[exit ${result.code}]\n`,
      });
      return { code: result.code, diagnostics };
    } finally {
      this.busy = false;
    }
  }
  async executable(targetName: string): Promise<string> {
    const target = this.workspace.targets.find(
      (item) => item.name === targetName,
    );
    if (!target) throw new Error("Select a build target");
    if (this.workspace.buildSystem === "ninja" && !target.manualExecutable) {
      const ninja = await this.tools.require("ninja"), root = this.workspace.root, env = await this.tools.environment();
      const commands = await execute(ninja,["-t","commands",...(targetName ? [targetName] : [])],root,{env});
      const binaries = commands.code === 0 ? await makeLinkOutputs(commands.stdout,root,async expanded=>{
        const args = targetName ? ["compdb-targets",...(expanded ? ["-x"] : []),targetName] : ["compdb",...(expanded ? ["-x"] : [])];
        const result = await execute(ninja,["-t",...args],root,{env});
        if (result.code !== 0) return [];
        try {
          const entries = JSON.parse(result.stdout);
          return Array.isArray(entries) ? entries.filter(entry=>entry && typeof entry.command === "string" &&
            typeof entry.directory === "string" && typeof entry.output === "string") : [];
        } catch { return []; }
      }) : [];
      const selectedOutput = path.resolve(this.workspace.root, targetName);
      target.executable = binaries.includes(selectedOutput) ? selectedOutput : binaries.length === 1 ? binaries[0] : undefined;
    }
    if (target.executable && (await exists(target.executable)))
      return target.executable;
    if ((this.workspace.buildSystem === "make" || this.workspace.buildSystem === "ninja") && target.executable && process.platform === "win32" &&
        await exists(target.executable+".exe")) return target.executable+".exe";
    if (target.kind === "MAKE_DEFAULT") throw new Error("EXECUTABLE_MISSING");
    if (this.workspace.buildSystem === "make") {
      for (const candidate of [
        targetName,
        `${targetName}.exe`,
        `bin/${targetName}`,
        `bin/${targetName}.exe`,
        `build/${targetName}`,
        `build/${targetName}.exe`,
      ]) {
        const absolute = path.resolve(this.workspace.root, candidate);
        if ((await exists(absolute)) && (await fs.stat(absolute)).isFile()) {
          target.executable = absolute;
          return absolute;
        }
      }
    }
    throw new Error("EXECUTABLE_MISSING");
  }
  private async makeDatabase(target?: string, discoverDefault = false) {
    const result = await execute(
      await this.tools.require("make"),
      ["--dry-run", "--always-make", ...(discoverDefault ? ["--print-data-base"] : []), ...(target ? [target] : [])],
      this.workspace.root,
      { env: await this.tools.environment() },
    );
    const database = discoverDefault ? result.stdout.indexOf("# Make data base, printed on ") : -1;
    const commands = database >= 0 ? result.stdout.slice(0,database) : discoverDefault ? "" : result.stdout;
    const defaultGoal = database >= 0 ? /^\.DEFAULT_GOAL := ([^\r\n]+)$/m.exec(result.stdout.slice(database))?.[1].trim() : undefined;
    const selected = this.workspace.targets.find(item => item.name === (target ?? ""));
    if (defaultGoal && selected && !/\s/.test(defaultGoal)) selected.buildTask = defaultGoal;
    const outputs = await makeLinkOutputs(commands,this.workspace.root);
    if (selected) {
      // A manual choice takes precedence. Automatic discovery is refreshed on every build.
      if (!selected.manualExecutable) selected.executable = outputs.length === 1 ? outputs[0] : undefined;
      if (discoverDefault && selected.executable) {
        const named = this.workspace.targets.find(t => t.name === defaultGoal);
        if (named && !named.manualExecutable) named.executable = selected.executable;
      }
    }
    const entries = compilationDatabase(commands, this.workspace.root);
    if (entries.length) {
      await fs.mkdir(this.workspace.buildDir, { recursive: true });
      await fs.writeFile(
        path.join(this.workspace.buildDir, "compile_commands.json"),
        JSON.stringify(entries, null, 2),
      );
      await this.refreshAnalysis?.();
    }
    return makeMsvcEnvironment(commands, process.env);
  }
  async run(target: string, args: string[]) {
    const result = await this.build(target);
    if (result.code !== 0) throw new Error("BUILD_FAILED");
    const spec = await this.launchSpec(target, args);
    const executable = spec.command;
    args = spec.args;
    this.emit({
      type: "output",
      channel: "run",
      text: `$ ${executable} ${args.join(" ")}\n`,
    });
    const child = spawn(executable, args, {
      cwd: this.workspace.root,
      env: { ...(await this.tools.environment()), ...spec.env },
      windowsHide: true,
      detached: process.platform !== "win32",
    });
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    let runtimeError = "";
    let runtimeOutput = "";
    const live = new Map<string, NonNullable<ReturnType<typeof frameworkDiagnostic>>>();
    const diagnosticKey = (item: {source?:string;code?:string|number}) => JSON.stringify([item.source,item.code]);
    const onLine = (line: string) => {
      const issue = frameworkDiagnostic(line);
      if (!issue || this.child !== child) return;
      const key = diagnosticKey(issue);
      if (live.get(key)?.message === issue.message) return;
      live.set(key, issue);
      this.emit({ type: "diagnostics", items: [...result.diagnostics, ...live.values()] });
    };
    // Keep partial lines separate because stdout and stderr are independent streams.
    function lineReader() {
      let partial = "";
      return (text: string) => {
        const lines = (partial + text).split(/\r?\n/);
        partial = lines.pop()!.slice(-100000);
        lines.forEach(onLine);
      };
    }
    const stdout = lineReader(), stderr = lineReader();
    child.stdout.on("data", (text) => {
      runtimeOutput = (runtimeOutput + text).slice(-100000);
      this.emit({ type: "output", channel: "run", text });
      stdout(text);
    });
    child.stderr.on("data", (text) => {
      runtimeError = (runtimeError + text).slice(-100000);
      this.emit({ type: "output", channel: "run", text });
      stderr(text);
    });
    child.on("close", (code,signal) => {
      stdout("\n");
      stderr("\n");
      if (this.child && this.child !== child) return;
      if (this.child === child) this.child = null;
      if (code || signal==="SIGABRT") {
        const items = parseDiagnostics(runtimeOutput + "\n" + runtimeError, this.workspace.root);
        const exception=!this.managed && cppRuntimeDiagnostic(runtimeError,code,signal);
        if (exception) items.unshift(exception);
        const extra = items.filter(item => !live.has(diagnosticKey(item)));
        if (extra.length) this.emit({ type: "diagnostics", items: [...result.diagnostics, ...live.values(), ...extra],reveal:!!exception });
      }
      this.emit({ type: "runExit", code,signal });
    });
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
  }
  async stop() {
    await killTree(this.child);
    this.child = null;
  }
  async launchSpec(target: string, args: string[]): Promise<LaunchSpec> {
    return this.managed
      ? this.managedProject().launch(target, args)
      : { command: await this.executable(target), args };
  }
  async test(scope?: GoTestSelection) {
    if (this.busy || this.child)
      throw new Error("A build or program is already running");
    if (!scope && !this.managed)
      throw new Error("No test runner configured for this project");
    const restored: Diagnostic[] = [];
    if (!scope && this.workspace.buildSystem === "python") await this.configure(restored);
    this.busy = true;
    try {
      const root = scope ? path.dirname(await within(this.workspace.root,scope.file)) : this.workspace.root;
      const buildSystem = scope ? "go" : this.workspace.buildSystem;
      const collect = buildSystem === "maven" || buildSystem === "gradle"
        ? await watchJavaTestReports(root, buildSystem) : undefined;
      const started = Date.now();
      const result = await this.managedProject().test(scope);
      const output = result.stdout + "\n" + result.stderr;
      const diagnostics = [...restored, ...parseDiagnostics(output, root, {started})];
      if (buildSystem === "go" && result.code !== 0)
        diagnostics.unshift(...await goModuleDiagnostics(result.stderr, root, started));
      if (buildSystem === "maven")
        diagnostics.unshift(...mavenModelDiagnostics(output,root,started));
      if (collect) diagnostics.unshift(...await collect(output));
      if (buildSystem === "maven" && result.code !== 0 && !diagnostics.some(issue=>issue.severity==="error"))
        diagnostics.push(mavenFailure(output));
      this.emit({type: "diagnostics", items: diagnostics});
      this.emit({
        type: "output",
        channel: "build",
        text: `\n[tests exit ${result.code}]\n`,
      });
      return {...result,diagnostics};
    } finally {
      this.busy = false;
    }
  }
  async addDependency(name: string, version: string) {
    if (this.busy || this.child)
      throw new Error("Stop the running program before changing dependencies");
    this.busy = true;
    try {
      await this.managedProject().addDependency(name.trim(), version.trim());
    } finally {
      this.busy = false;
    }
  }
  input(text: string) {
    if (!this.child?.stdin || this.busy) throw new Error("No running program");
    this.child.stdin.write(text);
  }
}
