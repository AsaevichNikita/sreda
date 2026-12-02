import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { splitCommandLine } from "./compilation";
import type { Workspace, Target } from "../shared/types";
import type { ToolRegistry } from "./tools";
import type { Result } from "./process";

const ignored = new Set([
  "node_modules",
  "vendor",
  "target",
  "dist",
  "build",
  "bin",
  "obj",
  "__pycache__",
  "venv",
]);
export async function discoverSources(
  root: string,
  extensions: RegExp,
): Promise<string[]> {
  const result: string[] = [];
  async function visit(directory: string) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (
        entry.name.startsWith(".") ||
        ignored.has(entry.name) ||
        entry.name.startsWith("cmake-build-") ||
        entry.isSymbolicLink()
      )
        continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (extensions.test(entry.name)) result.push(file);
    }
  }
  await visit(root);
  return result.sort();
}
export function hasNativeMain(source: string) {
  const code = source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    " ",
  );
  return /\b(?:main|wmain)\s*\([^;{}]*\)\s*(?:noexcept\s*)?(?:->\s*int\s*)?\{/.test(
    code,
  );
}
const inside = (root: string, file: string) => {
  const relative = path.relative(root, file);
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
  );
};

interface ImportedCommand {
  directory?: string;
  file: string;
  arguments?: string[];
  command?: string;
}

interface CommandLocation { entry: ImportedCommand; directory: string; originalRoot: string }

function importedCommands(root: string, files: string[], entries: ImportedCommand[]) {
  const key = (file: string) => process.platform === "win32" ? file.toLowerCase() : file;
  const sources = new Set(files.map(key));
  const exact = new Map<string, CommandLocation>();
  const relocated = new Map<string, CommandLocation | null>();
  for (const entry of entries) {
    const directory = path.resolve(root, entry.directory || ".");
    const source = path.resolve(directory, entry.file);
    if (inside(root, source)) {
      if (!exact.has(key(source))) exact.set(key(source), { entry, directory, originalRoot: root });
      continue;
    }
    // A moved src/main.cpp is a closer match than an unrelated main.cpp in the root.
    let matched: { file: string; originalRoot: string } | undefined;
    for (let parent = path.dirname(source); ; parent = path.dirname(parent)) {
      const file = key(path.resolve(root, path.relative(parent, source)));
      if (sources.has(file)) matched = { file, originalRoot: parent };
      if (parent === path.dirname(parent)) break;
    }
    if (!matched) continue;
    const previous = relocated.get(matched.file);
    if (previous === undefined) relocated.set(matched.file, { entry, directory, originalRoot: matched.originalRoot });
    else if (previous && path.relative(previous.originalRoot, matched.originalRoot)) relocated.set(matched.file, null);
  }
  return (file: string) => exact.get(key(file)) ?? relocated.get(key(file));
}

