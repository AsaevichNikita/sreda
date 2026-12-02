import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { makeLinkOutputs } from "../src/main/compilation";

test("cl derives the executable from its link options or first source or object", async () => {
  const root = process.cwd();
  for (const [args, expected] of [
    ['"src/my lab.cpp" part.obj', "my lab.exe"],
    ['part.obj app.cpp', "part.exe"],
    ['src/app.debug.c', "app.debug.exe"],
    ['/I ignored.obj /FI ignored.cpp /Tc"src/my lab.c" /Fe: "bin dir/"', "bin dir/my lab.exe"],
    ['app.cpp /Fe"bin/тест"', "bin/тест.exe"],
    ['app.cpp /Fefirst.exe /link /OUT:"second file.exe"', "second file.exe"],
  ]) assert.deepEqual(await makeLinkOutputs("cl.exe " + args, root), [path.resolve(root, expected)]);
});

test("compile, preprocess, syntax-check and library commands do not expose a runnable target", async () => {
  for (const mode of ["/c", "/E", "/EP", "/P", "/Zs", "/LD", "/LDd", "/LN", "/link /DLL", "/link /LIB"]) {
    assert.deepEqual(await makeLinkOutputs("cl /Feapp.exe app.c " + mode, process.cwd()), []);
  }
  assert.deepEqual(await makeLinkOutputs("cl /Foignored.obj /Feapp.exe", process.cwd()), []);
});
