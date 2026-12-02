import test from "node:test";
import assert from "node:assert/strict";
import {cppRuntimeDiagnostic} from "../src/shared/cpp-runtime";
const message="libc++abi: terminating due to uncaught exception of type std::__1::bad_function_call: std::bad_function_call";
test("uncaught exceptions require a matching failure and final stderr report",()=>{
  assert.equal(cppRuntimeDiagnostic(message,3,null)?.code,"function");
  assert.equal(cppRuntimeDiagnostic(message,null,"SIGABRT")?.code,"function");
  assert.equal(cppRuntimeDiagnostic(message,0,null),undefined);
  assert.equal(cppRuntimeDiagnostic(message,null,"SIGTERM"),undefined);
  assert.equal(cppRuntimeDiagnostic(message+"\ncontinuing",3,null),undefined);
  assert.equal(cppRuntimeDiagnostic("std::bad_function_call",3,null),undefined);
  assert.equal(cppRuntimeDiagnostic("",3221226505,null),undefined);
});
test("libstdc++ terminate and what form a pair and distinguish two numeric conversion failures",()=>{
  const gnu=(type:string,what:string)=>"previous output\nterminate called after throwing an instance of 'std::"+type+"'\n  what():  "+what+"\n";
  assert.equal(cppRuntimeDiagnostic(gnu("invalid_argument","stoi"),null,"SIGABRT")?.code,"intParse");
  assert.equal(cppRuntimeDiagnostic(gnu("out_of_range","stoi"),null,"SIGABRT")?.code,"intRange");
  assert.equal(cppRuntimeDiagnostic(gnu("invalid_argument","a message from my class"),null,"SIGABRT"),undefined);
});
