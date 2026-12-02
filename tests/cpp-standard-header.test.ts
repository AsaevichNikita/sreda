import test from "node:test";
import assert from "node:assert/strict";
import { cppStandardHeaderFix } from "../src/main/cpp-standard-header-fix";
import { standardHeaderAt } from "../src/shared/cpp-standard-header";

const uri = "file:///folder/api.hpp", use = "std::vector<int> values;";
function action(source:string) {
  const lines = source.split("\n"), line = lines.findIndex(row => row.includes(use));
  const character = lines[line].indexOf(use);
  return cppStandardHeaderFix(uri,lines,{source:"clang",code:"undeclared_var_use",
    message:"Use of undeclared identifier 'std'",range:{start:{line,character},end:{line,character:character + 3}}});
}
test("keep licenses, header guards, feature macros and PCH ahead of the include", () => {
  const src = ["/* license", "*/", "#ifndef API_HPP", "#define API_HPP", "#define FEATURE 1",
    '#include "pch.h"', "#if FEATURE", use, "#endif", "#endif"].join("\n");
  const edit = action(src)!.edit.changes[uri][0];
  assert.equal(edit.newText, "#include <vector>\n");
  assert.deepEqual(edit.range.start,{line:6,character:0});
  assert.deepEqual(action("\uFEFF"+use)!.edit.changes[uri][0].range.start,{line:0,character:1});
});
test("handle conditional includes and keep the directive outside a feature branch", () => {
  assert.equal(action("#include <vector>\n"+use),undefined);
  assert.equal(action("#if FEATURE\n#include <vector>\n#endif\n"+use)!.edit.changes[uri][0].range.start.line,3);
  assert.equal(action("#ifndef FLAG\n#define FLAG\n#else\n"+use+"\n#endif")!.edit.changes[uri][0].range.start.line,0);
  assert.equal(action("/* banner\nends here */ "+use)!.edit.changes[uri][0].range.start.line,0);
  assert.equal(action("export module widgets;\n"+use),undefined);
});
test("the name, namespace, compiler message and reported column must match", () => {
  const line = "using T = std::filesystem::path;";
  assert.equal(standardHeaderAt("no_member","No member named 'filesystem' in namespace 'std'",line,line.indexOf("filesystem"))?.header,"filesystem");
  assert.equal(standardHeaderAt("no_member","No member named 'path' in namespace 'std::filesystem'",line,line.indexOf("path"))?.header,"filesystem");
  assert.equal(standardHeaderAt("no_member","No member named 'path' in namespace 'std::filesystem'",line,0),undefined);
  assert.equal(action("custom::"+use),undefined);
  assert.equal(action("std::vektor<int> v; // "+use),undefined);
});
test("a namespace alias requires the diagnosed standard namespace and an unambiguous header",()=>{
  const lookup=(line:string,name:string)=>standardHeaderAt("expected_namespace_name","Expected namespace name",line,line.lastIndexOf(name))?.header;
  assert.equal(lookup("/* время */ namespace fs = ::std::filesystem;","filesystem"),"filesystem");
  assert.equal(lookup("using namespace ::std::literals::string_view_literals;","string_view_literals"),"string_view");
  assert.equal(lookup("namespace fs = custom::std::filesystem;","filesystem"),undefined);
  assert.equal(lookup("namespace local = std::literals;","literals"),undefined);
  assert.equal(lookup("using namespace std::literals::user_literals;","user_literals"),undefined);
  assert.equal(lookup("using namespace std::chrono; using namespace app::chrono;","chrono"),undefined);
  assert.equal(lookup("using namespace std::vector;","vector"),undefined);
});
