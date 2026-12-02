import assert from "node:assert/strict";
import test from "node:test";
import { cmakeCalls } from "../src/main/cmake-literals";
import { genexLocation } from "../src/main/cmake-genex-location";
import { genexCode, rejectedGenex } from "../src/shared/cmake-genex";

const details=(expr:string,reason:string)=>"Error evaluating generator expression:\n\n"+expr+"\n\n"+reason;
const unknown=details("$<CONIFG:Debug>","Expression did not evaluate to a known generator expression");
test("correct the reported nested expression in a literal argument and retain the surrounding source",()=>{
  const text='target_link_libraries(app PRIVATE\r\n  "$<IF:$<CONIFG:Debug>,calc,fallback>" # $<CONIFG:Debug>\r\n)';
  const edit=genexLocation("unknown-generator-expression",unknown,cmakeCalls(text)[0],[]);
  assert.equal(edit?.to,"CONFIG");
  assert.equal(edit.token.offset,text.indexOf("CONIFG"));
  const nested=rejectedGenex(details("$<IF:$<AND:0,TRUE>,a,b>","first argument is invalid"));
  assert.deepEqual(nested?.args.map(t=>t.value),["$<AND:0,TRUE>","a","b"]);
});

test("leave ambiguous occurrences, bracket content and escaped or expanded expressions alone",()=>{
  for (const argument of ['"$<CONIFG:Debug>$<CONIFG:Debug>"',"[=[$<CONIFG:Debug>]=]",'"\\$<CONIFG:Debug>"','"$<CONIFG:\${cfg}>"']) {
    const call=cmakeCalls("target_link_libraries(app PRIVATE "+argument+")")[0];
    assert.equal(genexLocation("unknown-generator-expression",unknown,call,[]),undefined);
  }
  const text="add_library(cat STATIC cat.c)\nadd_library(cap STATIC cap.c)\ntarget_link_libraries(app PRIVATE \"$<TARGET_FILE:car>\")";
  const all=cmakeCalls(text);
  const location=genexLocation("genex-unknown-target",details("$<TARGET_FILE:car>",'No target "car"'),all[2],all.slice(0,2));
  assert.ok(location);
  assert.equal(location.to,undefined);
});

test("only offer link-language replacements for a link context",()=>{
  const msg=details("$<COMPILE_LANGUAGE:C>","$<COMPILE_LANGUAGE:...> may only be used to specify include directories");
  assert.equal(genexCode(msg,"file"),undefined);
  assert.equal(genexCode(msg,"target_link_libraries"),"genex-compile-in-link");
});
