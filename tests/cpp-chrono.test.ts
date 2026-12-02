import test from "node:test";
import assert from "node:assert/strict";
import {chronoFixes,savedChronoFixes} from "../src/shared/cpp-chrono-fix";
import type {Diagnostic} from "../src/shared/types";

const uri="file:///measure.hpp";
const message="No member named 'count' in 'std::chrono::time_point<std::chrono::system_clock, std::chrono::duration<long long>>'";
test("a chrono fix from a build must match the saved revision and exact reported text",()=>{
  const first="  /* время */ auto ticks = start.count();";
  const column=first.indexOf("count")+1, lines=[first];
  const issue:Diagnostic={path:"measure.hpp",source:"C/C++",message,column,line:1,severity:"error",reportedSourceLine:first,buildSourceStamp:42,
    reference:{provider:"clang",code:"no_member",url:"",summary:""}};
  assert.equal(savedChronoFixes(uri,lines,issue,42)[0]?.sredaPreview,first.replace(".count()",".time_since_epoch().count()"));
  assert.deepEqual(savedChronoFixes(uri,lines,issue,43),[]);
  assert.deepEqual(savedChronoFixes(uri,["// renamed"],issue,42),[]);
  assert.deepEqual(savedChronoFixes(uri,lines,{...issue,message:"No member named 'count' in 'my_clock'"},42),[]);
});
test("weekday fixes let the user choose what Sunday means and do not truncate a larger expression",()=>{
  const row="  unsigned n = day; // Sunday";
  const err={source:"clang",code:"typecheck_nonviable_condition",message:"No viable conversion from 'std::chrono::weekday' to 'unsigned int'",range:{start:{line:0,character:row.indexOf("n =")}}};
  const fixes=chronoFixes(uri,[row],err);
  assert.deepEqual(fixes.map(f=>f.sredaPreview),["  unsigned n = day.iso_encoding(); // Sunday","  unsigned n = day.c_encoding(); // Sunday"]);
  assert.deepEqual(chronoFixes(uri,[row.replace(" = day;"," = day.next();")],err),[]);
  assert.deepEqual(chronoFixes(uri,[row],{...err,message:"No viable conversion from 'scheduling::weekday' to 'unsigned int'"}),[]);
});
test("an operator diagnostic on the same line cannot rewrite a different operator",()=>{
  const row="  auto x = number + (elapsed == 0);";
  const err={source:"clang",code:"typecheck_invalid_operands",message:"Invalid operands to binary expression ('std::chrono::milliseconds' and 'int')",range:{start:{line:0,character:row.indexOf("+")}}};
  assert.deepEqual(chronoFixes(uri,[row],err),[]);
  const adjacent="  bool x = (elapsed == 5) || (elapsed == 0);";
  const at=(character:number)=>({...err,range:{start:{line:0,character}}});
  assert.deepEqual(chronoFixes(uri,[adjacent],at(adjacent.indexOf("=="))),[]);
  assert.equal(chronoFixes(uri,[adjacent],at(adjacent.lastIndexOf("==")))[0]?.sredaPreview,
    "  bool x = (elapsed == 5) || (elapsed == std::chrono::milliseconds::zero());");
});
