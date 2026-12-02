import fs from "node:fs/promises";
import path from "node:path";
import type { Diagnostic, Target } from "../shared/types";
import { ninjaCode, ninjaRepair, type NinjaCode } from "../shared/ninja-diagnostics";
import { within } from "./workspace";

export function ninjaTargets(output: string, previous: Target[]): Target[] {
  const names = new Set<string>([""]);
  for (const line of output.split(/\r?\n/)) {
    const match = /^(.+): [\w.-]+$/.exec(line);
    if (match && !match[1].startsWith("-")) names.add(match[1]);
  }
  const overrides = new Map(previous.filter(t => t.manualExecutable).map(t => [t.name,t]));
  return [...names].map(name => overrides.get(name) ?? {name, kind: name ? "NINJA_TARGET" : "NINJA_DEFAULT"});
}

interface Manifest {
  path: string;
  lines: string[];
  stamp: number;
}
async function readManifest(root: string, directory: string, file: string, started: number): Promise<Manifest | undefined> {
  try {
    const absolute = await within(root,path.resolve(directory,file));
    const stat = await fs.stat(absolute);
    if (!stat.isFile() || stat.size > 4_000_000 || stat.mtimeMs > started) return;
    const lines = (await fs.readFile(absolute,"utf8")).split(/\r?\n/);
    if ((await fs.stat(absolute)).mtimeMs === stat.mtimeMs) return {path:absolute,lines,stamp:stat.mtimeMs};
  } catch { /* Keep the diagnostic when a file moved during the build. */ }
}

/** The manifest lexer can report the next token after it finishes reading a block. */
function sourceIndex(code: NinjaCode, rows: string[], index: number, message: string) {
  if (code === "pool-unknown") {
    const pool = /^unknown pool name '([^']+)'/.exec(message)?.[1];
    const candidates = rows.flatMap((row,i) => pool && /^ +pool\s*=\s*(\S+)\s*$/.exec(row)?.[1] === pool ? [i] : []);
    if (candidates.length === 1) return candidates[0];
  }
  if (code === "pool-no-depth" || code === "rule-command-required" || code === "rspfile") {
    if (code === "rule-command-required" && /^\t+command\s*=/.test(rows[index] ?? "")) return index;
    for (let i = index-1; i >= 0; i--) {
      if (/^(?:rule|pool)\s/.test(rows[i])) return i;
      if (!/^(?:\s|#|$)/.test(rows[i])) break;
    }
  }
  if (["output-duplicate","empty-path","dyndep-not-input","dd-version-unsupported"].includes(code) && index > 0)
    return index-1;
  return Math.min(index,rows.length-1);
}

function matchUnlocated(code: NinjaCode, message: string, row: string) {
  if (code === "minimum-version") return /^ninja_required_version\s*=/.test(row);
  if (code === "deps-unknown") {
    const value = /^unknown deps type '([^']+)'/.exec(message)?.[1];
    return !!value && /^ +deps\s*=\s*(\S+)\s*$/.exec(row)?.[1] === value;
  }
  if (code === "input-missing") {
    const edge = /^'([^']+)', needed by '([^']+)'/.exec(message);
    const build = /^build\s+([^:$]+):\s*[\w.-]+\s+([^$]+)$/.exec(row);
    return !!edge && !!build && build[1].split(/\s+/).includes(edge[2]) && build[2].split(/\s+/).includes(edge[1]);
  }
  return false;
}
async function graphLocation(root: string, directory: string, started: number, code: NinjaCode, message: string) {
  if (!["minimum-version","deps-unknown","input-missing"].includes(code)) return;
  const names = new Set(["build.ninja"]), visited = new Set<string>();
  let found: { manifest: Manifest; index: number } | undefined;
  for (const name of names) {
    const manifest = await readManifest(root,directory,name,started);
    if (!manifest || visited.has(manifest.path)) continue;
    visited.add(manifest.path);
    for (const [index,row] of manifest.lines.entries()) {
      if (matchUnlocated(code,message,row)) {
        if (found) return;
        found = {manifest,index};
      }
      const include = /^(?:subninja|include) +([\w./\\-]+)\s*$/.exec(row);
      if (include) names.add(include[1]);
      if (names.size > 128) return;
    }
  }
  return found;
}

export async function collectNinjaDiagnostics(stderr: string, root: string, directory: string, started: number) {
  const issues: Diagnostic[] = [];
  const lines = stderr.split(/\r?\n/);
  for (const [i,line] of lines.entries()) {
    const entry = /^ninja: (?:error|fatal): (.+)/.exec(line);
    if (!entry) continue;
    const located = /^(.+?):(\d+): (.+)$/.exec(entry[1]);
    const message = located?.[3] ?? entry[1];
    const code = ninjaCode(message);
    if (!code) continue;
    const issue: Diagnostic = {source:"Ninja",code,severity:"error",message,path:"",line:1,column:1};
    const file = located ? await readManifest(root,directory,located[1],started) : undefined;
    const location = file && located && Number(located[2]) >= 1 && Number(located[2]) <= file.lines.length+1
      ? {manifest:file,index:sourceIndex(code,file.lines,Number(located[2])-1,message)}
      : !located ? await graphLocation(root,directory,started,code,message) : undefined;
    if (location) {
      const {manifest,index} = location, row = manifest.lines[index];
      const caret = /^(\s*)\^ near here/.exec(lines[i+2] ?? "");
      const column = caret && lines[i+1] === row
        ? Buffer.from(row).subarray(0,caret[1].length).toString("utf8").length : Math.max(0,row.search(/\S/));
      // CMake regenerates its manifests. Only offer an in-place edit for a standalone Ninja project.
      const fix = directory === root ? ninjaRepair(code,row,column,manifest.lines[index-1] ?? "",index === manifest.lines.length-1) : undefined;
      Object.assign(issue,{path:manifest.path,line:index+1,column:(fix?.start ?? column)+1,
        endColumn:(fix?.end ?? Math.min(row.length,column+1))+1,reportedSourceLine:row,buildSourceStamp:manifest.stamp,ninjaEdit:fix});
    }
    issues.push(issue);
  }
  return issues;
}
