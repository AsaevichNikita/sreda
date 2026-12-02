import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { inspectWorkspace } from "../../src/main/workspace";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp, documentationUrls } from "../../src/shared/diagnostic-help";
import { hash, linkExamples, microsoftTools, projectHash, projectInputs, writeProject } from "./msvc-link-fixtures";
import inputs from "./msvc-link-inputs.json" with {type:"json"};

const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit,{recursive:true});
const root = await fs.mkdtemp(path.join(audit,"MSVC импорт ")), vs = await microsoftTools();
const tools = new ToolRegistry(()=>({theme:"system",locale:"ru",fontSize:14,tools:{},recent:[]}));
await writeProject(root,projectInputs("start",vs));
const project = new ProjectService(await inspectWorkspace(root),tools,()=>{});
await project.configure();
const ids = new Set(process.argv.slice(2)), verified:Record<string,unknown> = {}, failures = [];
for (const [id,s] of Object.entries(linkExamples)) {
  if (ids.size && !ids.has(id)) continue;
  try {
    const broken = projectInputs(id,vs,s.bad), fixed = projectInputs(id,vs,s.good);
    await writeProject(root,broken);
    while (Date.now() <= (await fs.stat(path.join(root,"api.def"))).mtimeMs) await new Promise(r=>setTimeout(r,2));
    const before = await projectHash(root,broken);
    const failed = await project.build("program.exe");
    assert.notEqual(failed.code,0,id);
    const primary = failed.diagnostics.find(d=>d.source==="Linker" && d.code===s.code);
    assert.ok(primary,JSON.stringify(failed.diagnostics));
    assert.ok(!primary.message.includes("\uFFFD"),primary.message);
    assert.equal(primary.severity,s.warning?"warning":"error");
    if (s.code === "LNK2038") {
      assert.equal(primary.path,path.join(root,"part.c"));
      assert.deepEqual(primary.relatedLocations?.map(location=>[location.relativePath,location.line]),[["part.c",1],["app.c",1]]);
    }
    if (s.warning) assert.ok(failed.diagnostics.some(d=>d.code==="LNK1218" && d.severity==="error"));
    if (s.summary) {
      assert.ok(primary.relatedNotes?.some(note=>note.includes(s.summary!)),JSON.stringify(primary));
      assert.ok(!failed.diagnostics.some(d=>d.code===s.summary));
    }
    const ru = diagnosticHelp(primary,"ru"), en = diagnosticHelp(primary,"en");
    assert.ok(ru?.matched && en?.matched && ru.explanation!==en.explanation && ru.documentation && documentationUrls.has(ru.documentation));
    if(s.line) {assert.equal(primary.path,path.join(root,"api.def")); assert.equal(primary.line,s.line);}
    if(s.action) {
      const edit = primary.defEdit;
      assert.equal(edit?.replacement,s.action);
      const rows=broken["api.def"].split("\n"), index=primary.line-1, line=rows[index];
      rows[index]=line.slice(0,edit!.start)+edit!.replacement+line.slice(edit!.end);
      assert.equal(rows.join("\n"),fixed["api.def"]);
    }
    await writeProject(root,fixed);
    const ok = await project.build("program.exe");
    assert.equal(ok.code,0,JSON.stringify(ok.diagnostics));
    assert.ok(ok.diagnostics.every(d=>d.source!=="Linker"));
    const exe=await project.executable("program.exe"), result=await execute(exe,[],root);
    assert.equal(result.code,0); assert.equal(result.stdout.trim(),"msvc-42-"+id);
    verified[id]={code:s.code,severity:primary.severity,before,after:await projectHash(root,fixed),runtime:result.stdout.trim(),
      documentation:ru.documentation,line:s.line,summary:s.summary,action:s.action};
    console.log(id,s.code);
  } catch(error){ failures.push(id); console.error(id,String(error)); }
}
assert.deepEqual(failures,[]);
if (!ids.size) {
  const fingerprints=Object.fromEntries(await Promise.all(inputs.map(async file=>[file,hash(await fs.readFile(file))])));
  const receipt=path.join(root,"receipt.json");
  await fs.writeFile(receipt,JSON.stringify({version:vs.version,inputs:fingerprints,verified},null,2)+"\n");
  await fs.rename(receipt,path.join(audit,"msvc-link.json"));
}
