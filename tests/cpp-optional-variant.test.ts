import test from "node:test";
import assert from "node:assert/strict";
import {optionalVariantFixes,optionalVariant,clangCandidateNote,savedOptionalVariantFixes} from "../src/shared/cpp-optional-variant";
import type {Diagnostic} from "../src/shared/types";

const uri="file:///lab.hpp";
test("variant indexes come from the diagnostic and repeat only matching alternatives",()=>{
  const row="  return std::get<int>(item);";
  const issue={source:"clang",code:"static_assert_requirement_failed",message:"type occurs more than once in type list",
    range:{start:{line:1,character:row.indexOf("get")}},relatedInformation:[
      {message:"In instantiation of template class 'std::__find_detail::__find_exactly_one_checked<int, double, int, int>' requested here"},
      {message:"In instantiation of template class 'std::__find_exactly_one_t<int, double, int, int>' requested here",
        location:{uri:"file:///tools/include/c%2B%2B/v1/variant"}},
    ]};
  const lines=["  std::variant<double,int,int> item(std::in_place_index<2>,42);",row];
  const fixes=optionalVariantFixes(uri,lines,issue);
  assert.deepEqual(fixes.map(i=>i.sredaPreview),[row.replace("<int>","<2>"),row.replace("<int>","<1>")]);
  assert.deepEqual(fixes.map(i=>i.isPreferred),[true,false]);
  issue.relatedInformation[1].location!.uri="file:///tools/include/c%2B%2B/v1/tuple";
  assert.deepEqual(optionalVariantFixes(uri,lines,issue),[]);
});
test("a user-defined reset or an unrelated overload cannot supply evidence for optional",()=>{
  const row="  x.reset(42);",loc={line:1,character:row.indexOf("42")};
  const message="Too many arguments to function call, expected 0, have 1";
  const info={message:"'reset' declared here",location:{uri:"file:///project/optional"}};
  const matched=()=>optionalVariant.sampleAt("typecheck_call_too_many_args",message,[clangCandidateNote(info)!],()=>row,loc.character);
  assert.equal(matched(),undefined);
  info.location.uri="file:///tools/include/c++/v1/optional";
  assert.equal(matched()?.id,"optional-set");
  const issue={source:"clang",code:"typecheck_call_too_many_args",message,relatedInformation:[info],range:{start:loc}};
  assert.deepEqual(optionalVariantFixes(uri,["  std::optional<std::string> x;",row],issue),[]);
});
test("build suggestions reject modified text, changed revision and compound receiver expressions",()=>{
  const row="  bool yes = item.empty();",code="no_member";
  const issue:Diagnostic={path:"lab.hpp",source:"C/C++",severity:"error",code,
    message:"no member named 'empty' in 'std::optional<int>'",line:1,column:row.indexOf("empty")+1,
    reference:{provider:"clang",code,url:"",summary:""},reportedSourceLine:row,buildSourceStamp:10};
  assert.equal(savedOptionalVariantFixes(uri,[row],issue,10)[0]?.sredaPreview,"  bool yes = !item.has_value();");
  assert.deepEqual(savedOptionalVariantFixes(uri,[row],issue,11),[]);
  assert.deepEqual(savedOptionalVariantFixes(uri,[row.replace("item","other")],issue,10),[]);
  const nested=row.replace("item","x.item");
  assert.deepEqual(savedOptionalVariantFixes(uri,[nested],{...issue,column:nested.indexOf("empty")+1,reportedSourceLine:nested},10),[]);
});
