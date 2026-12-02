import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseDiagnostics } from "../src/main/diagnostics";
import { locateLinkLibraries } from "../src/main/cmake-link-diagnostics";
import { cmakeLinkEdit } from "../src/shared/cmake-link-fix";
import type { Diagnostic, Workspace } from "../src/shared/types";

test("linker errors keep independent reference chains and choose a local source location", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"sreda-link-"));
  try {
    await fs.writeFile(path.join(root,"uses.cpp"),"\n\nint value();\n");
    const output = [
      "/tool/bin/ld.lld: error: undefined symbol: price()",
      ">>> referenced by ../not-in-project.cpp:2",
      ">>> referenced by uses.cpp:3:5",
      ">>>               price.o:(main)",
      "ld.lld: warning: duplicate symbol: count()", ">>> defined at ignored.obj",
      "ld.lld: error: undefined symbol: vtable for Chart", ">>> referenced by chart.o",
    ].join("\n");
    const issues = parseDiagnostics(output, root);
    assert.deepEqual(issues.map(i=>i.code), ["missing-definition","duplicate-definition","missing-vtable"]);
    assert.deepEqual([issues[0].path,issues[0].line,issues[0].column],[path.join(root,"uses.cpp"),3,5]);
    assert.equal(issues[0].relatedNotes?.length,3);
    assert.equal(issues[1].severity,"warning");
    assert.equal(issues[2].path,"");
    assert.deepEqual(issues[2].relatedNotes,["referenced by chart.o"]);
    assert.equal(parseDiagnostics("unrelated: error: unable to find library -lthing",root).length,0);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test("LLD source links use the full debug path and retain independent definitions", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-link-sites-"));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const local = path.join(root, "module (two)", "same.cpp");
  await fs.mkdir(path.dirname(local));
  await fs.writeFile(local, "\nint value() {}\n");
  await fs.writeFile(path.join(root, "same.cpp"), "int value() {}\n");
  const detail = "defined at same.cpp:2 (" + local + ":2:7)";
  const issue = parseDiagnostics([
    "ld.lld: error: duplicate symbol: value()",
    ">>> defined at same.cpp:1",
    ">>> " + detail, ">>> " + detail,
    ">>> defined at same.cpp:2 (../external/same.cpp:2)",
    ">>> same.cpp.obj:(value())",
    ">>> defined at same.cpp:0",
  ].join("\n"), root)[0];
  assert.deepEqual(issue.relatedLocations?.map(x => [x.relativePath,x.line,x.column]), [
    ["same.cpp",1,1], ["module (two)/same.cpp",2,7],
  ]);
  assert.equal(issue.relatedLocations?.[1].message, detail);
  assert.equal(issue.path, path.join(root, "same.cpp"));
});

test("CMake library fix requires a unique target, literal argument and current source", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"sreda-link-manifest-"));
  const file = path.join(root,"CMakeLists.txt");
  const text = 'target_link_libraries(app\n  PRIVATE algoo # lib\n)\n';
  try {
    const origin = { name:"algoo", file:"CMakeLists.txt", line:1 };
    const ws: Workspace = { root, name:"lab", buildDir:path.join(root,"build"), buildSystem:"cmake", targets:[
      {name:"app",kind:"EXECUTABLE",linkLibraries:[origin]}, {name:"algo",kind:"STATIC_LIBRARY"},
    ]};
    const problem = (): Diagnostic => ({message:"lld: error: unable to find library -lalgoo", source:"Linker",code:"missing-library",path:"",line:1,column:1,severity:"error"});
    await fs.writeFile(file,text);
    const stamp = (await fs.stat(file)).mtimeMs;
    const p = problem();
    await locateLinkLibraries([p],ws,"app",stamp + 1);
    assert.equal(p.line,2);
    const line=text.split("\n")[1];
    assert.equal(cmakeLinkEdit(p,line,stamp)?.replacement,"algo");
    assert.equal(cmakeLinkEdit(p,line+" ",stamp),undefined);
    assert.equal(cmakeLinkEdit(p,line,stamp+1),undefined);
    ws.targets.push({name:"algop",kind:"SHARED_LIBRARY"});
    const ambiguous=problem();
    await locateLinkLibraries([ambiguous],ws,"app",stamp+1);
    assert.equal(ambiguous.path,await fs.realpath(file));
    assert.equal(ambiguous.linkReplacement,undefined);
    const stale=problem();
    await locateLinkLibraries([stale],ws,"app",stamp);
    assert.equal(stale.path,"");
    for (const manifest of [text.replace("PRIVATE algoo","PRIVATE ${algoo}"),text.replace("PRIVATE algoo","PRIVATE algoo algoo"),
      text.replace("app","another"),text.replace("PRIVATE algoo","#[[\nPRIVATE algoo\n]]")]) {
      await fs.writeFile(file,manifest);
      const issue=problem();
      await locateLinkLibraries([issue],ws,"app",(await fs.stat(file)).mtimeMs+1);
      assert.equal(issue.path,"");
    }
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
