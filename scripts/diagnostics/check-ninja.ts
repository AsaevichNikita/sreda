import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { inspectWorkspace } from "../../src/main/workspace";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { ninjaCases, writeNinjaCase, recordNinja, hash } from "./ninja-fixtures";

const base = await fs.mkdtemp(path.resolve(".sreda/ninja-build-"));
const tools = new ToolRegistry(()=>({theme:"system",locale:"ru",fontSize:14,tools:{},recent:[]}));
const version = (await execute(await tools.require("ninja"),["--version"],base)).stdout.trim();
const verified: Record<string,object> = {};
for (const f of ninjaCases) {
  try {
    const root = path.join(base,f.id);
    await writeNinjaCase(root,f.file,f.before);
    const workspace = await inspectWorkspace(root);
    assert.equal(workspace.buildSystem,"ninja");
    const service = new ProjectService(workspace,tools,()=>{});
    await service.configure();
    const bad = await service.build();
    assert.notEqual(bad.code,0);
    const issue = bad.diagnostics.find(d=>d.source === "Ninja" && d.code === f.code);
    assert.ok(issue,JSON.stringify(bad.diagnostics));
    const ru = diagnosticHelp(issue,"ru"), en = diagnosticHelp(issue,"en");
    assert.ok(ru?.matched && en?.matched && ru.explanation !== en.explanation);
    if (f.line === null) assert.equal(issue.path,"");
    else {
      assert.equal(issue.path,path.join(root,f.file));
      assert.equal(issue.line,f.line);
    }
    if (f.keyboard) {
      assert.ok(issue.ninjaEdit,"Missing keyboard edit at line "+issue.line);
      const rows = f.before.split("\n"), edit = issue.ninjaEdit, line = rows[issue.line-1];
      rows[issue.line-1] = line.slice(0,edit.start)+edit.replacement+line.slice(edit.end);
      assert.equal(rows.join("\n"),f.after);
    }
    await writeNinjaCase(root,f.file,f.after);
    const good = await service.build();
    assert.equal(good.code,0,JSON.stringify(good.diagnostics));
    assert.equal(good.diagnostics.length,0);
    verified[f.id] = {code:f.code,before:hash(f.before),after:hash(f.after),line:issue.line,
      file:issue.path ? f.file : null,message:issue.message,documentation:ru.documentation,broken:bad.code,fixed:good.code};
    console.log("ok",f.id);
  } catch (e) {console.error(f.id,String(e));process.exitCode=1;}
}
if (!process.exitCode) await recordNinja("ninja-build",{version,verified},base);
