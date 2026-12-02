import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { parseDiagnostics } from "../src/main/diagnostics";
import { savedSharedArrayEdit } from "../src/shared/cpp-shared-array";

const root=path.resolve("sample"), external=path.resolve("toolchain","include","c++","v1","array");
const header=path.join(root,"lib","values.hpp"), app=path.join(root,"main.cpp");
const message="static assertion failed due to requirement 'std::is_array<int>::value': std::shared_ptr<T>::operator[] is only valid when T is an array type.";
const assertion=(file:string)=>file+":11:4: error: "+message;
const site=(file:string)=>file+":3:15: note: in instantiation of member function 'std::shared_ptr<int>::operator[]' requested here";

test("first project instantiation is actionable and the standard library failure stays in the notes",()=>{
  const issue=parseDiagnostics([assertion(external)," 11 |    static_assert(false);",site(header)," 3 |   return owner[0];",site(app)].join("\n"),root)[0];
  assert.equal(issue.path,header);
  assert.equal(issue.line,3);
  assert.equal(issue.column,15);
  assert.equal(issue.reportedSourceLine,"  return owner[0];");
  assert.ok(issue.relatedNotes?.some(n=>n.includes(external) && n.includes("11:4")));
  assert.ok(issue.relatedLocations?.some(n=>n.path===app));
  const lines=["bool read(){","  auto owner = std::make_shared<int>(42);","  return owner[0];","}"];
  issue.buildSourceStamp=7;
  assert.equal(savedSharedArrayEdit(issue,lines,7)?.replacement,"(*owner)");
  assert.equal(savedSharedArrayEdit(issue,lines,8),undefined);
  assert.equal(savedSharedArrayEdit(issue,[...lines.slice(0,2),"  return owner[1];","}"],7),undefined);
});

test("keep the library error location for declarations, outside frames and unrelated note chains",()=>{
  for(const tail of [header+":2:1: note: declared here",site(path.resolve("sample-other","file.cpp")),"1 error generated.\n"+site(header)]) {
    assert.equal(parseDiagnostics(assertion(external)+"\n"+tail,root)[0].path,external);
  }
  assert.equal(parseDiagnostics(assertion(header)+"\n"+site(app),root)[0].path,header);
});
