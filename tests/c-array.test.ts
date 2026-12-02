import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cArrayFix } from "../src/main/c-array-fix";
import { arrayExample } from "../src/shared/c-array";

test("array repairs respect diagnostic ranges, compound expressions and macro boundaries", () => {
  function fix(row: string, token: string, code: string, message = "") {
    const character = row.lastIndexOf(token);
    return cArrayFix("file:///data.c", [row], { code, message, source: "clang",
      range: { start: { line: 0, character }, end: { line: 0, character: character + token.length } } });
  }
  assert.equal(fix("int data[ -7 ]; // keep", "-7", "decl_negative_array_size")?.sredaPreview, "int data[ 7 ]; // keep");
  assert.equal(fix("int data[-7 + offset];", "-7", "decl_negative_array_size"), undefined);
  assert.equal(fix("#define DECL int data[-7]", "-7", "decl_negative_array_size"), undefined);
  assert.equal(fix("int data[1][1]={{2,4}};", "4", "excess_initializers", "Excess elements in array initializer"), undefined);
  assert.equal(fix("int f(){return data[1.2 + off];}", "[", "typecheck_subscript_not_integer"), undefined);
  assert.equal(fix("struct F { unsigned choice : 0 * count; };", "choice", "bitfield_has_zero_width"), undefined);
});

test("shared clang diagnostics only show array or bit-field examples for matching expressions", () => {
  const show = (code: string, message: string, content: string, needle: string) => arrayExample({
    path: "test.cpp", message, content, line: 1, column: content.indexOf(needle) + 1,
    reference: { provider: "clang", code, summary: message, url: "" },
  }, "en");
  assert.equal(show("typecheck_decl_incomplete_type", "Variable has incomplete type 'Node'", "struct Node; Node n;", "n;"), undefined);
  assert.equal(show("typecheck_address_of", "Cannot take the address of an rvalue", "auto x = &3;", "&"), undefined);
  assert.equal(show("sizeof_alignof_incomplete_or_sizeless_type", "Invalid application of 'sizeof' to an incomplete type 'void'", "sizeof(void);", "void"), undefined);
  assert.equal(show("func_returning_array_function", "Function cannot return function type 'int()'", "int f()();", "("), undefined);
});
