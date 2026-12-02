import fs from "node:fs/promises";
import path from "node:path";
import { discoverSources } from "./source-project";
import {
  projectTemplates,
  type BuildSystem,
  type TemplateId,
} from "../shared/languages";
import type {
  FileContent,
  FileEntry,
  Target,
  Workspace,
} from "../shared/types";

export const exists = async (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );
export async function within(root: string, file: string): Promise<string> {
  const absolute = path.resolve(root, file);
  const base = await fs.realpath(root);
  const actual = await fs
    .realpath(absolute)
    .catch(async () =>
      path.join(
        await fs.realpath(path.dirname(absolute)),
        path.basename(absolute),
      ),
    );
  const relative = path.relative(base, actual);
  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  )
    throw new Error("Path is outside the workspace");
  return actual;
}
export async function inspectWorkspace(root: string): Promise<Workspace> {
  root = await fs.realpath(root);
  if (!(await fs.stat(root)).isDirectory())
    throw new Error("Choose a project directory");
  const metadata = await fs
    .readFile(path.join(root, ".sreda", "project.json"), "utf8")
    .then((text) => JSON.parse(text))
    .catch(() => ({}));
  const template = projectTemplates.find(
    (item) => item.id === metadata.template,
  );
  const names = await fs.readdir(root);
  let buildSystem: BuildSystem = (await exists(
    path.join(root, "CMakeLists.txt"),
  ))
    ? "cmake"
    : (await exists(path.join(root, "Makefile"))) ||
        (await exists(path.join(root, "makefile"))) ||
        (await exists(path.join(root, "GNUmakefile")))
      ? "make"
      : names.includes("build.ninja") ? "ninja"
      : names.includes("go.mod") || names.includes("go.work")
        ? "go"
        : names.some((name) => name.endsWith(".csproj"))
          ? "dotnet"
          : names.includes("pom.xml")
            ? "maven"
            : names.some(name => ["build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"].includes(name))
              ? "gradle"
            : names.includes("pyproject.toml") ||
                names.includes("requirements.txt") ||
                names.includes("main.py")
              ? "python"
              : names.includes("main.lua") || names.includes(".luarc.json")
                ? "lua"
                : (await exists(path.join(root, "src", "Main.java"))) ||
                    names.some((name) => name.endsWith(".java"))
                  ? "java"
                  : (template?.buildSystem ?? "none");
  if (buildSystem === "none") {
    const sources = await discoverSources(
      root,
      /\.(c|cc|cpp|cxx|py|java|lua|go|sh|bash|csproj)$/i,
    );
    if (sources.some((file) => file.endsWith(".csproj")))
      buildSystem = "dotnet";
    else if (sources.some((file) => /\.(c|cc|cpp|cxx)$/i.test(file)))
      buildSystem = "native";
    else if (sources.some((file) => file.endsWith(".py")))
      buildSystem = "python";
    else if (sources.some((file) => file.endsWith(".java")))
      buildSystem = "java";
    else if (sources.some((file) => file.endsWith(".lua"))) buildSystem = "lua";
    else if (sources.some((file) => file.endsWith(".go"))) buildSystem = "go";
    else if (sources.some((file) => /\.(sh|bash)$/.test(file)))
      buildSystem = "shell";
  }
  const workspace: Workspace = {
    root,
    name: path.basename(root),
    buildSystem,
    template: template?.id,
    targets: [],
    buildDir: path.join(root, ".sreda", "build"),
  };
  if (buildSystem === "cmake")
    workspace.targets = await cmakeTargets(workspace.buildDir);
  if (buildSystem === "make") workspace.targets = await makeWorkspaceTargets(root);
  return workspace;
}
/** CMake reports the originating command, including for included and nested CMake files. */
function cmakeLinkLibraries(value: any): Target["linkLibraries"] {
  const fragments = value.link?.commandFragments, graph = value.backtraceGraph;
  if (!Array.isArray(fragments) || !graph) return;
  const result: NonNullable<Target["linkLibraries"]> = [];
  for (const fragment of fragments) {
    const node = graph.nodes?.[fragment.backtrace];
    if (fragment.role !== "libraries" || !node || !Number.isInteger(node.line) ||
        graph.commands?.[node.command]?.toLowerCase() !== "target_link_libraries") continue;
    const match = /^-l([\w.+-]+)$/.exec(fragment.fragment);
    const file = graph.files?.[node.file];
    if (match && typeof file === "string")
      result.push({ name: match[1], file, line: node.line });
  }
  return result.length ? result : undefined;
}

