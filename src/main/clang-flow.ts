import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {parse} from "yaml";
import examples from "../shared/clang-flow-examples.json";
import type {Diagnostic, DiagnosticLocation, Workspace} from "../shared/types";
import {prepareAnalysisDatabase} from "./analysis-database";
import {diagnosticReference} from "./diagnostic-catalog";
import {execute,killTree} from "./process";
import {within} from "./workspace";
import type {ToolRegistry} from "./tools";

type Point = {FilePath?:string;FileOffset?:number;Message?:string};
type Replacement = {FilePath:string;Offset:number;Length:number;ReplacementText:string};
type Message = Point & {Replacements?:Replacement[];Ranges?:{FilePath:string;FileOffset:number;Length:number}[]};
type Finding = {DiagnosticName:string;DiagnosticMessage:Message;Notes?:Point[];Level?:string;BuildDirectory?:string};
const nativeFile = /\.(?:c|cc|cpp|cxx|c\+\+|h|hh|hpp|hxx|inl|ipp)$/i;

async function readSource(file:string) {
  const stat=await fs.stat(file);
  if (!stat.isFile() || stat.size>4_000_000) throw new Error("File exceeds the editor limit");
  const data=await fs.readFile(file);
  const lines=data.toString("utf8").split(/\r?\n/), starts=[0];
  for (let i=data.indexOf(10);i>=0;i=data.indexOf(10,i+1)) starts.push(i+1);
  function position(offset:number) {
    if (!Number.isInteger(offset) || offset<0 || offset>data.length || (data[offset]&0xc0)===0x80) return;
    let low=0,high=starts.length;
    while (low+1<high) {
      const mid=(low+high)>>>1;
      if (starts[mid]<=offset) low=mid; else high=mid;
    }
    return {line:low,character:Math.min(lines[low].length,data.toString("utf8",starts[low],offset).length)};
  }
  return {file,stamp:stat.mtimeMs,lines,position};
}
type Source = Awaited<ReturnType<typeof readSource>>;

function suggestedFix(issue:Diagnostic, source:Source): Diagnostic["flowFix"] {
  const row=issue.line-1, text=source.lines[row], column=issue.column-1;
  const replace=(line:number,from:number,to:number,newText:string,ru:string,en:string)=>({ru,en,
    edits:[{range:{start:{line,character:from},end:{line,character:to}},newText}]});
  if (issue.code==="bugprone-use-after-move") {
    const name=/^'([A-Za-z_]\w*)' used after it was moved/.exec(issue.message)?.[1];
    const note=issue.relatedLocations?.find(n=>n.path===source.file && n.line===row && n.message==="move occurred here");
    if (!name || !note || text.slice(column,column+name.length)!==name || !/^\s*return\s+$/.test(text.slice(0,column))) return;
    const owner=/^\s*(?:const\s+)?auto\s+([A-Za-z_]\w*)\s*=\s*std::move\(\s*([A-Za-z_]\w*)\s*\)\s*;\s*(?:\/\/.*)?$/.exec(source.lines[row-1]);
    if (owner?.[2]===name) return replace(row,column,column+name.length,owner[1],"Прочитать значение из "+owner[1],"Read the value from "+owner[1]);
  }
  if (issue.code==="bugprone-unchecked-optional-access") {
    const use=/^(\s*return\s+)([A-Za-z_]\w*)\.value\(\s*\)(\s*;)/.exec(text);
    if (!use || column<use[1].length || column>use[0].indexOf(")")) return;
    // An integer fallback is meaningful for this explicit return/parameter type.
    if (!new RegExp("^\\s*int\\s+\\w+\\s*\\(\\s*(?:const\\s+)?std::optional<int>\\s*&?\\s*"+use[2]+"\\s*\\)\\s*\\{\\s*$").test(source.lines[row-1]??"")) return;
    const start=use[1].length+use[2].length+1;
    return replace(row,start,use[0].indexOf(")")+1,"value_or(0)","Вернуть 0, если optional пуст","Return 0 when the optional is empty");
  }
  if (!String(issue.code).startsWith("clang-analyzer-core.")) return;
  const notes=(issue.relatedLocations??[]).filter(n=>n.path===source.file && /^'\w+' declared without an initial value$/.test(n.message));
  if (notes.length!==1) return;
  const note=notes[0], declaration=source.lines[note.line-1];
  const match=/^(\s*(?:(?:unsigned|signed)\s+)?(?:int|short|long|char|unsigned|bool)\s+)([A-Za-z_]\w*)(\s*;)\s*(?:\/\/.*)?$/.exec(declaration);
  if (!match || !note.message.startsWith("'"+match[2]+"'") || note.column-1>match[1].length+match[2].length) return;
  const at=match[1].length+match[2].length;
  return replace(note.line-1,at,at,"=0","Инициализировать "+match[2]+" нулём","Initialize "+match[2]+" to zero");
}