export class SourceProject {
  constructor(
    private workspace: Workspace,
    private tools: ToolRegistry,
    private run: (command: string, args: string[], cwd?: string) => Promise<Result>,
  ) {}
  async configure(): Promise<Target[]> {
    const files = await discoverSources(
      this.workspace.root,
      /\.(c|cc|cpp|cxx)$/i,
    );
    const targets: Target[] = [];
    for (const file of files)
      if (hasNativeMain(await fs.readFile(file, "utf8"))) {
        const name = path
          .relative(this.workspace.root, file)
          .replaceAll("\\", "/");
        targets.push({
          name,
          kind: "EXECUTABLE",
          entry: file,
          executable: path.join(
            this.workspace.buildDir,
            "programs",
            createHash("sha256").update(name).digest("hex").slice(0, 12),
            path.basename(file, path.extname(file)) +
              (process.platform === "win32" ? ".exe" : ""),
          ),
        });
      }
    await this.database(files);
    return targets;
  }
  private async database(files: string[]) {
    const { root, buildDir } = this.workspace;
    let imported: ImportedCommand[] = [];
    let sharedFlags: string[] = [];
    try {
      imported = JSON.parse(
        await fs.readFile(path.join(root, "compile_commands.json"), "utf8"),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      try {
        sharedFlags = (await fs.readFile(path.join(root, "compile_flags.txt"), "utf8"))
          .replace(/^\uFEFF/, "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      } catch (flagsError) {
        if ((flagsError as NodeJS.ErrnoException).code !== "ENOENT") throw flagsError;
      }
    }
    const findCommand = importedCommands(root, files, imported);
    const entries: { directory: string; file: string; arguments: string[] }[] =
      [];
    for (const file of files) {
      const c = path.extname(file).toLowerCase() === ".c";
      const compiler = await this.tools.require(c ? "cc" : "cxx");
      const match = findCommand(file);
      const original = match
        ? (match.entry.arguments ?? splitCommandLine(match.entry.command ?? "")).slice(1)
        : sharedFlags;
      const workingDirectory = match?.directory ?? root;
      const projectPath = (value: string) => {
        const absolute = path.resolve(workingDirectory, value);
        return match && inside(match.originalRoot, absolute)
          ? path.resolve(root, path.relative(match.originalRoot, absolute)) : absolute;
      };
      const mappedDirectory = projectPath(".");
      const directory = mappedDirectory === root || (await fs.stat(mappedDirectory).catch(() => null))?.isDirectory()
        ? mappedDirectory : root;
      const flags: string[] = [];
      let standard = c ? "c17" : "c++20";
      for (let index = 0; index < original.length; index++) {
        const flag = original[index];
        const std = /^(?:-std=|\/std:|\/clang:-std=)(.+)$/.exec(flag);
        if (std) {
          standard = std[1] === "c++latest" ? "c++23" : std[1];
          continue;
        }
        const include = /^(?:-I|\/I|-isystem|-iquote)(.*)$/.exec(flag);
        if (include) {
          const value = include[1] || original[++index];
          if (!value || /Microsoft Visual Studio|Windows Kits/i.test(value))
            continue;
          flags.push(
            flag.startsWith("-isystem")
              ? "-isystem"
              : flag.startsWith("-iquote")
                ? "-iquote"
                : "-I",
            projectPath(value),
          );
        } else if (flag === "-include" || flag === "-imacros" || flag.startsWith("/FI")) {
          const value = (flag.startsWith("/FI") && flag.slice(3)) || original[++index];
          if (value) flags.push(flag.startsWith("/FI") ? "-include" : flag,
            path.isAbsolute(value) ? projectPath(value) : value);
        } else if (/^(?:-D|\/D|-U)/.test(flag)) {
          const option = flag.startsWith("/D") ? "-D" + flag.slice(2) : flag;
          flags.push(option);
          if (option.length === 2 && original[index + 1])
            flags.push(original[++index]);
        } else if (
          /^(?:-W[a-z][a-z0-9+-]*(?:=[a-z0-9][a-z0-9+-]*)?|-w|-pedantic(?:-errors)?|-f(?:no-)?(?:exceptions|rtti)|-pthread|-m(?:32|64)|-fopenmp)$/.test(
            flag,
          )
        )
          flags.push(flag);
      }
      entries.push({
        directory,
        file,
        arguments: [
          compiler,
          `-std=${standard}`,
          "-g",
          "-O0",
          "-Wall",
          "-Wextra",
          "-I",
          root,
          "-iquote",
          path.join(root, "headers"),
          "-iquote",
          path.join(root, "include"),
          ...flags,
          "-c",
          file,
        ],
      });
    }
    await fs.mkdir(buildDir, { recursive: true });
    await fs.writeFile(
      path.join(buildDir, "compile_commands.json"),
      JSON.stringify(entries, null, 2),
    );
    return entries;
  }
  async build(name?: string): Promise<Result> {
    const { root, targets } = this.workspace;
    const target =
      targets.find((item) => item.name === name) ??
      (!name ? targets[0] : undefined);
    if (!target)
      throw new Error(
        "No C/C++ main function found. Select a program entry point.",
      );
    const all = await discoverSources(root, /\.(c|cc|cpp|cxx)$/i);
    const files = all.filter((file) => {
      if (file === target.entry) return true;
      if (targets.some((item) => item.entry === file)) return false;
      const owners = targets.filter((item) =>
        inside(path.dirname(item.entry!), file),
      );
      const deepest = Math.max(
        0,
        ...owners.map((item) => path.dirname(item.entry!).length),
      );
      return (
        !owners.length ||
        owners.some(
          (item) =>
            item === target && path.dirname(item.entry!).length === deepest,
        )
      );
    });
    const entries = await this.database(all),
      objects: string[] = [];
    let stdout = "",
      stderr = "";
    await fs.mkdir(path.dirname(target.executable!), { recursive: true });
    for (const file of files) {
      const entry = entries.find((entry) => entry.file === file)!;
      const object = path.join(
        path.dirname(target.executable!),
        createHash("sha256").update(file).digest("hex").slice(0, 16) + ".o",
      );
      const result = await this.run(entry.arguments[0], [
        ...entry.arguments.slice(1),
        "-o",
        object,
      ], entry.directory);
      stdout = (stdout + result.stdout).slice(-8_000_000);
      stderr = (stderr + result.stderr).slice(-8_000_000);
      if (result.code !== 0) return { ...result, stdout, stderr };
      objects.push(object);
    }
    const compiler = await this.tools.require(
      files.some((file) => !file.endsWith(".c")) ? "cxx" : "cc",
    );
    const linkFlags = [
      ...new Set(
        entries.flatMap((entry) =>
          entry.arguments.filter(
            (arg) => arg === "-pthread" || arg === "-fopenmp",
          ),
        ),
      ),
    ];
    const linked = await this.run(compiler, [
      "-g",
      ...objects,
      ...linkFlags,
      "-o",
      target.executable!,
    ]);
    return {
      ...linked,
      stdout: stdout + linked.stdout,
      stderr: stderr + linked.stderr,
    };
  }
}