export async function cmakeTargets(buildDir: string, selectConfiguration?: (name:string)=>void): Promise<Target[]> {
  const reply = path.join(buildDir, ".cmake", "api", "v1", "reply");
  if (!(await exists(reply))) return [];
  const indexes = (await fs.readdir(reply))
    .filter((name) => /^index-.*\.json$/.test(name))
    .sort()
    .reverse();
  if (!indexes[0]) return [];
  const index = JSON.parse(
    await fs.readFile(path.join(reply, indexes[0]), "utf8"),
  );
  const modelRef = index.reply?.["codemodel-v2"];
  if (!modelRef?.jsonFile) return [];
  const model = JSON.parse(
    await fs.readFile(path.join(reply, modelRef.jsonFile), "utf8"),
  );
  const config =
    model.configurations.find((c: any) => c.name === "Debug") ??
    model.configurations[0];
  if (config) selectConfiguration?.(config.name);
  const targets: Target[] = [];
  for (const ref of config?.targets ?? []) {
    const value = JSON.parse(
      await fs.readFile(path.join(reply, ref.jsonFile), "utf8"),
    );
    targets.push({
      name: value.name,
      kind: value.type,
      linkLibraries: cmakeLinkLibraries(value),
      executable:
        value.type === "EXECUTABLE" && value.artifacts?.[0]
          ? path.resolve(buildDir, value.artifacts[0].path)
          : undefined,
    });
  }
  return targets.sort(
    (a, b) =>
      Number(b.kind === "EXECUTABLE") - Number(a.kind === "EXECUTABLE") ||
      a.name.localeCompare(b.name),
  );
}
export async function makeTargets(root: string): Promise<Target[]> {
  const name = (await exists(path.join(root, "GNUmakefile")))
    ? "GNUmakefile"
    : (await exists(path.join(root, "makefile")))
      ? "makefile"
      : "Makefile";
  const source = await fs.readFile(path.join(root, name), "utf8");
  const variables: Record<string, string> = {};
  for (const match of source.matchAll(/^([\w]+)\s*[:?+]?=\s*([^\r\n#]+)/gm))
    variables[match[1]] = match[2].trim();
  const expand = (value: string) =>
    value.replace(
      /\$\((\w+)\)|\$\{(\w+)\}/g,
      (_, a, b) => variables[a ?? b] ?? "",
    );
  const names = new Set<string>();
  for (const match of source.matchAll(/^([^\s#:=][^:=\r\n]*):(?!=)/gm)) {
    for (const target of expand(match[1]).trim().split(/\s+/)) {
      if (
        !target ||
        /[%$]/.test(target) ||
        target.startsWith(".") ||
        /\.(?:o|obj|a|lib|d)$/.test(target) ||
        /^(clean|install|uninstall|distclean)$/.test(target)
      )
        continue;
      names.add(target);
    }
  }
  return [...names].map((name) => ({ name, kind: "MAKE_TARGET" }));
}
export async function makeWorkspaceTargets(root: string): Promise<Target[]> {
  return [{ name:"", kind:"MAKE_DEFAULT" }, ...await makeTargets(root)];
}
export async function fileTree(
  root: string,
  directory = root,
): Promise<FileEntry[]> {
  directory = await within(root, directory);
  const skip = new Set([
    ".git",
    ".sreda",
    "node_modules",
    ".venv",
    "__pycache__",
  ]);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => !skip.has(entry.name) && !entry.isSymbolicLink())
    .map((entry) => ({
      name: entry.name,
      path: path.join(directory, entry.name),
      directory: entry.isDirectory(),
    }))
    .sort(
      (a, b) =>
        Number(b.directory) - Number(a.directory) ||
        a.name.localeCompare(b.name),
    );
}
export async function readText(
  root: string,
  file: string,
): Promise<FileContent> {
  file = await within(root, file);
  const stat = await fs.stat(file);
  if (stat.size > 4_000_000)
    throw new Error("File exceeds the 4 MB editor limit");
  const buffer = await fs.readFile(file);
  if (buffer.includes(0)) throw new Error("This file is binary");
  return { path: file, content: buffer.toString("utf8"), stamp: stat.mtimeMs };
}
export async function writeText(
  root: string,
  file: string,
  content: string,
  stamp: number,
): Promise<FileContent> {
  file = await within(root, file);
  const current = await fs.stat(file);
  if (current.mtimeMs !== stamp)
    throw new Error(
      "File changed on disk. Reopen it before saving to avoid overwriting external changes.",
    );
  await fs.writeFile(file, content, "utf8");
  return readText(root, file);
}
export async function createTemplate(
  parent: string,
  name: string,
  language: "c" | "cpp",
  buildSystem: "cmake" | "make",
): Promise<string> {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(name))
    throw new Error(
      "Use a project name beginning with a Latin letter, followed by letters, digits, - or _",
    );
  const root = path.join(parent, name);
  await fs.mkdir(root); // Never overwrite an existing project.
  const extension = language === "c" ? "c" : "cpp";
  const source =
    language === "c"
      ? '#include <stdio.h>\n\nint main(void) {\n    const int answer = 42;\n    printf("Hello from Sreda! %d\\n", answer);\n    return 0;\n}\n'
      : "#include <iostream>\n\nint main() {\n    const int answer = 42;\n    std::cout << \"Hello from Sreda! \" << answer << '\\n';\n    return 0;\n}\n";
  await fs.mkdir(path.join(root, "src"));
  await fs.writeFile(path.join(root, "src", `main.${extension}`), source);
  await fs.writeFile(path.join(root, ".gitignore"), ".sreda/\nbuild/\n*.exe\n");
  await fs.writeFile(
    path.join(root, ".clang-format"),
    "BasedOnStyle: LLVM\nIndentWidth: 4\nColumnLimit: 100\n",
  );
  if (buildSystem === "cmake") {
    await fs.writeFile(
      path.join(root, "CMakeLists.txt"),
      `cmake_minimum_required(VERSION 3.20)\nproject(${name} LANGUAGES ${language === "c" ? "C" : "CXX"})\nset(CMAKE_${language === "c" ? "C" : "CXX"}_STANDARD ${language === "c" ? "17" : "20"})\nset(CMAKE_EXPORT_COMPILE_COMMANDS ON)\nadd_executable(${name} src/main.${extension})\nif(MSVC)\n    target_compile_options(${name} PRIVATE /W4)\nelse()\n    target_compile_options(${name} PRIVATE -Wall -Wextra)\nendif()\n`,
    );
  } else {
    const compiler = language === "c" ? "CC" : "CXX";
    await fs.writeFile(
      path.join(root, "Makefile"),
      `TARGET = ${name}\nifeq ($(OS),Windows_NT)\nEXE = .exe\nendif\n\n.PHONY: all clean\nall: $(TARGET)$(EXE)\n\n$(TARGET)$(EXE): src/main.${extension}\n\t$(${compiler}) -g -O0 -Wall -Wextra -std=${language === "c" ? "c17" : "c++20"} $< -o $@\n\nclean:\n\trm -f $(TARGET)$(EXE)\n`,
    );
  }
  return root;
}
