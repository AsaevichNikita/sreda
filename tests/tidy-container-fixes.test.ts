import {test} from "node:test";
import assert from "node:assert/strict";
import {tidyFix} from "../src/main/tidy-fix";
import {completeArrayOwnerAction} from "../src/main/tidy-array-owner-fix";

const uri = "file:///project/main.cpp";
function issue(code:string,lines:string[],line:number,fragment:string) {
  const at = lines[line].indexOf(fragment);
  assert.ok(at>=0);
  return {code,source:"clang-tidy",message:"",range:{start:{line,character:at},end:{line,character:at+fragment.length}}};
}

test("a view fix requires a locally owned return value and an available owner name",()=>{
  const lines=["std::string label();","int length() {","  std::string_view text = label();","  return text.size();","}"];
  const d = issue("bugprone-dangling-handle",lines,2,"label");
  assert.match(tidyFix(uri,lines,d,"cpp")!.sredaPreview,/auto text_owner = label\(\);/);
  assert.equal(tidyFix(uri,["std::string_view label();",...lines.slice(1)],d,"cpp"),undefined);
  assert.equal(tidyFix(uri,[...lines,"int text_owner;"],d,"cpp"),undefined);
  assert.equal(tidyFix(uri,[lines[0],"struct Label {",...lines.slice(2)],d,"cpp"),undefined);
});

test("an array owner edit leaves a neighbouring read of a different pointer alone",()=>{
  const lines=["  std::unique_ptr<int> values(new int[3]);","  return *other;"];
  const d = issue("bugprone-unique-ptr-array-mismatch",lines,0,"new int[3]");
  const place = {line:0,character:lines[0].indexOf(">")};
  const action = {title:"insert '[]'",edit:{changes:{[uri]:[{range:{start:place,end:place},newText:"[]"}]}}};
  assert.equal(completeArrayOwnerAction(uri,lines,d,action),action);
  const fixed = completeArrayOwnerAction(uri,[lines[0],"  return *values; // первый"],d,action);
  assert.equal(fixed.edit.changes[uri].length,2);
  assert.match(fixed.sredaPreview,/return values\[0\]; \/\/ первый/);
});

test("size-type correction requires the diagnosed counter and an unadjusted size bound",()=>{
  const lines=["for (short i=0; i<limit.size()-1; ++i) {}"];
  const at=lines[0].indexOf("i<");
  const d = {source:"clang-tidy",code:"bugprone-too-small-loop-variable",message:"",
    range:{start:{line:0,character:at},end:{line:0,character:at+1}}};
  assert.equal(tidyFix(uri,lines,d,"cpp"),undefined);
  assert.equal(tidyFix(uri,[lines[0].replace("short i","short j").replace("size()-1","size()")],d,"cpp"),undefined);
});
