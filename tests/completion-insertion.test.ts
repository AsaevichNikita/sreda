import test from "node:test";
import assert from "node:assert/strict";
import { inGroovyLiteralOrComment, vocabulary } from "../src/renderer/editor-vocabulary";

for (const [file, language, before, after, choice] of [
  ["pom.xml", "xml", "<depend", "encies>", "dependencies"],
  [
    "demo.csproj",
    "xml",
    "<PackageRef",
    'erence Include="X" />',
    "PackageReference",
  ],
  [
    "CMakeLists.txt",
    "plaintext",
    "add_exec",
    "utable(demo main.cpp)",
    "add_executable",
  ],
  ["Makefile", "plaintext", "flags:=$(CXX", "FLAGS)", "CXXFLAGS"],
  [
    "application.properties",
    "plaintext",
    "server.serv",
    "let.context-path=/",
    "server.servlet.context-path",
  ],
  [
    "application.properties",
    "plaintext",
    "server.po",
    "rt:8080",
    "server.port",
  ],
  [
    "application.properties",
    "plaintext",
    "server.po",
    "rt  8080",
    "server.port",
  ],
  [".editorconfig", "plaintext", "indent_st", "yle = space", "indent_style"],
  ["grafana.ini", "ini", "  [auth", ".anonymous]", "auth.anonymous"],
  [".clang-tidy", "yaml", "WarningsAsErr", "ors: ''", "WarningsAsErrors"],
]) {
  test(
    file + " preserves existing syntax when completing inside a token",
    () => {
      const result = vocabulary(
        file,
        language,
        before,
        after,
        before + after,
        before.length,
      );
      assert.ok(result && result.names.includes(choice));
      assert.equal(result.insert?.(choice), choice);
    },
  );
}

test("Kubernetes fallback offers only common headers before the resource schema loads", () => {
  const text = "apiVersion: v1\nkind: ConfigMap\nsp";
  assert.ok(!vocabulary("settings.yml", "yaml", "sp", "", text, text.length)?.names.includes("spec"));
});

test("Groovy completion distinguishes comments and quoted literals from code", () => {
  for (const prefix of ["pipeline {\n  // stag", "pipeline { /* opt", "echo 'stage"]) {
    assert.ok(inGroovyLiteralOrComment(prefix, prefix.length));
  }
  const code = "pipeline {\n  // example\n  stag";
  assert.ok(!inGroovyLiteralOrComment(code, code.length));
});

test("C# fallback respects user-defined Console and explicit qualification", () => {
  const text =
    "class Custom {} class App { void F() { var Console = new Custom(); ";
  const choices = (line: string) =>
    vocabulary(
      "App.cs",
      "csharp",
      line,
      "",
      text + line,
      text.length + line.length,
    )?.names;
  assert.equal(choices("Console.Writ"), undefined);
  assert.equal(choices("other.Console.Writ"), undefined);
  assert.ok(choices("System.Console.Writ")?.includes("WriteLine"));
});

test("Lua library members and Gradle DSL respect their context", () => {
  const go = 'package main\nimport "fmt"\nfunc f() { fmt := 1; fmt.Printl';
  assert.equal(vocabulary("main.go", "go", "fmt.Printl", "", go, go.length), undefined);
  const grouped = 'package main\nimport "fmt"\nfunc f() { var (\n fmt int\n); fmt.Printl';
  assert.equal(vocabulary("main.go", "go", "fmt.Printl", "", grouped, grouped.length), undefined);
  const lua = "local string = 42\nstring.upp";
  assert.equal(
    vocabulary("sample.lua", "lua", "string.upp", "", lua, lua.length),
    undefined,
  );
  for (const [source, line] of [
    ["// depend", "// depend"],
    ["/* a\n  depend", "  depend"],
    ['val example = """\n  depend', "  depend"],
    ['println("depend', 'println("depend'],
  ]) {
    assert.equal(
      vocabulary("build.gradle", "groovy", line, "", source, source.length),
      undefined,
    );
  }
});
