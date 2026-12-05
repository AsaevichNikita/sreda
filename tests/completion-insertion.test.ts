import test from "node:test";
import assert from "node:assert/strict";
import { inGroovyLiteralOrComment, jenkinsCompletionScope, vocabulary } from "../src/renderer/editor-vocabulary";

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
  ["grafana.ini", "ini", "min_tls_version = TLS1.", "3", "TLS1.3"],
  [".clang-tidy", "yaml", "WarningsAsErr", "ors: ''", "WarningsAsErrors"],
]) {
  test(
    file + " preserves existing syntax when completing inside a token",
    () => {
      const header = file === "grafana.ini" && before.startsWith("min_tls") ? "[server]\n" : "";
      const result = vocabulary(
        file,
        language,
        before,
        after,
        header + before + after,
        header.length + before.length,
      );
      assert.ok(result && result.names.includes(choice));
      assert.equal(result.insert?.(choice) ?? choice, choice);
    },
  );
}

test("nested settings use their configuration and ignore comments", () => {
  const choices = (file: string, text: string) => {
    const before = text.split("\n").at(-1)!;
    return vocabulary(file, "ini", before, "", text, text.length);
  };
  assert.ok(choices("inventory.ini", "[web]\nlocalhost ansible_con")?.names.includes("ansible_connection"));
  assert.ok(choices("ansible.cfg", "[defaults]\ninven")?.names.includes("inventory"));
  assert.ok(choices(".gitconfig", "[pull]\nreba")?.names.includes("rebase"));
  assert.ok(choices(".editorconfig", "[*.sh]\nbinary_next_line = tr")?.names.includes("true"));
  assert.ok(choices("stylua.toml", 'indent_type = "Spa')?.names.includes("Spaces"));
  assert.ok(choices("pyproject.toml", "[project]\ndepen")?.names.includes("dependencies"));
  assert.ok(!choices("grafana.ini", "[database]\nhttp_p")?.names.includes("http_port"));
  assert.equal(choices("grafana.ini", "[server]\n; prot"), undefined);
  assert.ok(choices("application.properties", "spring.main.banner-mode cons")?.names.includes("console"));
  assert.equal(choices("network.service", "[Service]\nExecS")?.insert?.("ExecStart"), "ExecStart=");
  assert.ok(choices("nginx.conf", "http {\n  server {\n    lis")?.names.includes("listen"));
  assert.ok(choices("main.tf", "terraform {\n  required_p")?.names.includes("required_providers"));
  assert.ok(choices("build.pkr.hcl", "sour")?.names.includes("source"));
});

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

test("Jenkins completion keeps directives in their enclosing declarative blocks", () => {
  const scope = (text: string) => jenkinsCompletionScope(text, text.length);
  assert.equal(scope("pipeline {\n  stag"), "pipeline");
  assert.equal(scope("pipeline {\n  stages {\n    stag"), "stages");
  assert.equal(scope('pipeline {\n  stages {\n    stage("review } {") {\n      ste'), "stage");
  assert.equal(scope("pipeline {\n  post {\n    success {\n      sh"), "steps");
  assert.equal(scope("pipeline {\n  // stag"), undefined);
  assert.equal(scope("node {\n  stag"), "scripted");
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
