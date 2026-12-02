import fs from "node:fs/promises";
import { within } from "./workspace";
import type { Diagnostic } from "../shared/types";
import {chronoSample,hasChronoMessage} from "../shared/cpp-chrono";
import {optionalVariant} from "../shared/cpp-optional-variant";
import {mayNeedStandardHeader,standardHeaderAt} from "../shared/cpp-standard-header";

function expandTabs(row:string) {
  let expanded="";
  for (const ch of row) expanded+=ch==="\t" ? " ".repeat(8-expanded.length%8) : ch;
  return expanded;
}

export async function locateClangBuildSites(items:Diagnostic[],root:string,started:number) {
  const files=new Map<string,Diagnostic[]>();
  for (const issue of items) {
    if (issue.reportedSourceLine===undefined || (!issue.instantiationByteColumn &&
        !(issue.reference?.provider==="clang" && (hasChronoMessage(issue.reference.code,issue.message,issue.relatedNotes) ||
          optionalVariant.matchesMessage(issue.reference.code,issue.message,issue.relatedNotes) || mayNeedStandardHeader(issue.reference.code,issue.reportedSourceLine))))) continue;
    const group=files.get(issue.path);
    if (group) group.push(issue);
    else files.set(issue.path,[issue]);
  }
  for (const [name,issues] of files) {
    const file=await within(root,name).catch(()=>undefined);
    if (!file) continue;
    const stat=await fs.stat(file).catch(()=>undefined);
    if (!stat?.isFile() || stat.mtimeMs>=started || stat.size>4_000_000) continue;
    const text=await fs.readFile(file,"utf8").catch(()=>undefined);
    if (text===undefined || (await fs.stat(file).catch(()=>undefined))?.mtimeMs!==stat.mtimeMs) continue;
    const lines=text.split(/\r?\n/);
    for (const issue of issues) {
      const row=lines[issue.line-1];
      if (row===undefined || (row!==issue.reportedSourceLine && expandTabs(row)!==issue.reportedSourceLine)) continue;
      // Clang reports UTF-8 byte columns. Monaco uses UTF-16 offsets in the original text, including tabs.
      const bytes=Buffer.from(row), offset=(issue.instantiationByteColumn ?? issue.column)-1;
      if (offset<0 || offset>bytes.length || (bytes[offset]&0xc0)===0x80) continue;
      const character=bytes.toString("utf8",0,offset).length;
      if (!issue.instantiationByteColumn && !chronoSample(issue.reference?.code,issue.message,issue.relatedNotes,()=>row,character) &&
          !optionalVariant.sampleAt(issue.reference?.code,issue.message,issue.relatedNotes,()=>row,character) &&
          !standardHeaderAt(issue.reference?.code ?? "",issue.message,row,character)) continue;
      issue.column=character+1;
      issue.reportedSourceLine=row;
      issue.buildSourceStamp=stat.mtimeMs;
      for (const location of issue.relatedLocations ?? []) {
        if (location.path===name && location.line===issue.line && location.column===offset+1) location.column=issue.column;
      }
    }
  }
}
