import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {parseDiagnostics} from "../src/main/diagnostics";
import {invokedLinkerScript,locateElfScriptIssues} from "../src/main/elf-linker-diagnostics";

test("link script arguments must belong to the same literal link command",()=>{
  const target=(command:string)=>invokedLinkerScript([command,"ld.lld: error: memory region 'RMA' not declared"],1);
  assert.equal(target('[2/3] clang++ "-Wl,-T,config/my layout.ld" main.o'),"config/my layout.ld");
  assert.equal(target('/usr/bin/ld.lld --script=relative/map.ld hello.o'),"relative/map.ld");
  assert.equal(target("ld.lld -Ttext=0x1234 hello.o"),undefined);
  assert.equal(target("ld.lld -T first.ld --script=second.ld hello.o"),undefined);
  assert.equal(target("ld.lld -T first.ld @args.rsp"),undefined);
  assert.equal(target("echo ld.lld -T first.ld"),undefined);
  assert.equal(target("cd other && ld.lld -T first.ld"),undefined);
});

test("relative paths use the build directory and stale or ambiguous sources cannot supply edits",async()=>{
  const root=await fs.mkdtemp(path.resolve(".sreda/elf-location-")), build=path.join(root,"build");
  await fs.mkdir(build);
  const file=path.join(root,"my layout.ld");
  const line="/* адрес 🚀 */ SECTONS {";
  await fs.writeFile(file,line+"\r\n}\r\n");
  await fs.utimes(file,new Date(0),new Date(100000));
  const char=line.indexOf("SECTONS"), caret=" ".repeat(Buffer.byteLength(line.slice(0,char)))+"^";
  const log=["ld.lld: error: ../my layout.ld:1: unknown directive: SECTONS",">>> "+line,">>> "+caret].join("\r\n");
  const parsed=parseDiagnostics(log,root);
  await locateElfScriptIssues(parsed,root,build,Date.now());
  assert.equal(parsed[0].path,file);
  assert.equal(parsed[0].column,char+1);
  assert.equal(parsed[0].linkerScriptEdit?.start,char);
  const stale=parseDiagnostics(log,root);
  await locateElfScriptIssues(stale,root,build,100000);
  assert.equal(stale[0].linkerScriptEdit,undefined);
  const changed=parseDiagnostics(log.replace(">>> "+line,">>> SECTONS {"),root);
  await locateElfScriptIssues(changed,root,build,Date.now());
  assert.equal(changed[0].path,"");
  const ambiguous="MEMORY { RAM (rw) : ORIGIN = 0, LENGTH = 64K }\nSECTIONS {\n .one : {} > RMA AT> RMA\n .two : {} > RMA\n}\n";
  await fs.writeFile(file,ambiguous);
  await fs.utimes(file,new Date(0),new Date(100000));
  const bare=parseDiagnostics('ld.lld -T "../my layout.ld" hi.o\nld.lld: error: memory region \'RMA\' not declared',root);
  await locateElfScriptIssues(bare,root,build,Date.now());
  assert.equal(bare[0].path,"");
  assert.equal(bare[0].linkerScriptEdit,undefined);
});
