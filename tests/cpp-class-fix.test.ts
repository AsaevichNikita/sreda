import assert from "node:assert/strict";
import test from "node:test";
import { cppClassFix } from "../src/main/cpp-class-fix";
import { diagnosticExample } from "../src/shared/diagnostic-example";

test("the C++ repair removes only the diagnosed declaration keyword", () => {
  const uri = "file:///lab.cpp";
  const request = (lines: string[], name: string, code = "constructor_return_type", message = "") => {
    const line = lines.length - 1;
    const character = lines[line].lastIndexOf(name);
    return cppClassFix(uri, lines, { source: "clang", code, message, range: {
      start: { line, character }, end: { line, character: character + name.length },
    } });
  };
  assert.equal(request(["struct Класс {\tvoid\tКласс() {} };"], "Класс")?.sredaPreview,
    "struct Класс {\tКласс() {} };");
  assert.equal(request(["#define MAKE void Item()"], "Item"), undefined);
  assert.equal(request(["#define MAKE \\", "  void Item()"], "Item"), undefined);
  assert.equal(request(["  TYPE Item()"], "Item"), undefined);
  assert.equal(request(["  void /* note */ Item()"], "Item"), undefined);
  assert.equal(request(["  static Item()"], "Item", "constructor_cannot_be", "Constructor cannot be declared 'virtual'"), undefined);
  assert.equal(request(["  Item() const /* note */ {}"], "const", "invalid_qualified_constructor",
    "'const' qualifier is not allowed on a constructor")?.sredaPreview, "  Item() /* note */ {}");
});

test("C++ examples for shared clang codes require matching context", () => {
  const reference = { provider: "clang", code: "typecheck_nonviable_condition", summary: "", url: "" };
  const diagnostic = { reference, message: "No viable conversion from 'int' to 'Item'" };
  assert.equal(diagnosticExample(diagnostic, "ru"), undefined);
  assert.match(diagnosticExample({ ...diagnostic, relatedNotes: ["Explicit constructor is not a candidate"] }, "ru")!.after, /value\{3\}/);
  assert.equal(diagnosticExample({ ...diagnostic, reference: { ...reference, code: "-Wreturn-mismatch" },
    message: "Non-void function should return a value" }, "en"), undefined);
});
