import { execFile } from "node:child_process";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { exists } from "./workspace";
import type { Settings, ToolName, ToolStatus } from "../shared/types";

export const toolNames: ToolName[] = [
  "cmake",
  "make",
  "ninja",
  "cc",
  "cxx",
  "clangd",
  "clang-tidy",
  "clang-format",
  "lldb-dap",
  "codelldb",
  "git",
  "ssh",
  "python",
  "java",
  "javac",
  "go",
  "gopls",
  "gofmt",
  "dlv",
  "dotnet",
  "csharp-ls",
  "netcoredbg",
  "lua",
  "lua-language-server",
  "stylua",
  "helm_ls",
  "helm",
  "actionlint",
  "hadolint",
  "promtool",
  "docker",
  "kubectl",
  "hubble",
  "shfmt",
  "shellcheck",
  "bash",
];

const windows = process.platform === "win32";
let windowsPath: { until: number; entries: Promise<string[]> } | undefined;

function installedWindowsPath(): Promise<string[]> {
  if (!windows) return Promise.resolve([]);
  if (windowsPath && windowsPath.until > Date.now()) return windowsPath.entries;
  const command = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const script = [
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "[Environment]::GetEnvironmentVariable('Path', 'Machine')",
    "[Environment]::GetEnvironmentVariable('Path', 'User')",
  ].join("; ");
  const entries = new Promise<string[]>((resolve) => {
    execFile(
      command,
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 2500 },
      (error, output) => resolve(error ? [] : output.split(/\r?\n/)),
    );
  });
  windowsPath = { until: Date.now() + 5000, entries };
  return entries;
}

async function pathDirectories() {
  const sources = [process.env.PATH ?? "", ...(await installedWindowsPath())];
  const unique = new Map<string, string>();
  for (const entry of sources.flatMap((source) =>
    source.split(path.delimiter),
  )) {
    const directory = entry.trim().replace(/^"(.*)"$/, "$1");
    const expanded = windows
      ? directory.replace(
          /%([^%]+)%/g,
          (match, name: string) => process.env[name] ?? match,
        )
      : directory;
    if (!path.isAbsolute(expanded)) continue;
    const key = windows ? expanded.toLowerCase() : expanded;
    if (!unique.has(key)) unique.set(key, expanded);
  }
  return [...unique.values()];
}

