import assert from "node:assert/strict";
import test from "node:test";
import { cppBindingFix } from "../src/main/cpp-binding-fix";

function fix(lines:string[], row:number, expected:number, actual:number) {
  const character = lines[row].indexOf("[");
  return cppBindingFix("file:///lab.cpp",lines,{
    code:"decomp_decl_wrong_number_bindings",source:"clang",
    message:"Type 'Point' binds to "+expected+" elements, but "+actual+" names were provided",
    range:{start:{line:row,character},end:{line:row,character:character+1}},
  });
}

test("choose a fresh binding name when element2 already exists",()=>{
  const source = ["int element2 = 42;", "auto [x] = point;"];
  assert.equal(fix(source,1,2,1)?.sredaPreview,"auto [x, element3] = point;");
});

test("keep excess names that still occur in user code",()=>{
  assert.equal(fix(["auto [x,y,z] = point;","print(z);"],0,2,3),undefined);
  assert.equal(fix(["auto [x,y,z] = point; print(z);"],0,2,3),undefined);
});

test("preserve comments and macro continuations inside binding declarations",()=>{
  assert.equal(fix(["auto [x, /* keep */ y] = point;"],0,3,2),undefined);
  assert.equal(fix(["#define NAMES \\","auto [x,y] = point;"],1,3,2),undefined);
});
