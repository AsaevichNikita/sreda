import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {inspectNativeFile} from "../../src/main/clang-flow";
import {ToolRegistry} from "../../src/main/tools";
import {execute} from "../../src/main/process";
import {inspectWorkspace} from "../../src/main/workspace";
import {diagnosticExample} from "../../src/shared/diagnostic-example";
import {tokens} from "./native-example";
import {flowCases} from "./clang-flow-fixtures";
import inputs from "./clang-flow-inputs.json" with {type:"json"};

const sha=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
const root=await fs.mkdtemp(path.resolve(".sreda/flow-"));
const tools=new ToolRegistry(()=>({locale:"ru",theme:"system",tools:{},fontSize:14,recent:[]}));
const env=await tools.environment(), nativeVersion=await execute(await tools.require("clang-tidy"),["--version"],root,{env});
const selected=new Set(process.argv.slice(2)), records:Record<string,unknown>={}, failed:string[]=[];
for (const sample of flowCases) {
  if (selected.size && !selected.has(sample.code)) continue;
  try {
    const dir=path.join(root,sample.code);
    await fs.mkdir(dir);
    const file=path.join(dir,"main."+sample.language), bin=path.join(dir,process.platform==="win32"?"result.exe":"result");
    await fs.writeFile(file,sample.bad);
    const ws=await inspectWorkspace(dir), before=await inspectNativeFile(ws,file,tools);
    const issue=before.items.find(i=>i.code===sample.code);
    assert.ok(issue,JSON.stringify(before.items.map(i=>[i.code,i.message])));
    assert.equal(issue.path,file); assert.equal(issue.reportedSourceLine,sample.bad.split("\n")[issue.line-1]);
    for (const locale of ["ru","en"] as const) {
      const shown=diagnosticExample(issue,locale);
      assert.equal(shown?.explanation,sample[locale]);
      assert.equal(shown?.documentation,sample.documentation);
    }
    let fixed=sample.good;
    if (issue.flowFix) {
      const starts=[0];
      for (let j=0;j<sample.bad.length;j++) if (sample.bad[j]==="\n") starts.push(j+1);
      fixed=sample.bad;
      for (const change of [...issue.flowFix.edits].sort((a,b)=>b.range.start.line-a.range.start.line || b.range.start.character-a.range.start.character)) {
        const {start,end}=change.range;
        fixed=fixed.slice(0,starts[start.line]+start.character)+change.newText+fixed.slice(starts[end.line]+end.character);
      }
      assert.deepEqual(tokens(fixed),tokens(sample.good),"unexpected proposed change: "+fixed);
    }
    await fs.writeFile(file,fixed);
    const after=await inspectNativeFile(ws,file,tools);
    assert.deepEqual(after.items.map(i=>[i.code,i.message]),[]);
    const compiler=await tools.require(sample.language==="c"?"cc":"cxx");
    const build=await execute(compiler,[sample.language==="c"?"-std=c17":"-std=c++20",file,"-o",bin],dir,{env});
    assert.equal(build.code,0,build.stderr);
    const run=await execute(bin,[],dir,{env});
    assert.equal(run.code,0);
    records[sample.code]={before:sha(sample.bad),after:sha(fixed),example:sha(sample.good),url:issue.reference?.url,
      line:issue.line,column:issue.column,notes:issue.relatedLocations?.length??0,fix:!!issue.flowFix,run:run.code};
    console.log(sample.code,issue.flowFix?.en??"manual");
  } catch(error) {console.error(sample.code,String(error));failed.push(sample.code);}
}
assert.deepEqual(failed,[]);
if (!selected.size) {
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async f=>[f,sha(await fs.readFile(f))])));
  const temp=path.join(root,"receipt.json");
  await fs.writeFile(temp,JSON.stringify({version:nativeVersion.stdout.trim(),inputs:hashes,verified:records},null,2));
  await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/clang-flow.json"));
}
