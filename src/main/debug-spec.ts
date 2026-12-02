import path from "node:path";
import type { ProjectService } from "./project";
import type { ToolRegistry } from "./tools";
import type { LanguageManager } from "./language";
import type { DebugSpec } from "./debug";
import { debuggerExecutablePath } from "./windows-path";

export async function debugSpec(
  project: ProjectService,
  tools: ToolRegistry,
  languages: LanguageManager,
  name: string,
  args: string[],
): Promise<DebugSpec> {
  const { buildSystem, root, targets } = project.workspace;
  if (buildSystem === "shell")
    throw new Error(
      "Bash debugging is not configured. Use Run or the terminal.",
    );
  const run = await project.launchSpec(name, args);
  const target = targets.find((item) => item.name === name)!;
  const local = await tools.localDirectory();
  const launch = {
    cwd: root,
    args,
    stopOnEntry: false,
    console: "internalConsole",
    env: run.env,
  };
  if (buildSystem === "python")
    return {
      adapterId: "python",
      command: path.join(
        local,
        "python-tools",
        process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
      ),
      args: ["-m", "debugpy.adapter"],
      launch: {
        ...launch,
        python: run.command,
        justMyCode: true,
        ...(target.kind === "PYTHON_MODULE"
          ? {
              module: "uvicorn",
              args: [target.entry!, "--host", "127.0.0.1", ...args],
            }
          : { program: target.entry }),
      },
    };
  if (buildSystem === "go")
    return {
      adapterId: "go",
      command: await tools.require("dlv"),
      args: ["dap", "--listen=127.0.0.1:0"],
      portPattern: /DAP server listening at: 127\.0\.0\.1:(\d+)/,
      launch: { ...launch, mode: "exec", program: run.command },
    };
  if (buildSystem === "dotnet")
    return {
      adapterId: "coreclr",
      command: await debuggerExecutablePath(await tools.require("netcoredbg")),
      args: ["--interpreter=vscode"],
      launch: { ...launch, program: run.args[0] },
    };
  if (buildSystem === "java" || buildSystem === "maven" || buildSystem === "gradle") {
    const port = await languages
      .session("java")
      .request("workspace/executeCommand", {
        command: "vscode.java.startDebugSession",
        arguments: [],
      });
    return {
      adapterId: "java",
      port,
      launch: {
        ...launch,
        args: args
          .map(
            (arg) =>
              '"' + arg.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"',
          )
          .join(" "),
        mainClass: target.mainClass,
        javaExec: run.command,
        classPaths: run.args[1].split(path.delimiter),
      },
    };
  }
  if (buildSystem === "lua")
    return {
      adapterId: "lua",
      command: path.join(
        local,
        "lua-debug",
        "extension",
        "bin",
        "lua-debug" + (process.platform === "win32" ? ".exe" : ""),
      ),
      launch: {
        ...launch,
        type: "lua",
        request: "launch",
        name: target.name,
        program: target.entry,
        luaVersion: "lua54",
        luaArch: process.arch === "arm64" ? "arm64" : "x86_64",
        sourceCoding: process.platform === "win32" ? "ansi" : "utf8",
        outputCapture: ["print", "io.write"],
      },
    };
  const dap = await tools.find("lldb-dap");
  return {
    adapterId: dap ? "lldb" : "codelldb",
    command: dap ?? (await tools.require("codelldb")),
    args: dap ? [] : ["--port", "0"],
    portPattern: dap ? undefined : /Listening on port (\d+)/i,
    launch: { ...launch, program: run.command, terminal: "console" },
  };
}
