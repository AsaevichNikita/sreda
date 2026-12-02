import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { inspectWorkspace } from "../../src/main/workspace";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp, documentationUrls } from "../../src/shared/diagnostic-help";
import { savedMakeEdit } from "../../src/shared/make-diagnostics";
import rules from "../../src/shared/make-rules.json" with { type:"json" };
import { digest, makeExamples, recordMake, writeMakeExample } from "./make-fixtures";

const base = await fs.mkdtemp(path.resolve(".sreda/make-check-"));
const registry = new ToolRegistry(()=>({theme:"system",locale:"ru",fontSize:14,tools:{},recent:[]}));
const version = (await execute(await registry.require("make"),["--version"],base,{env:await registry.environment()})).stdout.split(/\r?\n/)[0];
const verified:Record<string,unknown> = {}, failures:string[] = [];
for (const f of makeExamples) {
  try {
    const root = path.join(base,f.code);
    await writeMakeExample(root,f.file,f.before);
    let output = "";
    const project = new ProjectService(await inspectWorkspace(root),registry,event=>{
      if(event.type === "output") output+=event.text;
    });
    await project.configure();
    const bad = await project.build();
    assert.equal(bad.code === 0,f.warning,output);
    const matches = bad.diagnostics.filter(d=>d.source==="Make" && d.code===f.code);
    assert.equal(matches.length,1,JSON.stringify(bad.diagnostics));
    const [d] = matches, rule = rules[f.code as keyof typeof rules];
    assert.equal(d.path,path.join(root,f.file));
    assert.equal(d.line,f.line);
    assert.equal(d.severity,f.warning?"warning":"error");
    const url = "https://www.gnu.org/software/make/manual/html_node/"+rule.section+".html";
    for (const lang of ["ru","en"] as const) {
      const help = diagnosticHelp(d,lang);
      assert.equal(help?.explanation,rule[lang]);
      assert.equal(help.documentation,url);
      assert.ok(documentationUrls.has(url));
    }
    const rows = f.before.split("\n"), row = rows[f.line-1];
    const edit = savedMakeEdit(d,row,(await fs.stat(d.path)).mtimeMs);
    assert.equal(!!edit,f.keyboard);
    if (edit) {
      assert.equal(savedMakeEdit(d,row,undefined),undefined);
      assert.equal(savedMakeEdit(d,row+" ",d.buildSourceStamp),undefined);
      rows[f.line-1] = row.slice(0,edit.start)+edit.replacement+row.slice(edit.end);
      assert.equal(rows.join("\n"),f.after);
    }
    await fs.writeFile(d.path,f.after);
    output="";
    const good=await project.build();
    assert.equal(good.code,0,output);
    assert.deepEqual(good.diagnostics,[]);
    assert.match(output,/(?:^|\n)ready\r?\n/);
    verified[f.code]={before:digest(f.before),after:digest(f.after),applied:edit?digest(rows.join("\n")):undefined,
      location:f.file+":"+f.line,documentation:url,output:"ready",severity:d.severity};
    console.log(f.code,edit?"keyboard":"manual");
  } catch(error) { failures.push(f.code);console.error(f.code,error); }
}
assert.deepEqual(failures,[]);
await recordMake("gnu-make",base,{version,verified});