async function executable(file: string) {
  try {
    if (!(await fs.stat(file)).isFile()) return false;
    if (!windows) await fs.access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export class ToolRegistry {
  private cache = new Map<
    ToolName,
    { key: string; file: string | null; until: number }
  >();
  constructor(private settings: () => Settings) {}
  clear() {
    this.cache.clear();
    windowsPath = undefined;
  }
  async localDirectory() {
    const portable = path.resolve(
      path.dirname(process.execPath),
      "../..",
      ".tools",
    );
    return (
      process.env.SREDA_TOOLS ??
      ((await exists(portable))
        ? portable
        : path.join(process.env.SREDA_APP_PATH ?? process.cwd(), ".tools"))
    );
  }
  async find(name: ToolName): Promise<string | null> {
    const configured = this.settings().tools[name];
    if (configured && (await executable(configured))) return configured;
    const [local, onPath] = await Promise.all([
      this.localDirectory(),
      pathDirectories(),
    ]);
    const key = [local, ...onPath].join(path.delimiter);
    const cached = this.cache.get(name);
    if (cached?.key === key && cached.until > Date.now()) return cached.file;
    const remember = (file: string | null) => {
      this.cache.set(name, {
        key,
        file,
        until: Date.now() + (file ? 30000 : 1500),
      });
      return file;
    };
    // The Windows launcher forwards to WSL. Local script targets pass native file paths.
    const wslBashLauncher =
      process.platform === "win32" && name === "bash"
        ? path
            .resolve(
              process.env.SystemRoot ?? "C:\\Windows",
              "System32",
              "bash.exe",
            )
            .toLowerCase()
        : undefined;
    const aliases =
      name === "python"
        ? ["python3", "python"]
        : name === "cc"
          ? ["clang", "gcc", "cc"]
          : name === "cxx"
            ? ["clang++", "g++", "c++"]
            : name === "make"
              ? ["make", "mingw32-make"]
              : name === "lldb-dap"
                ? ["lldb-dap", "lldb-vscode"]
                : [name];
    const directories = [
      path.join(local, "llvm", "bin"),
      path.join(local, "cmake", "bin"),
      path.join(local, "ninja"),
      path.join(local, "make", "bin"),
      path.join(local, "jdk", "bin"),
      path.join(local, "go", "bin"),
      path.join(local, "go-tools"),
      path.join(local, "dotnet-tools"),
      path.join(local, "netcoredbg"),
      path.join(local, "lua"),
      path.join(local, "lua-ls", "bin"),
      path.join(local, "stylua"),
      path.join(local, "helm-ls"),
      path.join(local, "helm"),
      path.join(local, "actionlint"),
      path.join(local, "hadolint"),
      path.join(local, "prometheus"),
      path.join(local, "docker"),
      path.join(local, "kubectl"),
      path.join(local, "hubble"),
      path.join(local, "shell-tools"),
      ...onPath,
      "/opt/homebrew/bin",
      "/usr/local/bin",
    ];
    if (process.platform === "win32")
      directories.push(
        "C:/Program Files/CMake/bin",
        "C:/Program Files/LLVM/bin",
        "C:/msys64/ucrt64/bin",
        "C:/msys64/mingw64/bin",
        "C:/msys64/usr/bin",
      );
    if (process.platform === "win32") {
      directories.push("C:/Program Files/dotnet");
      const programFiles = process.env.ProgramFiles ?? "C:/Program Files";
      if (name === "kubectl" || name === "docker")
        directories.push(
          path.join(programFiles, "Docker", "Docker", "resources", "bin"),
        );
      if (name === "bash")
        directories.push(path.join(programFiles, "Git", "bin"));
      const pythonRoot = path.join(
        os.homedir(),
        "AppData",
        "Local",
        "Programs",
        "Python",
      );
      for (const directory of (await fs.readdir(pythonRoot).catch(() => []))
        .filter((value) => /^Python\d/.test(value))
        .sort()
        .reverse())
        directories.push(path.join(pythonRoot, directory));
      if (process.env.JAVA_HOME)
        directories.push(path.join(process.env.JAVA_HOME, "bin"));
    }
    for (const directory of directories.filter(Boolean)) {
      for (const alias of aliases) {
        const file = path.join(
          directory,
          alias + (process.platform === "win32" ? ".exe" : ""),
        );
        if (/[/\\]WindowsApps[/\\]/i.test(file)) continue;
        if (
          wslBashLauncher &&
          path.resolve(file).toLowerCase() === wslBashLauncher
        )
          continue;
        if (await executable(file)) return remember(file);
      }
    }
    if (name === "codelldb") {
      const extensions = path.join(os.homedir(), ".vscode", "extensions");
      for (const directory of (await fs.readdir(extensions).catch(() => []))
        .filter((name) => name.startsWith("vadimcn.vscode-lldb-"))
        .sort()
        .reverse()) {
        const file = path.join(
          extensions,
          directory,
          "adapter",
          "codelldb" + (process.platform === "win32" ? ".exe" : ""),
        );
        if (await executable(file)) return remember(file);
      }
    }
    if (name === "clangd") {
      const storage =
        process.platform === "win32"
          ? path.join(process.env.APPDATA ?? "", "Code", "User")
          : process.platform === "darwin"
            ? path.join(
                os.homedir(),
                "Library",
                "Application Support",
                "Code",
                "User",
              )
            : path.join(os.homedir(), ".config", "Code", "User");
      const installs = path.join(
        storage,
        "globalStorage",
        "llvm-vs-code-extensions.vscode-clangd",
        "install",
      );
      for (const version of (await fs.readdir(installs).catch(() => []))
        .sort()
        .reverse()) {
        for (const directory of await fs
          .readdir(path.join(installs, version))
          .catch(() => [])) {
          const file = path.join(
            installs,
            version,
            directory,
            "bin",
            "clangd" + (process.platform === "win32" ? ".exe" : ""),
          );
          if (await executable(file)) return remember(file);
        }
      }
    }
    return remember(null);
  }
  async require(name: ToolName): Promise<string> {
    const file = await this.find(name);
    if (!file) throw new Error(`TOOL_MISSING:${name}`);
    return file;
  }
  async status(): Promise<ToolStatus[]> {
    return Promise.all(
      toolNames.map(async (name) => ({ name, path: await this.find(name) })),
    );
  }
  async environment(): Promise<NodeJS.ProcessEnv> {
    const paths = (await this.status()).flatMap((item) =>
      item.path ? [path.dirname(item.path)] : [],
    );
    const cc = await this.find("cc"),
      cxx = await this.find("cxx");
    const env = { ...process.env };
    if (windows)
      for (const key of Object.keys(env))
        if (key.toLowerCase() === "path") delete env[key];
    return {
      ...env,
      DOTNET_CLI_TELEMETRY_OPTOUT: "1",
      DOTNET_GENERATE_ASPNET_CERTIFICATE: "false",
      DOTNET_CLI_UI_LANGUAGE: "en",
      ...((await this.find("java"))
        ? { JAVA_HOME: path.dirname(path.dirname((await this.find("java"))!)) }
        : {}),
      ...(cc ? { CC: process.env.CC ?? path.basename(cc) } : {}),
      ...(cxx ? { CXX: process.env.CXX ?? path.basename(cxx) } : {}),
      PATH: [...new Set([...paths, ...(await pathDirectories())])].join(
        path.delimiter,
      ),
    };
  }
}
