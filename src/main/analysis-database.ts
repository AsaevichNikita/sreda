import fs from "node:fs/promises";
import path from "node:path";
import { splitCommandLine } from "./compilation";
import type { Workspace } from "../shared/types";

/** Give editor analysis useful defaults without rewriting the actual build configuration. */
export async function prepareAnalysisDatabase(
  workspace: Workspace,
  onChanged?: () => Promise<void>,
): Promise<string> {
  const directory = path.join(workspace.root, ".sreda", "analysis");
  const candidates = [
    path.join(workspace.buildDir, "compile_commands.json"),
    path.join(workspace.root, "compile_commands.json"),
    path.join(workspace.root, "build", "compile_commands.json"),
  ];
  let database: any[] = [];
  let databaseDirectory: string | undefined;
  for (const candidate of candidates) {
    try {
      database = JSON.parse(await fs.readFile(candidate, "utf8"));
      databaseDirectory = path.dirname(candidate);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  if (!databaseDirectory && workspace.buildSystem === "native" &&
      (await fs.stat(path.join(workspace.root, "compile_flags.txt")).catch(() => null))?.isFile())
    return workspace.root;
  const entries = database.map((entry) => {
    const command = entry.arguments?.join(" ") ?? entry.command ?? "";
    const args: string[] = entry.arguments ?? splitCommandLine(command);
    const limitsWarnings = args.some(arg=>arg === "-w" || arg.startsWith("-Wno-") || /^\/W[0-4]$/i.test(arg));
    const defaults = /(?:^|[\\/\s])(?:clang-cl|cl)(?:\.exe)?["']?\s/i.test(command)
      ? ["/W4"]
      : ["-Wall", "-Wextra"];
    const flags = limitsWarnings ? [] : defaults.filter(flag=>!args.includes(flag));
    const directory = path.resolve(databaseDirectory ?? workspace.root, entry.directory || ".");
    return entry.arguments
      ? { ...entry, directory, arguments: [...entry.arguments, ...flags] }
      : { ...entry, directory, command: [entry.command,...flags].join(" ") };
  });
  const contents = JSON.stringify(entries);
  await fs.mkdir(directory, { recursive: true });
  const target = path.join(directory, "compile_commands.json");
  if ((await fs.readFile(target, "utf8").catch(() => "")) !== contents) {
    await fs.writeFile(target, contents);
    await onChanged?.();
  }
  return directory;
}
