import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openTidyProfile } from "../src/main/tidy-profile";

test("create one profile for an imported folder and open the nearest existing configuration",async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"sreda-inspections-"));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const sub = path.join(root,"src"), source = path.join(sub,"lab.cpp");
  await fs.mkdir(sub);
  await fs.writeFile(source,"int main() {}");
  const results = await Promise.all([openTidyProfile(root,source),openTidyProfile(root,source)]);
  assert.equal(results.filter(r => r.created).length,1);
  const profile = results[0].path, content = await fs.readFile(profile,"utf8");
  assert.match(content,/InheritParentConfig: true/);
  assert.match(content,/bugprone-integer-division/);
  const existing = path.join(sub,".clang-tidy");
  await fs.writeFile(existing,"Checks: '-*,readability-*'\n");
  const nearest = await openTidyProfile(root,source);
  assert.equal(nearest.created,false);
  assert.equal(nearest.path,await fs.realpath(existing));
  assert.equal(await fs.readFile(existing,"utf8"),"Checks: '-*,readability-*'\n");
  assert.equal((await openTidyProfile(root,root)).path,profile);
  assert.equal(await fs.readFile(profile,"utf8"),content);
});
