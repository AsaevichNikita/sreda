import fs from "node:fs/promises";
import path from "node:path";
import { within } from "./workspace";
import type { Diagnostic } from "../shared/types";
import { makeCode, makeRepair, type MakeCode } from "../shared/make-diagnostics";

const engine = /^(?:(?:.*[\\/])?(?:gmake|make|mingw32-make)(?:\.exe)?)(?:\[(\d+)\])?:\s+(.*)$/i;
const located = /^(.+?):(\d+):\s+(.+)$/;

function relatedLines(code: MakeCode, message: string, lines: string[]) {
  const needs = /No rule to make target ['\x60]([^']+)', needed by ['\x60]([^']+)'/.exec(message);
  const cycle = /^Circular (\S+) <- (\S+) dependency dropped/.exec(message);
  const candidates: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (code === "multiple-default-goals" && /^[ ]*\.DEFAULT_GOAL[ \t]*:?=/.test(lines[i])) candidates.push(i);
    if (!needs && !cycle) continue;
    const rule = /^([A-Za-z0-9_./-]+)[ \t]*:{1,2}(?!=)([^#;]*)/.exec(lines[i]);
    if (!rule) continue;
    const words = rule[2].trim().split(/[ \t]+/);
    if ((needs && rule[1] === needs[2] && words.includes(needs[1])) ||
        (cycle && rule[1] === cycle[1] && words.includes(cycle[2]))) candidates.push(i);
  }
  return candidates;
}

/** Keep other tools' output available to the compiler/linker parsers. */
export async function collectMakeDiagnostics(stderr: string, stdout: string, root: string, started: number) {
  const remaining: string[] = [], issues: Diagnostic[] = [];
  const cache = new Map<string, { path: string; lines: string[]; stamp: number } | null>();
  const recursive = /(?:gmake|mingw32-make|make)\[\d+\]:/.test(stderr+"\n"+stdout);
  let primary: string | undefined;
  async function read(name?: string) {
    if (!name) {
      if (primary === undefined) {
        const names = await fs.readdir(root);
        primary = ["GNUmakefile","makefile","Makefile"].find(n=>names.includes(n)) ?? "";
      }
      name = primary;
    }
    if (!name || (recursive && !path.isAbsolute(name))) return;
    if (cache.has(name)) return cache.get(name);
    try {
      const file = await within(root,name), stat = await fs.stat(file);
      if (stat.isFile() && stat.size <= 4_000_000 && stat.mtimeMs <= started) {
        const lines = (await fs.readFile(file,"utf8")).split(/\r?\n/);
        if ((await fs.stat(file)).mtimeMs === stat.mtimeMs) {
          const value = {path:file,lines,stamp:stat.mtimeMs};
          cache.set(name,value);
          return value;
        }
      }
    } catch { /* The build log remains useful for removed or external inputs. */ }
    cache.set(name,null);
  }
  async function findLocation(code: MakeCode, msg: string) {
    const first = await read();
    if (!first) return;
    if (code === "no-targets") return {source:first, index:0};
    const queue = [first], seen = new Set([first.path]);
    let found: {source: typeof first; index: number} | undefined;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const source = queue[cursor], indices = relatedLines(code,msg,source.lines);
      if (indices.length > 1) return;
      if (indices.length === 1) {
        if (found) return;
        found = {source, index:indices[0]};
      }
      for (const line of source.lines) {
        const parts = /^[ ]*(?:-?include|sinclude)[ \t]+([\w./ \t-]+)(?:#.*)?$/.exec(line);
        if (!parts) continue;
        for (const name of parts[1].trim().split(/[ \t]+/)) {
          const included = await read(name);
          if (!included || seen.has(included.path)) continue;
          if (seen.size === 96) return;
          seen.add(included.path);
          queue.push(included);
        }
      }
    }
    return found;
  }
  const raw = stderr.split(/\r?\n/);
  for (let i = 0; i < raw.length; i++) {
    const text = raw[i], file = located.exec(text), driver = !file && engine.exec(text);
    const body = file?.[3] ?? (driver ? driver[2] : undefined);
    if (!body) { remaining.push(text); continue; }
    const msg = body.replace(/^(?:\*\*\* |warning: )/, "").replace(/\s+Stop\.\s*$/, "");
    let code: MakeCode | undefined;
    const include = file && /^(.+): No such file or directory$/.exec(msg);
    if (include && engine.test(raw[i+1] ?? "") && raw[i+1].includes("No rule to make target '"+include[1]+"'."))
      code = "include-missing";
    else if (body.startsWith("*** ") || body.startsWith("warning: ") || (driver && msg.startsWith("Circular ")))
      code = makeCode(msg);
    if (!code || (code === "include-missing" && !include)) { remaining.push(text); continue; }
    if (code === "include-missing") i++;
    const warning = code === "cyclic-prerequisites" || code === "override-command";
    // Keep the earlier recipe location as a note on the effective recipe.
    const previous = issues.at(-1);
    if (previous?.code === "override-command" && /^ignoring old /.test(msg) &&
        msg.split(" for target ")[1] === previous.message.split(" for target ")[1]) {
      previous.relatedNotes = [text];
      continue;
    }
    const issue: Diagnostic = { source:"Make", code, message:msg, path:"", line:1, column:1, severity:warning?"warning":"error" };
    const location = file ? {source:await read(file[1]), index:Number(file[2])-1} : await findLocation(code,msg);
    if (location?.source) {
      const {source,index} = location;
      if (index >= 0 && index < source.lines.length) {
        const row = source.lines[index], fix = makeRepair(code,source.lines,index,msg);
        const first = row.search(/\S/);
        Object.assign(issue, {path:source.path,line:index+1,column:(fix?.start ?? Math.max(0,first))+1,
          endColumn:(fix?.end ?? row.length)+1,buildSourceStamp:source.stamp,reportedSourceLine:row,makeEdit:fix});
      }
    }
    issues.push(issue);
  }
  return { issues, remaining:remaining.join("\n") };
}
