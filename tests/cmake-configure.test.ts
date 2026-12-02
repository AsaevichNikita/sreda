import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { locateConfigureIssues } from "../src/main/cmake-configure-diagnostics";
import { parseDiagnostics } from "../src/main/diagnostics";
import { cmakeConfigureEdit } from "../src/shared/cmake-configure";

test("a project-defined fatal message cannot masquerade as a CMake target error", () => {
  const [issue] = parseDiagnostics('CMake Error at CMakeLists.txt:4 (message):\n  The dependency target "generte" of target "app" does not exist.', ".");
  assert.equal(issue.source, "CMake");
  assert.equal(issue.code, undefined);
});

test("CMake human and JSON traces preserve real error locations", () => {
  const trace = [
    "C:/path to project/CMakeLists.txt(2):  set(CMAKE_CXX_COMPILER clang++ )",
    '{"args":["CMAKE_CXX_COMPILER","clang++"],"cmd":"set","file":"C:/path to project/CMakeLists.txt","frame":1,"global_frame":1,"line":2,"time":12}',
  ];
  assert.deepEqual(parseDiagnostics(trace.join("\n"), "."), []);
  const issues = parseDiagnostics([
    ...trace,
    "CMake Error at CMakeLists.txt:6 (message):",
    "  CMAKE_CXX_COMPILER did not pass the project-specific check",
    ...trace,
  ].join("\n"), ".");
  assert.equal(issues.length, 1);
  assert.equal(issues[0].source, "CMake");
  assert.equal(issues[0].line, 6);
});

test("CMake target repair respects multiline locations, quoted tokens, scope, ambiguity and stale sources", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"sreda-cmake-"));
  const file = path.join(root,"config.cmake");
  const prefix = ['#[=[', 'add_custom_target(generte2)', ']=]', 'set(help [=[',
    'add_custom_target(generte3)', ']=])', 'function(unused)', 'add_custom_target(generte4)', 'endfunction()',
    'if(FALSE)', 'add_custom_target(generte5)', 'endif()', 'add_custom_target(generate)'];
  async function diagnose(extra: string[], culprit = '"generte"') {
    const lines = [...prefix, ...extra, 'add_dependencies(', '  app', '  ' + culprit + ' # keep this comment', ')'];
    await fs.writeFile(file,lines.join("\r\n"));
    const stamp = (await fs.stat(file)).mtimeMs;
    const [issue] = parseDiagnostics("CMake Error at config.cmake:" + (lines.length - 3) +
      ' (add_dependencies):\n  The dependency target "generte" of target "app" does not exist.', root);
    await locateConfigureIssues([issue],root,stamp + 1);
    return {issue,line:lines.at(-2)!,stamp};
  }
  try {
    const {issue,line,stamp} = await diagnose([]);
    assert.equal(issue.line,prefix.length + 3);
    const edit = cmakeConfigureEdit(issue,line,stamp);
    assert.ok(edit);
    assert.equal(line.slice(0,edit.start) + edit.replacement + line.slice(edit.end), '  "generate" # keep this comment');
    assert.equal(cmakeConfigureEdit(issue,line+" ",stamp), undefined);
    assert.equal(cmakeConfigureEdit(issue,line,stamp+1), undefined);
    assert.equal((await diagnose(["add_custom_target(genertee)"])).issue.cmakeReplacement, undefined);
    assert.equal((await diagnose([], '"\u0024{DEP}"')).issue.cmakeReplacement, undefined);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
