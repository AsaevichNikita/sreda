import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {presetDiagnostics,availablePresets} from "../../src/main/cmake-presets";
import {presetProject,source,hash,type PresetCase} from "./cmake-preset-fixtures";
import cases from "./cmake-preset-cases.json" with {type:"json"};
import inputs from "./cmake-preset-inputs.json" with {type:"json"};

const root=await fs.mkdtemp(path.resolve(".sreda/preset-native-"));
await presetProject(root);
const cmake=process.platform==="win32"?path.resolve(".tools/cmake/bin/cmake.exe"):"cmake", file=path.join(root,"CMakePresets.json");
const version=spawnSync(cmake,["--version"],{encoding:"utf8"}).stdout.split(/\r?\n/)[0];
const list=()=>spawnSync(cmake,["--list-presets"],{cwd:root,encoding:"utf8"});
const verified:Record<string,object>={},failed:string[]=[];
for (const c of cases as PresetCase[]) {
  const before=source(c,true), good=source(c,false);
  try {
    await fs.writeFile(file,before);const broken=list();
    assert.notEqual(broken.status,0);
    const diags=await presetDiagnostics(root,broken.stderr,Date.now());
    const d=diags.find(d=>d.code===c.code);
    assert.ok(d,JSON.stringify(diags.map(d=>[d.code,d.message,d.reportedSourceLine])));
    let fixed=good;
    if(c.fix) {
      const edit=d.presetEdit;
      assert.equal(edit?.replacement,c.fix,JSON.stringify(d));
      const lines=before.split("\n"),line=lines[d.line-1];lines[d.line-1]=line.slice(0,edit!.start)+edit!.replacement+line.slice(edit!.end);
      fixed=lines.join("\n");
      assert.deepEqual(JSON.parse(fixed),JSON.parse(good),"unexpected modified JSON");
    }
    await fs.writeFile(file,fixed);const after=list();
    assert.equal(after.status,0,after.stderr);
    assert.ok(availablePresets(after.stdout).includes("dev"));
    verified[c.id]={before:hash(before),after:hash(fixed),code:d.code,line:d.path?d.line:null,fix:c.fix??null,
      message:d.message.replaceAll(root.replaceAll("\\","/"),"<project>"),accepted:true};
  } catch(e) {failed.push(c.id);console.error(c.id,(e as Error).message.slice(0,550));}
}
if (failed.length) throw Error("Missing "+failed.join(", "));
const digests=Object.fromEntries(await Promise.all(inputs.map(async f=>[f,hash(await fs.readFile(f))])));
const temp=path.join(root,"receipt.json");
await fs.writeFile(temp,JSON.stringify({version,inputs:digests,verified},null,2)+"\n");
await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/cmake-preset-native.json"));
console.log(version,Object.keys(verified).length,"reproduced preset errors");
