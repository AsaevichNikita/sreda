import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {parseDiagnostics} from "../../src/main/diagnostics";
import {locateElfScriptIssues} from "../../src/main/elf-linker-diagnostics";
import cases from "./elf-script-cases.json" with {type:"json"};
import files from "./elf-script-inputs.json" with {type:"json"};
import {elfProject,modified,type ElfCase} from "./elf-script-fixtures";

const base = await fs.mkdtemp(path.resolve(".sreda/elf-native-"));
await elfProject(base);
const file=path.join(base,"config/layout.ld");
const ninja=process.platform==="win32"?path.resolve(".tools/ninja/ninja.exe"):"ninja";
const lld=process.platform==="win32"?path.resolve(".tools/llvm/bin/ld.lld.exe"):"ld.lld";
const version=spawnSync(lld,["--version"],{encoding:"utf8"}).stdout.trim();
const build=()=>spawnSync(ninja,["program"],{cwd:base,encoding:"utf8"});
const sha=(data:string|Buffer)=>createHash("sha256").update(data).digest("hex");
const verified:Record<string,object>={};
for (const c of cases as ElfCase[]) {
  const bad=modified([c.from,c.bad]), good=modified([c.from,c.good??c.from]);
  await fs.writeFile(file,bad);
  const broken=build(), parsed=parseDiagnostics(broken.stdout+"\n"+broken.stderr,base);
  await locateElfScriptIssues(parsed,base,base,Date.now());
  const d=parsed.find(d=>d.code===c.code);
  assert.equal(broken.status,1,c.id);
  assert.ok(d,c.id+" "+broken.stdout);
  if (c.fix) {
    assert.equal(d.path,file,c.id);
    const edit=d.linkerScriptEdit;
    assert.ok(edit,c.id+" "+JSON.stringify(d));
    const lines=bad.split("\n"), line=lines[d.line-1];
    lines[d.line-1]=line.slice(0,edit.start)+edit.replacement+line.slice(edit.end);
    assert.equal(lines.join("\n"),good,c.id);
  }
  await fs.writeFile(file,good);
  const fixed=build();
  assert.equal(fixed.status,0,c.id+" "+fixed.stdout);
  assert.equal(parseDiagnostics(fixed.stdout+"\n"+fixed.stderr,base).length,0,c.id);
  const elf=await fs.readFile(path.join(base,"program"));
  assert.equal(elf.subarray(0,4).toString("hex"),"7f454c46",c.id);
  verified[c.id]={code:c.code,before:sha(bad),after:sha(good),line:d.path?d.line:null,
    message:d.message,fix:c.fix??null,elf:sha(elf)};
}
const receipt=path.resolve(".sreda/diagnostic-audit/elf-script-native.json");
const inputs=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await fs.readFile(f))])));
await fs.writeFile(path.join(base,"receipt.json"),JSON.stringify({version,inputs,verified},null,2)+"\n");
await fs.rename(path.join(base,"receipt.json"),receipt);
console.log(version,Object.keys(verified).length,"ELF link and repair examples");