export async function inspectNativeFile(workspace:Workspace, input:string, tools:ToolRegistry,signal?:AbortSignal) {
  const root=workspace.root, file=await within(root,input);
  if (!nativeFile.test(file)) throw new Error("Expected a C or C++ source file");
  const primary=await readSource(file);
  const [tidy,env,db]=await Promise.all([tools.require("clang-tidy"),tools.environment(),prepareAnalysisDatabase(workspace)]);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-clang-"));
  const output=path.join(dir,"findings.yaml");
  try {
    // --checks appends the requested inspections to the effective .clang-tidy
    // configuration. Keep other project checks and their options active.
    const args=[file,"-p",db,"--quiet","--header-filter=.*","--checks="+Object.keys(examples).join(","),"--export-fixes="+output];
    const entries=await fs.readFile(path.join(db,"compile_commands.json"),"utf8").catch((e:NodeJS.ErrnoException)=>{if(e.code!=="ENOENT") throw e;return "";});
    if (entries && JSON.parse(entries).length===0) {
      const c=file.endsWith(".c") || file.endsWith(".h") && workspace.template?.startsWith("c-");
      args.push("--","-x",c?"c":"c++",c?"-std=c17":"-std=c++20");
    }
    const started=Date.now();
    signal?.throwIfAborted();
    let child:import("node:child_process").ChildProcess|undefined;
    const cancel=()=>{if (child) void killTree(child).catch(()=>child?.kill());};
    signal?.addEventListener("abort",cancel,{once:true});
    const result=await execute(tidy,args,root,{env,spawned:p=>{child=p;}}).finally(()=>signal?.removeEventListener("abort",cancel));
    signal?.throwIfAborted();
    if (/^Skipping .+Compile command not found/m.test(result.stderr)) throw new Error(result.stderr.trim());
    const yaml=await fs.readFile(output,"utf8").catch((e:NodeJS.ErrnoException)=>{if(e.code!=="ENOENT") throw e;return "";});
    const findings:Finding[]=yaml ? parse(yaml)?.Diagnostics??[] : [];
    const sources=new Map<string,Source|undefined>([[file,primary]]);
    async function snapshot(name:string,cwd:string) {
      const absolute=path.resolve(cwd,name);
      if (sources.has(absolute)) return sources.get(absolute);
      let value:Source|undefined;
      try {
        const safe=await within(root,absolute);
        if (nativeFile.test(safe)) {
          const read=await readSource(safe);
          if (read.stamp<started) value=read;
        }
      } catch { /* Only project sources can be opened by the Problems panel. */ }
      sources.set(absolute,value);
      return value;
    }
    const items:Diagnostic[]=[];
    for (const finding of findings) {
      const message=finding.DiagnosticMessage,cwd=path.resolve(root,finding.BuildDirectory??".");
      if (!message?.FilePath || !message.Message) continue;
      const src=await snapshot(message.FilePath,cwd), pos=src?.position(message.FileOffset!);
      if (!src || !pos) continue;
      const notes:DiagnosticLocation[]=[];
      for (const n of finding.Notes??[]) {
        if (!n.FilePath || !n.Message) continue;
        const other=await snapshot(n.FilePath,cwd), at=other?.position(n.FileOffset!);
        if (other && at) notes.push({path:other.file,relativePath:path.relative(root,other.file),line:at.line+1,column:at.character+1,message:n.Message});
      }
      const code=finding.DiagnosticName, reference=diagnosticReference("clang-tidy",code,message.Message,src.file);
      const range=message.Ranges?.find(r=>!path.relative(src.file,path.resolve(cwd,r.FilePath)) && r.FileOffset===message.FileOffset);
      const end=range && src.position(range.FileOffset+range.Length);
      const item:Diagnostic={source:"clang-tidy",code,reference,message:message.Message,path:src.file,line:pos.line+1,column:pos.character+1,
        severity:finding.Level==="Error"?"error":finding.Level==="Remark"?"info":"warning",buildSourceStamp:src.stamp,
        reportedSourceLine:src.lines[pos.line],relatedNotes:finding.Notes?.map(n=>n.Message).filter((m):m is string=>!!m),relatedLocations:notes,
        ...(end && {endLine:end.line+1,endColumn:end.character+1})};
      const edits:NonNullable<Diagnostic["flowFix"]>["edits"]=[];
      for (const r of message.Replacements??[]) {
        if (path.relative(src.file,path.resolve(cwd,r.FilePath)) || typeof r.ReplacementText!=="string" || !Number.isSafeInteger(r.Length) || r.Length<0) break;
        const start=src.position(r.Offset),finish=src.position(r.Offset+r.Length);
        if (!start || !finish) break;
        edits.push({range:{start,end:finish},newText:r.ReplacementText});
      }
      if (edits.length && edits.length===message.Replacements?.length)
        item.flowFix={ru:"Применить исправление clang-tidy",en:"Apply the clang-tidy fix",edits};
      else item.flowFix=suggestedFix(item,src);
      items.push(item);
    }
    if (result.code!==0 && !items.some(i=>i.severity==="error")) throw new Error((result.stderr||result.stdout||"clang-tidy failed").trim().slice(-2400));
    if ((await fs.stat(file)).mtimeMs!==primary.stamp) throw new Error("FILE_CHANGED:"+file);
    return {path:file,stamp:primary.stamp,items};
  } finally {
    await fs.rm(output,{force:true});
    await fs.rmdir(dir);
  }
}
