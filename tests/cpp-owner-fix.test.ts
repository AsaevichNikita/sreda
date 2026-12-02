import assert from "node:assert/strict";
import test from "node:test";
import { cppOwnerFix } from "../src/main/cpp-owner-fix";

function at(lines:string[], token:string, code:string, message:string) {
  const line=lines.length-1, character=lines[line].indexOf(token);
  assert.ok(character>=0);
  return cppOwnerFix("file:///example.cpp",lines,{source:"clang",code,message,
    range:{start:{line,character},end:{line,character:character+token.length}}});
}

test("first-element access requires a local array with a known positive length and intact ownership",()=>{
  const message="Indirection requires pointer operand ('unique_ptr<int[]>' invalid)";
  for (const allocation of ["0","size"]) {
    assert.equal(at(["auto data = std::make_unique<int[]>("+allocation+");","return *data;"],"*",
      "typecheck_indirection_requires_pointer",message),undefined);
  }
  for (const mutation of ["data.reset();","consume(std::move(data));","auto& alias = data;","change(data);"]) {
    assert.equal(at(["auto data = std::make_unique<int[]>(3);",mutation,"return *data;"],"*",
      "typecheck_indirection_requires_pointer",message),undefined);
  }
});

test("do not borrow from a temporary or suggest ownership edits between unrelated element types",()=>{
  assert.equal(at(["int* raw = std::make_unique<int>(5);"],"raw","typecheck_nonviable_condition",
    "No viable conversion from 'unique_ptr<int>' to 'int *'"),undefined);
  assert.equal(at(["auto owner = std::make_shared<int>(42);","double* raw = owner;"],"raw","typecheck_nonviable_condition",
    "No viable conversion from 'shared_ptr<int>' to 'double *'"),undefined);
  assert.equal(at(["auto owner = std::make_shared<int>(42);","std::weak_ptr<double> view(owner.get());"],"view",
    "ovl_no_viable_function_in_init","No matching constructor for initialization of 'std::weak_ptr<double>'"),undefined);
  assert.equal(at(["auto old = std::make_shared<int>(42);","auto next = std::make_shared<double>(2);","old.reset(next);"],"old",
    "ovl_no_viable_member_function_in_call","No matching member function for call to 'reset'"),undefined);
});

test("dropping a shared owner is offered only when the release result is discarded",()=>{
  assert.equal(at(["return ptr.release();"],"release","no_member","No member named 'release' in 'std::shared_ptr<int>'"),undefined);
});
