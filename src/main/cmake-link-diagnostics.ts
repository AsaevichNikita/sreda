import fs from "node:fs/promises";
import { within } from "./workspace";
import type { Diagnostic, Target, Workspace } from "../shared/types";

export function nearName(a: string, b: string) {
  if (a === b || a.length < 3 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function libraryLocation(lines: string[], row: number, target: string, name: string) {
  const matches: { line: number; column: number }[] = [];
  const open = /^\s*target_link_libraries\s*\(/i.exec(lines[row - 1] ?? "");
  if (!open) return;
  let first = true;
  for (let index = row - 1; index < Math.min(lines.length, row + 100); index++) {
    const offset = index === row - 1 ? open[0].length : 0;
    // Only literal arguments and ordinary end-of-line comments permit an exact text edit.
    const source = lines[index].slice(offset);
    if (/#\[=*\[/.test(source)) return;
    const text = source.split("#", 1)[0], close = text.indexOf(")");
    if (close >= 0 && text.slice(close + 1).trim()) return;
    const args = close < 0 ? text : text.slice(0, close);
    for (const token of args.matchAll(/\S+/g)) {
      if (!/^(?:[\w.:+-]+|"[\w.:+-]+")$/.test(token[0])) return;
      const bare = token[0].replace(/^"|"$/g, "");
      if (first) {
        if (bare !== target) return;
        first = false;
      } else if (bare === name)
        matches.push({ line: index + 1, column: offset + token.index! + (token[0][0] === '"' ? 2 : 1) });
    }
    if (close >= 0) return matches.length === 1 ? matches[0] : undefined;
  }
}

export async function locateLinkLibraries(issues: Diagnostic[], ws: Workspace, selected: string | undefined, started: number) {
  const target = selected ? ws.targets.find(t => t.name === selected) : undefined;
  const targets = target ? [target] : ws.targets;
  for (const issue of issues) {
    if (issue.source !== "Linker" || issue.code !== "missing-library") continue;
    const name = /(?:library\s+-l|(?:cannot find|library not found for)\s+-l)([\w.+-]+)(?=\s|:|$)/i.exec(issue.message)?.[1];
    if (!name) continue;
    const origins = targets.flatMap(t => (t.linkLibraries ?? []).filter(item => item.name === name)
      .map(item => ({...item, target: t.name})));
    if (origins.length !== 1) continue;
    const origin = origins[0];
    try {
      const file = await within(ws.root, origin.file);
      const stamp = (await fs.stat(file)).mtimeMs;
      if (stamp >= started) continue;
      const lines = (await fs.readFile(file, "utf8")).split(/\r?\n/);
      const location = libraryLocation(lines, origin.line, origin.target, name);
      if (!location || (await fs.stat(file)).mtimeMs !== stamp) continue;
      Object.assign(issue, location, { path: file, endColumn: location.column + name.length,
        reportedSourceLine: lines[location.line - 1], buildSourceStamp: stamp });
      const similar = ws.targets.filter(t => ["STATIC_LIBRARY", "SHARED_LIBRARY"].includes(t.kind) &&
        t.name !== origin.target && nearName(name, t.name));
      if (similar.length === 1) issue.linkReplacement = { from: name, to: similar[0].name };
    } catch { /* The build can refer to generated or external manifests. Keep the linker message. */ }
  }
}
