import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { editorProbe } from "./editor-probe";
import { ToolRegistry } from "../../src/main/tools";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { shellSyntaxCases, shellDigest, recordShellSyntax } from "./shell-syntax-fixtures";

const base=await fs.mkdtemp(path.resolve(".sreda/shell-syntax-")), file=path.join(base,"check.sh");
await fs.writeFile(file,"#!/bin/bash\n");
const probe=await editorProbe(base,new ToolRegistry(()=>({theme:"system",locale:"ru",fontSize:14,tools:{},recent:[]})));
const verified: Record<string,object>={}, missed: Record<string,string>={};
try {
  for (const f of await shellSyntaxCases()) {
    const matches=(d:any)=>d.source==="shellcheck" && String(d.code)===f.code;
    const problems=await probe.publish(file,"shell",f.bad), issue=problems.find(matches);
    if (!issue) {missed[f.code]="not emitted by editor"; continue;}
    assert.equal(diagnosticHelp({...issue,path:file},"ru")?.explanation,f.ru);
    assert.equal(diagnosticHelp({...issue,path:file},"en")?.explanation,f.en);
    assert.equal(issue.reference?.url,f.url);
    let patched: string|undefined, title: string|undefined;
    const uri=pathToFileURL(file).href;
    const actions=await probe.actions(file,issue);
    for (const action of actions ?? []) {
      const edits=action.edit?.changes?.[uri];
      if(!action.sredaTitle?.ru || edits?.length!==1)continue;
      const [edit]=edits, {start,end}=edit.range;
      if(start.line!==end.line)continue;
      const rows=f.bad.split("\n");
      const text=rows[start.line];
      rows[start.line]=text.slice(0,start.character)+edit.newText+text.slice(end.character);
      const candidate=rows.join("\n");
      if(candidate===f.bad)continue;
      const after=await probe.publish(file,"shell",candidate);
      const original=new Set(problems.map(d=>d.source+"/"+d.code));
      if(after.some(matches) || after.some(d=>d.severity===1&&!original.has(d.source+"/"+d.code)))continue;
      patched=shellDigest(candidate); title=action.sredaTitle.ru; break;
    }
    if ((await probe.publish(file,"shell",f.good)).some(matches)) {missed[f.code]="corrected example retained warning";continue;}
    verified[f.code]={cause:f.cause,bad:shellDigest(f.bad),good:shellDigest(f.good),line:issue.range.start.line+1,patched,title,url:f.url};
  }
} finally {probe.close();}
await recordShellSyntax("shell-syntax-native",base,{verified,missed});
console.log("Verified",Object.keys(verified).length,"with",Object.values(verified).filter(p=>"patched" in p&&p.patched).length,"repairs.",JSON.stringify(missed));
