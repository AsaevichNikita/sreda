import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { projectHeaderFixes } from "../src/main/project-header-fixes";

test("project-header alternatives respect the operand and preserve the rest of the directive", async t=>{
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"sreda-quoted-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const source = path.join(root,"app.cpp"), uri = pathToFileURL(source).href;
  const headers = ["old/style.hpp","other/style.hpp","build/nested/style.hpp","include/weight.h"];
  for (const header of headers) {
    const file = path.join(root,header);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,"#pragma once\n");
  }
  const choose = (line:string,missing:string)=>{
    const start = {line:0,character:line.indexOf(missing)};
    return projectHeaderFixes(root,uri,line,[{source:"clang",code:"pp_file_not_found",
      message:"'"+missing+"' file not found",range:{start,end:start}}]);
  };
  const alternatives = await choose('  #include "ui/style.hpp" // custom theme',"ui/style.hpp");
  assert.deepEqual(alternatives.map(a=>a.edit.changes[uri][0].newText),["old/style.hpp","other/style.hpp"]);
  assert.ok(alternatives.every(a=>!a.isPreferred));
  for (const name of ["include/weght.h","include/weiight.h","include/weigxt.h","include/weigth.h"]) {
    const fixes = await choose('#include "'+name+'"',name);
    assert.deepEqual(fixes.map(a=>a.edit.changes[uri][0].newText),["include/weight.h"]);
  }
  for (const [line,missing] of [
    ['#include <ui/style.hpp>',"ui/style.hpp"],
    ['#include HEADER',"ui/style.hpp"],
    ['#include "umbrella.hpp"',"ui/style.hpp"],
    ['#include "/tmp/style.hpp"',"/tmp/style.hpp"],
    ['#include "include/qqq.h"',"include/qqq.h"],
    ['#include "wrong/weigth.h"',"wrong/weigth.h"],
  ]) assert.deepEqual(await choose(line,missing),[]);
});
