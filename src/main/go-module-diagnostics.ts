import fs from "node:fs/promises";
import path from "node:path";
import type { Diagnostic } from "../shared/types";
import { goModuleRules } from "../shared/go-module-help";
import { within } from "./workspace";

type ModuleFile = { file: string; lines: string[]; stamp?: number };

export async function goModuleDiagnostics(
  output: string,
  root: string,
  started: number,
) {
  const items: Diagnostic[] = [];
  const files = new Map<string, ModuleFile | undefined>();
  async function read(name: string) {
    if (files.has(name)) return files.get(name);
    let snapshot: ModuleFile | undefined;
    try {
      const file = await within(root, name);
      const stat = await fs.stat(file);
      if (
        /^go\.(?:mod|work)$/.test(path.basename(file)) &&
        stat.isFile() &&
        stat.size <= 2_000_000
      ) {
        const lines = (await fs.readFile(file, "utf8")).split(/\r?\n/);
        if ((await fs.stat(file)).mtimeMs === stat.mtimeMs)
          snapshot = {
            file,
            lines,
            stamp: stat.mtimeMs <= started ? stat.mtimeMs : undefined,
          };
      }
    } catch {
      // An upstream module or workspace may be outside the opened project.
    }
    files.set(name, snapshot);
    return snapshot;
  }
  const outputLines = output.split(/\r?\n/);
  for (const [i, raw] of outputLines.entries()) {
    let text = raw.trim().replace(/^go: /, "");
    if (!text) continue;
    // Go may prefix a nested module error with the path of the module that imported it.
    text = text.replace(
      /^.*(?:parsing|loading) (?:.+[\\/])?go\.(?:mod|work):\s*/,
      "",
    );
    const located = /^(.*?go\.(?:mod|work)):(\d+)(?::(\d+))?:\s*(.+)$/.exec(
      text,
    );
    const message = located?.[4] ?? text;
    const rule = goModuleRules.find((r) => r.match.test(message));
    if (
      !located &&
      (!rule ||
        (!/^go: /.test(raw) &&
          !(rule.id === "work-unlisted" && /^pattern /.test(raw))))
    )
      continue;
    const name =
      located?.[1] ??
      (rule?.id.startsWith("work-") || /\bgo\.work\b/.test(message)
        ? "go.work"
        : "go.mod");
    const file = await read(name);
    let row = located ? Number(located[2]) : 1;
    // The primary location of an open block is EOF. Go also reports its opening line.
    const opening =
      rule?.id === "open-block"
        ? / started at .+:(\d+):(\d+)\)/.exec(message)
        : null;
    if (opening) row = Number(opening[1]);
    if (!located && file) {
      const module =
        /^(?:conflicting replacements for |(?:go: )?)([^\s@:]+)(?:@\S+ \(replaced by |:$)/.exec(
          message,
        )?.[1];
      const missing = /^cannot load module (.+) listed in go\.work/.exec(
        message,
      )?.[1];
      const replaced = /^workspace module (\S+) is replaced/.exec(message)?.[1];
      const matches = file.lines.flatMap((line, i) => {
        const tokens = line.trim().split(/\s+/);
        if (
          module &&
          ((tokens[0] === "replace" && tokens[1] === module) ||
            (tokens[0] === module && tokens.includes("=>")))
        )
          return [i + 1];
        if (
          replaced &&
          ((tokens[0] === "replace" && tokens[1] === replaced) ||
            (tokens[0] === replaced && tokens.includes("=>")))
        )
          return [i + 1];
        if (missing) {
          const entry =
            /^\s*(?:use\s+)?(?:"([^"]+)"|(\S+))\s*(?:\/\/.*)?$/.exec(line);
          if (
            entry &&
            path.normalize(entry[1] ?? entry[2]) === path.normalize(missing)
          )
            return [i + 1];
        }
        if (
          (rule?.id === "toolchain-minimum" || rule?.id === "work-version") &&
          tokens[0] === "go"
        )
          return [i + 1];
        return [];
      });
      if (matches.length === 1) row = matches[0];
    }
    const line = file?.lines[row - 1];
    const runeColumn = Math.max(1, Number(opening?.[2] ?? located?.[3] ?? 1));
    const column =
      line === undefined
        ? 1
        : Array.from(line)
            .slice(0, runeColumn - 1)
            .join("").length + 1;
    items.push({
      source: "Go modules",
      code: rule?.id,
      severity: "error",
      path: file?.file ?? "",
      line: line === undefined ? 1 : row,
      column,
      message,
      reportedSourceLine: line,
      buildSourceStamp: file?.stamp,
      relatedNotes:
        rule?.id === "replace-conflict"
          ? outputLines
              .slice(i + 1, i + 3)
              .filter((s) => /^\s+\S/.test(s))
              .map((s) => s.trim())
          : !file
            ? [raw.trim()]
            : undefined,
    });
  }
  return items;
}
