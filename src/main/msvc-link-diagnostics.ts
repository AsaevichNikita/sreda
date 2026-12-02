import fs from "node:fs/promises";
import path from "node:path";
import type { Diagnostic, Workspace } from "../shared/types";
import { splitCommandLine } from "./compilation";
import { nearName } from "./cmake-link-diagnostics";
import { within } from "./workspace";

const directives = ["EXPORTS","LIBRARY","NAME","SECTIONS","HEAPSIZE","STACKSIZE","VERSION"];

interface CommandEntry {directory?:string; file?:string; output?:string; arguments?:string[]; command?:string}

function objectOutputs(entries:CommandEntry[], home:string) {
  const objects:{file:string; output:string}[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.file !== "string" || !/\.(?:c|cc|cpp|cxx)$/i.test(entry.file)) continue;
    const directory = path.resolve(home,entry.directory || ".");
    const args = Array.isArray(entry.arguments) ? entry.arguments : splitCommandLine(entry.command ?? "");
    const fo = args.findIndex(arg=>/^[-/]Fo/.test(arg)), dash = args.indexOf("-o");
    const name = entry.output || (fo >= 0 ? args[fo].slice(3) || args[fo+1] : dash >= 0 ? args[dash+1] : undefined);
    if (name && /\.(?:obj|o)$/i.test(name)) objects.push({file:path.resolve(directory,entry.file),output:path.resolve(directory,name)});
  }
  return objects;
}

export async function locateMismatchSettings(issues:Diagnostic[], workspace:Workspace, started:number,
  ninjaDatabase:()=>Promise<string>) {
  const pairs = issues.filter(issue=>issue.code === "LNK2038").flatMap(issue=>{
    // Microsoft localizes the prose as well as the quotes. A library member is not a loose .obj input.
    const match = /^(?:\d+>)?([^()\r\n]+\.obj)\s*:\s*error\s+LNK2038:[^"'\r\n]+["']([^"']+)["']\s*:\s*(?:value|значение)\s+["']([^"']+)["']\s+(?:doesn't match value|не соответствует значению)\s+["']([^"']+)["']\s+(?:in|в)\s+([^()\r\n]+\.obj)(?:\s+\[[^\]]+\])?$/i.exec(issue.message);
    return match ? [{issue,objects:[match[1],match[5]],values:[match[3],match[4]],key:match[2]}] : [];
  });
  if (!pairs.length) return;
  try {
    const cwd = workspace.buildSystem === "cmake" ? workspace.buildDir : workspace.root;
    let entries:CommandEntry[] = [];
    for (const dir of new Set([cwd,workspace.root])) {
      try {
        const read = JSON.parse(await fs.readFile(path.join(dir,"compile_commands.json"),"utf8"));
        if (Array.isArray(read) && read.length) {entries = read; break;}
      } catch { /* An imported Ninja project can supply its database on demand. */ }
    }
    if (!entries.length && workspace.buildSystem === "ninja") entries = JSON.parse(await ninjaDatabase());
    if (!Array.isArray(entries)) return;
    const outputs = objectOutputs(entries,cwd);
    for (const {issue,objects,values,key} of pairs) {
      for (const [index,object] of objects.entries()) {
        const expected = path.resolve(cwd,object.trim());
        const files = new Set(outputs.filter(entry=>path.relative(expected,entry.output)==="").map(entry=>entry.file));
        if (files.size !== 1) continue;
        const file = await within(workspace.root,[...files][0]);
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size > 2_000_000 || stat.mtimeMs >= started) continue;
        const lines = (await fs.readFile(file,"utf8")).split(/\r?\n/);
        const matches = lines.flatMap((line,i)=>{
          const pragma = /^\s*#\s*pragma\s+detect_mismatch\s*\(\s*"([^"\\]*)"\s*,\s*"([^"\\]*)"\s*\)/.exec(line);
          return pragma && pragma[1] === key && pragma[2] === values[index] ? [{line:i+1,column:line.indexOf('"'+key+'"')+1}] : [];
        });
        if (matches.length !== 1 || (await fs.stat(file)).mtimeMs !== stat.mtimeMs) continue;
        const relativePath=path.relative(workspace.root,file).split(path.sep).join("/");
        const message = relativePath+" — "+key+' = "'+values[index]+'"';
        (issue.relatedLocations ??= []).push({path:file,relativePath,...matches[0],message});
        (issue.relatedNotes ??= []).push(message);
        if (!issue.path) Object.assign(issue,{path:file,...matches[0]});
      }
    }
  } catch { /* A missing or stale compile database must not obscure LINK's original message. */ }
}

export async function locateDefinitionFileEdits(issues:Diagnostic[], root:string, started:number) {
  for (const issue of issues) {
    if (issue.source !== "Linker" || issue.code !== "LNK4017" || path.extname(issue.path).toLowerCase() !== ".def") continue;
    try {
      const file = await within(root,issue.path), stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > 1_000_000 || stat.mtimeMs >= started) continue;
      const row = (await fs.readFile(file,"utf8")).split(/\r?\n/)[issue.line-1];
      const match = row && /^([ \t]*)([A-Za-z_]+)(?=[ \t;]|$)/.exec(row);
      if (!match || !issue.message.toUpperCase().includes(match[2].toUpperCase())) continue;
      const choices = directives.filter(name => nearName(match[2].toUpperCase(),name));
      if (choices.length !== 1 || (await fs.stat(file)).mtimeMs !== stat.mtimeMs) continue;
      const start = match[1].length, end = start+match[2].length, replacement = choices[0];
      Object.assign(issue,{column:start+1,endColumn:end+1,reportedSourceLine:row,buildSourceStamp:stat.mtimeMs,
        defEdit:{start,end,replacement,ru:"Заменить «"+match[2]+"» на «"+replacement+"»",en:"Replace '"+match[2]+"' with '"+replacement+"'"}});
    } catch { /* The source may have moved since LINK read it. */ }
  }
}
