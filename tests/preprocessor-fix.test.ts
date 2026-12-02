import { strict as assert } from "node:assert";
import test from "node:test";
import { preprocessorFix } from "../src/main/preprocessor-fix";

const uri = "file:///src/options.h";
function clang(code: string, line: number, character: number, message = "") {
  return { source: "clang", code, message, range: { start: { line, character } } };
}

test("closing a header name honors the clangd position on the next line and preserves indentation", () => {
  const lines = ["  # include <project/options.h   ", "#define NEXT 1"];
  const issue = clang("expected", 1, 0, "Expected '>'");
  const fix = preprocessorFix(uri, lines, issue);
  assert.ok(fix);
  assert.deepEqual(fix.edit.changes[uri], [{
    range: { start: { line: 0, character: 2 }, end: { line: 0, character: 30 } },
    newText: "# include <project/options.h>",
  }]);
  assert.equal(preprocessorFix(uri, lines, clang("expected", 1, 5, issue.message)), undefined);
  assert.equal(preprocessorFix(uri, lines, clang("expected", 1, 0, "Expected ')'")), undefined);
});

test("preprocessor fixes skip continuations, comments, macro expressions and unrelated code", () => {
  const issue = clang("pp_expects_filename", 0, 9);
  for (const line of ["#include PROJECT_HEADER", "#include path.h // keep", "#include a/*note*/.h",
                      "#include <known.h>", "const char *s = \"#include path.h\";"]) {
    assert.equal(preprocessorFix(uri, [line], issue), undefined, line);
  }
  assert.equal(preprocessorFix(uri, ["#define BODY \\", "#include path.h"], clang(issue.code, 1, 9)), undefined);
  assert.equal(preprocessorFix(uri, ["#include path.h"], { ...issue, source: "custom" }), undefined);
});
