import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { ProjectService } from "../../src/main/project";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";
import { createLanguageTemplate } from "../../src/main/templates";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { execute } from "../../src/main/process";
import { luaCases, luaOptInCases } from "./lua-editor-cases";
import type { TemplateId, LanguageId } from "../../src/shared/languages";

type Case = [operation: string, before: string, after: string, finding: RegExp];
type Suite = [
  scope: string,
  template: TemplateId,
  language: LanguageId,
  file: string,
  cases: Case[],
];
const dockerCases: [number, string, string][] = [
  [0, "ruN echo ok", "RUN echo ok"],
  [2, "WORKDIR", "WORKDIR /app"],
  [3, "STOPSIGNAL SIGTERM SIGINT", "STOPSIGNAL SIGTERM"],
  [5, "HEALTHCHECK", "HEALTHCHECK CMD true"],
  [6, "ENV ONE", "ENV ONE=example"],
  [9, "HEALTHCHECK NONE other", "HEALTHCHECK NONE"],
  [28, "HEALTHCHECK --retries=x CMD true", "HEALTHCHECK --retries=2 CMD true"],
  [44, "WORKDIR /\u0024{NAME:=missing}", "WORKDIR /app"],
  [47, "COPY --from=-invalid a /app/", "COPY --from=alpine a /app/"],
  [7, "COPY file", "COPY file /app/"],
  [8, "FROM alpine AS", "FROM alpine AS build"],
  [
    10,
    "FROM alpine AS build\nFROM alpine AS build",
    "FROM alpine AS build\nFROM alpine AS release",
  ],
  [11, "RUN echo foo \\\n\n    bar", "RUN echo foo \\\n    bar"],
  [12, "FROM alpine AS 3invalid", "FROM alpine AS build"],
  [13, "HEALTHCHECK --retries=0 CMD true", "HEALTHCHECK --retries=2 CMD true"],
  [
    14,
    "HEALTHCHECK --timeout=1s --timeout=2s CMD true",
    "HEALTHCHECK --timeout=2s CMD true",
  ],
  [
    15,
    "HEALTHCHECK --timeout=abc CMD true",
    "HEALTHCHECK --timeout=2s CMD true",
  ],
  [
    16,
    "HEALTHCHECK --timeout=1ns CMD true",
    "HEALTHCHECK --timeout=1s CMD true",
  ],
  [
    17,
    "HEALTHCHECK --timeout=12 CMD true",
    "HEALTHCHECK --timeout=12s CMD true",
  ],
  [18, "HEALTHCHECK --timeout CMD true", "HEALTHCHECK --timeout=2s CMD true"],
  [
    19,
    "HEALTHCHECK --timeout=3zz CMD true",
    "HEALTHCHECK --timeout=3s CMD true",
  ],
  [22, "FROM alpine XXX build", "FROM alpine AS build"],
  [23, "COPY data1 data2 /destination", "COPY data1 data2 /destination/"],
  [24, "EXPOSE eight", "EXPOSE 80"],
  [25, "EXPOSE 80/other", "EXPOSE 80/tcp"],
  [26, "FROM alpine:", "FROM alpine:latest"],
  [27, "STOPSIGNAL unknown", "STOPSIGNAL SIGTERM"],
  [29, "ONBUILD ONBUILD RUN echo ok", "ONBUILD RUN echo ok"],
  [30, "ONBUILD FROM alpine", "ONBUILD RUN echo ok"],
  [31, "SHELL /bin/sh -c", 'SHELL ["/bin/sh", "-c"]'],
  [32, "SHELL []", 'SHELL ["/bin/sh", "-c"]'],
  [33, "ENV a=1 b", "ENV a=1 b=2"],
  [34, "ENV =empty", "ENV name=value"],
  [35, "ENV name='under", "ENV name='under'"],
  [36, 'ENV name="under', 'ENV name="under"'],
  [37, "CMD echo one\nCMD echo two", "CMD echo two"],
  [39, "ADD --wrong=true src /app/", "ADD src /app/"],
  [40, "COPY --wrong=true src /app/", "COPY src /app/"],
  [41, "FROM --wrong=true alpine", "FROM alpine"],
  [42, "HEALTHCHECK --wrong=true CMD true", "HEALTHCHECK CMD true"],
  [43, "HEALTHCHECK CHECK true", "HEALTHCHECK CMD true"],
  [45, "MAINTAINER Dev", 'LABEL org.opencontainers.image.authors="Dev"'],
  [46, "HEALTHCHECK CMD", "HEALTHCHECK CMD true"],
  [48, "COPY --link=abc x /app/", "COPY --link=true x /app/"],
  [49, "CMD ['echo', 'ok']", 'CMD ["echo", "ok"]'],
  [50, "WORKDIR relative", "WORKDIR /absolute"],
  [51, "FROM \u0024{UNDECLARED}", "FROM alpine"],
];
const tidyCases: [string, string, string][] = [
  ["modernize-use-nullptr", "int* p = 0;", "int* p = nullptr;"],
  [
    "modernize-use-using",
    "typedef unsigned int Count;",
    "using Count = unsigned int;",
  ],
  [
    "modernize-use-override",
    "struct A {virtual void f();}; struct B:A {void f();};",
    "struct A {virtual void f();}; struct B:A {void f() override;};",
  ],
  [
    "modernize-use-equals-default",
    "struct X { X() {} };",
    "struct X { X() = default; };",
  ],
  ["modernize-use-bool-literals", "bool ok = 1;", "bool ok = true;"],
  ["modernize-use-noexcept", "void f() throw();", "void f() noexcept;"],
  [
    "modernize-loop-convert",
    "void f(){int a[8]={}; for(int i=0;i<8;++i){++a[i];}}",
    "void f(){int a[8]={}; for(int& value:a){++value;}}",
  ],
  [
    "readability-braces-around-statements",
    "void f(bool ok){ if(ok) return; }",
    "void f(bool ok){ if(ok) { return; } }",
  ],
  [
    "readability-else-after-return",
    "int f(bool b){ if(b){return 1;} else {return 2;} }",
    "int f(bool b){ if(b){return 1;} return 2; }",
  ],
  [
    "readability-redundant-control-flow",
    "void f(){ int n=0; ++n; return; }",
    "void f(){ int n=0; ++n; }",
  ],
  [
    "readability-redundant-member-init",
    "struct X { X(); }; struct A { X x; A():x(){} };",
    "struct X { X(); }; struct A { X x; A(){} };",
  ],
  [
    "readability-redundant-string-cstr",
    "#include <string>\nvoid f(const std::string& s){std::string copy(s.c_str());}",
    "#include <string>\nvoid f(const std::string& s){std::string copy(s);}",
  ],
  [
    "readability-simplify-boolean-expr",
    "bool f(bool flag){return flag == true;}",
    "bool f(bool flag){return flag;}",
  ],
  [
    "readability-uppercase-literal-suffix",
    "unsigned long n = 3ul;",
    "unsigned long n = 3UL;",
  ],
  ["misc-unused-parameters", "void f(int unused) {}", "void f(int) {}"],
  [
    "performance-for-range-copy",
    "#include <string>\nvoid f(std::string (&a)[3]){ for(const auto s : a){ (void)s.size(); } }",
    "#include <string>\nvoid f(std::string (&a)[3]){ for(const auto& s : a){ (void)s.size(); } }",
  ],
];
const goCases: [string, string, string][] = [
  ["IncompatibleAssign", 'var count int = "five"', "var count int = 5"],
  ["InvalidArrayLen", "var vals [-1]int", "var vals [1]int"],
  [
    "IncomparableMapKey",
    "var index map[[]int]string",
    "var index map[[2]int]string",
  ],
  ["InvalidCap", "var capacity = cap(42)", "var capacity = cap([2]int{})"],
  ["InvalidLen", "var size = len(15)", 'var size = len("15")'],
  [
    "InvalidAppend",
    "var list = append(2, 3)",
    "var list = append([]int{2}, 3)",
  ],
  ["InvalidClear", "func main(){ clear(1) }", "func main(){ clear([]int{1}) }"],
  [
    "InvalidClose",
    "func main(){close(4)}",
    "func main(){close(make(chan int))}",
  ],
  [
    "InvalidDelete",
    "func main(){delete(4, 1)}",
    "func main(){delete(map[int]int{}, 1)}",
  ],
  ["InvalidMake", "var xs = make(int, 3)", "var xs = make([]int, 3)"],
  [
    "SwappedMakeArgs",
    "var xs = make([]int, 4, 2)",
    "var xs = make([]int, 2, 4)",
  ],
  [
    "InvalidReceive",
    "func main(){n := 4; _ = <-n}",
    "func main(){ch := make(chan int,1); ch <- 4; _ = <-ch}",
  ],
  ["InvalidSend", "func run(n int){n <- 1}", "func run(n chan<- int){n <- 1}"],
  [
    "InvalidCond",
    "func run(n int){if n {println(n)}}",
    "func run(n int){if n != 0 {println(n)}}",
  ],
  ["DivByZero", "const ratio = 20 / 0", "const ratio = 20 / 4"],
  ["NumericOverflow", "const n int8 = 200", "const n int16 = 200"],
  [
    "InvalidIndirection",
    "func value(n int) int{return *n}",
    "func value(n *int) int{return *n}",
  ],
  ["InvalidCall", "func run(n int){n()}", "func run(n func()){n()}"],
  [
    "NonIndexableOperand",
    "func run(n int) int{return n[0]}",
    "func run(n []int) int{return n[0]}",
  ],
  [
    "InvalidRangeExpr",
    "func run(flag bool){for range flag {}}",
    "func run(flags []bool){for range flags {}}",
  ],
  [
    "WrongArgCount",
    "func show(n int){}; func main(){show()}",
    "func show(n int){}; func main(){show(1)}",
  ],
  [
    "WrongResultCount",
    "func run() (int,error){return 0}",
    "func run() (int,error){return 0,nil}",
  ],
  [
    "WrongAssignCount",
    "func run(){x,y:=1; println(x,y)}",
    "func run(){x,y:=1,2; println(x,y)}",
  ],
  [
    "MissingReturn",
    "func f(b bool) int{if b{return 1}}",
    "func f(b bool) int{if b{return 1}; return 0}",
  ],
  [
    "NoNewVar",
    "func run(){a:=1; a:=2; println(a)}",
    "func run(){a:=1; a=2; println(a)}",
  ],
  [
    "UndeclaredName",
    "func f() int{return missing}",
    "func f() int{missing:=4; return missing}",
  ],
  [
    "DuplicateCase",
    "func f(n int){switch n{case 1: return; case 1: return}}",
    "func f(n int){switch n{case 1: return; case 2: return}}",
  ],
  [
    "DuplicateDefault",
    "func f(n int){switch n{default: return; default: return}}",
    "func f(n int){switch n{case 1: return; default: return}}",
  ],
  [
    "DuplicateLitKey",
    'var idx=map[string]int{"x":1,"x":2}',
    'var idx=map[string]int{"x":1,"y":2}',
  ],
  [
    "DuplicateLitField",
    "type P struct{X,Y int}; var p=P{X:1,X:2}",
    "type P struct{X,Y int}; var p=P{X:1,Y:2}",
  ],
  [
    "MixedStructLit",
    "type P struct{X,Y int}; var p=P{1,Y:2}",
    "type P struct{X,Y int}; var p=P{X:1,Y:2}",
  ],
  [
    "MissingLitField",
    "type P struct{X int}; var p=P{Y:2}",
    "type P struct{X int}; var p=P{X:2}",
  ],
  [
    "InvalidTypeSwitch",
    "func f(n int){switch n.(type){case int:}}",
    "func f(n any){switch n.(type){case int:}}",
  ],
  [
    "InvalidAssert",
    "func f(n int) int{return n.(int)}",
    "func f(n any) int{return n.(int)}",
  ],
  ["MisplacedBreak", "func main(){break}", "func main(){for {break}}"],
  [
    "MisplacedContinue",
    "func main(){continue}",
    "func main(){for i:=0;i<2;i++ {continue}}",
  ],
  ["UnaddressableOperand", "var p = &42", "var n = 42; var p = &n"],
];
const goProgram = (body: string) =>
  "package main\n" +
  body +
  (body.includes("func main(") ? "\n" : "\nfunc main() {}\n");
const suites: Suite[] = [
  [
    "C",
    "c-cmake",
    "c",
    "src/main.c",
    [
      [
        "return needs a terminator",
        "int main(void) {\n  return 0\n}\n",
        "int main(void) {\n  return 0;\n}\n",
        /expected.*';'/i,
      ],
      [
        "local read before initialization",
        "int main(void){int total; return total+1;}\n",
        "int main(void){int total=0; return total+1;}\n",
        /uninitialized/,
      ],
      [
        "unknown header",
        '#include "missing_sample.h"\nint main(void){return 0;}\n',
        "int main(void){return 0;}\n",
        /file not found/i,
      ],
    ],
  ],
  [
    "C++",
    "cpp-cmake",
    "cpp",
    "src/main.cpp",
    [
      [
        "expression terminator",
        "int main(){int x=1; x++\n}\n",
        "int main(){int x=1; x++;\n}\n",
        /expected.*';'/i,
      ],
      [
        "uninitialized operand",
        "int main(){int a,b=15; return a+b;}\n",
        "int main(){int a=15,b=15; return a+b;}\n",
        /uninitialized/,
      ],
      [
        "copying a unique owner",
        "#include <memory>\nint main(){ auto p=std::make_unique<int>(4); auto q=p; }\n",
        "#include <memory>\nint main(){ auto p=std::make_unique<int>(4); auto q=std::move(p); }\n",
        /deleted.*constructor|copy.*deleted|deleted.*copy/i,
      ],
      ...tidyCases.map(([code, before, after]): Case => [
        code,
        before + "\n",
        after + "\n",
        new RegExp("^" + code + " "),
      ]),
    ],
  ],
  [
    "Java",
    "java-console",
    "java",
    "src/Main.java",
    [
      [
        "statement after return",
        'class Main { static String read(){ return "ok";\n System.out.println("mem"); } }\n',
        'class Main { static String read(){ System.out.println("mem");\n return "ok"; } }\n',
        /unreachable/i,
      ],
      [
        "missing semicolon",
        'class Main { void run(){ System.out.println("x")\n} }\n',
        'class Main { void run(){ System.out.println("x");\n} }\n',
        /insert.*;|expected.*;/i,
      ],
      [
        "unknown type",
        "class Main { ArrayList<String> items; }\n",
        "import java.util.ArrayList;\nclass Main { ArrayList<String> items; }\n",
        /cannot be resolved to a type/i,
      ],
      [
        "public class and file names differ",
        "public class Different {}\n",
        "public class Main {}\n",
        /public type .* must be defined in its own file|public.*should be declared in a file named/i,
      ],
      [
        "unresolved local variable",
        "class Main { int f(){return missing;} }\n",
        "class Main { int f(){int missing=2; return missing;} }\n",
        /missing cannot be resolved/i,
      ],
      [
        "return value type",
        'class Main { int f(){return "ready";} }\n',
        'class Main { String f(){return "ready";} }\n',
        /type mismatch|cannot convert from String to int/i,
      ],
      [
        "unassigned local",
        "class Main { int f(){int count; return count;} }\n",
        "class Main { int f(){int count=0; return count;} }\n",
        /may not have been initialized/i,
      ],
    ],
  ],
  [
    "C#",
    "csharp-console",
    "csharp",
    "Program.cs",
    [
      [
        "unknown type",
        "var builder = new StringBuilder();\n",
        "using System.Text;\nvar builder = new StringBuilder();\n",
        /CS0246/,
      ],
      [
        "incompatible assignment",
        'int number = "ok";\nSystem.Console.WriteLine(number);\n',
        "int number = 10;\nSystem.Console.WriteLine(number);\n",
        /CS0029/,
      ],
    ],
  ],
  [
    "Python",
    "python-console",
    "python",
    "main.py",
    [
      [
        "incompatible operator",
        'value = 1 + "2"\n',
        "value = 1 + 2\n",
        /reportOperatorIssue|not supported for types/i,
      ],
      [
        "local before assignment",
        "count=0\ndef step():\n    count += 1\n",
        "count=0\ndef step():\n    global count\n    count += 1\n",
        /reportUnboundVariable|is unbound/i,
      ],
    ],
  ],
  [
    "Go",
    "go-console",
    "go",
    "main.go",
    [
      [
        "unused import",
        'package main\nimport "fmt"\nfunc main() {}\n',
        'package main\nimport "fmt"\nfunc main(){fmt.Println("ok")}\n',
        /UnusedImport|imported and not used/i,
      ],
      [
        "unused variable",
        "package main\nfunc main(){var count int}\n",
        "package main\nfunc main(){var count int;println(count)}\n",
        /UnusedVar|declared and not used/i,
      ],
      ...goCases.map(([code, before, after]): Case => [
        code,
        goProgram(before),
        goProgram(after),
        new RegExp("^" + code + " "),
      ]),
    ],
  ],
  [
    "Lua",
    "lua-console",
    "lua",
    "main.lua",
    [
      [
        "undeclared global",
        "print(missing_value)\n",
        "local missing_value = 1\nprint(missing_value)\n",
        /undefined-global/i,
      ],
      [
        "unused local",
        "local number = 1\n",
        "local number = 1\nprint(number)\n",
        /unused-local/i,
      ],
      ...luaCases.map(([code, before, after]): Case => [
        code,
        before + "\n",
        after + "\n",
        new RegExp("^" + code + " "),
      ]),
    ],
  ],
  [
    "Lua (opt-in)",
    "lua-console",
    "lua",
    "main.lua",
    luaOptInCases.map(([code, before, after]): Case => [
      code,
      before + "\n",
      after + "\n",
      new RegExp("^" + code + " "),
    ]),
  ],
  [
    "Bash",
    "devops-bash",
    "shell",
    "main.sh",
    [
      [
        "word splitting",
        '#!/usr/bin/env bash\nname="$1"\nprintf "%s" $name\n',
        '#!/usr/bin/env bash\nname="$1"\nprintf "%s" "$name"\n',
        /SC2086/i,
      ],
    ],
  ],
  [
    "Dockerfile",
    "devops-compose",
    "dockerfile",
    "Dockerfile",
    [
      [
        "unknown instruction",
        "FROM alpine\nRUNN echo hello\n",
        "FROM alpine\nRUN echo hello\n",
        /unknown instruction/i,
      ],
      ...dockerCases.map(([code, bad, good]): Case => [
        "Dockerfile " + code,
        "FROM alpine\n" + bad + "\n",
        "FROM alpine\n" + good + "\n",
        new RegExp("^" + code + " "),
      ]),
      [
        "directive casing",
        "# ESCAPE=\\\nFROM alpine\n",
        "# escape=\\\nFROM alpine\n",
        /^1 /,
      ],
      [
        "missing base image",
        "RUN echo ok\n",
        "FROM alpine\nRUN echo ok\n",
        /^20 /,
      ],
      [
        "escape directive",
        "# escape=!\nFROM alpine\n",
        "# escape=\\\nFROM alpine\n",
        /^21 /,
      ],
      [
        "duplicate escape",
        "# escape=\\\n# escape=\\\nFROM alpine\n",
        "# escape=\\\nFROM alpine\n",
        /^52 /,
      ],
    ],
  ],
  [
    "YAML",
    "devops-compose",
    "yaml",
    "settings.yaml",
    [
      [
        "duplicate mapping key",
        "name: web\nname: worker\n",
        "name: web\nrole: worker\n",
        /unique|duplicat/i,
      ],
    ],
  ],
];

const root = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(root, { recursive: true });
const run = await fs.mkdtemp(path.join(root, "editors-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const only = process.argv.slice(2);
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
async function luaInputs() {
  const files = [
    "scripts/diagnostics/check-editors.ts",
    "scripts/diagnostics/lua-editor-cases.ts",
    "src/main/language.ts",
    "src/main/language-spec.ts",
    "src/main/diagnostic-catalog.ts",
    "src/shared/diagnostic-help.ts",
    "resources/diagnostics/luals.json",
  ];
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file, sha(await fs.readFile(file))]),
    ),
  );
}
const receipts: Record<string, any> = only.length
  ? JSON.parse(
      await fs
        .readFile(path.join(root, "editors.json"), "utf8")
        .catch(() => "{}"),
    )
  : {};
for (const [scope, template, language, relative, cases] of suites) {
  const optIn = scope === "Lua (opt-in)";
  if (only.length && !only.includes(scope) && !(optIn && only.includes("Lua")))
    continue;
  const projectRoot = await createLanguageTemplate(
    run,
    optIn ? "lua-strict" : language,
    template,
  );
  if (optIn) {
    const statuses = Object.fromEntries(
      luaOptInCases.map(([id]) => [id, "Opened"]),
    );
    await fs.writeFile(
      path.join(projectRoot, ".luarc.json"),
      JSON.stringify({
        "diagnostics.neededFileStatus": statuses,
        "nameStyle.config": { local_name_style: "snake_case" },
        "spell.dict": ["receive"],
      }),
    );
  }
  if (language === "lua") {
    await fs.mkdir(path.join(projectRoot, "pkg"));
    await fs.writeFile(
      path.join(projectRoot, "pkg", "sample.lua"),
      "return { name = 'sample' }\n",
    );
  }
  if (language === "cpp") {
    await fs.writeFile(
      path.join(projectRoot, ".clang-tidy"),
      "Checks: '-*," + tidyCases.map(([id]) => id).join(",") + "'\n",
    );
  }
  const workspace = await inspectWorkspace(projectRoot);
  const project = new ProjectService(workspace, tools, () => {});
  const file = path.join(projectRoot, relative),
    uri = pathToFileURL(file).href;
  const events: any[] = [];
  const manager = new LanguageManager(workspace, tools, (event) => {
    if (
      event.type === "lsp" &&
      event.method === "textDocument/publishDiagnostics" &&
      path.relative(file, fileURLToPath(event.params.uri)) === ""
    )
      events.push(event.params);
  });
  const verified: Record<string, string> = {},
    skipped: Record<string, string> = {};
  const luaProofs: Record<string, object> = {};
  const inputs = language === "lua" ? await luaInputs() : undefined;
  const latest = async (condition: (d: any[]) => boolean, version: number) => {
    const deadline =
      Date.now() +
      (language === "java" || language === "csharp"
        ? 30000
        : language === "dockerfile"
          ? 3000
          : 10000);
    while (Date.now() < deadline) {
      const e = events.at(-1);
      if (
        e &&
        (e.version === version || (language !== "lua" && e.version == null)) &&
        (language !== "lua" ||
          e.diagnostics.some((i: any) => i.range.start.line === 0)) &&
        condition(e.diagnostics)
      )
        return e.diagnostics;
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  try {
    if (workspace.buildSystem !== "none") await project.configure();
    if (language === "csharp") await project.build(workspace.targets[0].name);
    let version = 0;
    for (const [name, initial, correction, finding] of cases) {
      // LuaLS publishes a versionless clear when the whole file becomes clean.
      // An unrelated first-line finding makes both tested revisions identifiable.
      const marker =
        language !== "lua"
          ? ""
          : name === "undeclared global"
            ? "do local audit_unused = 1 end\n"
            : "do local _ = SredaAuditUndeclared end\n";
      const before = marker + initial,
        after = marker + correction;
      events.length = 0;
      if (!version) {
        await fs.writeFile(file, before);
        await manager.notify("textDocument/didOpen", {
          textDocument: {
            uri,
            languageId: language,
            version: ++version,
            text: before,
          },
        });
      } else
        await manager.notify("textDocument/didChange", {
          textDocument: { uri, version: ++version },
          contentChanges: [{ text: before }],
        });
      const matches = (i: any) =>
        (language !== "lua" || i.range.start.line > 0) &&
        finding.test(String(i.reference?.code ?? i.code) + " " + i.message);
      const issues = await latest((ds) => ds.some(matches), version);
      const issue = issues?.find(matches);
      const help =
        issue &&
        diagnosticHelp({
          ...issue,
          path: file,
          content: before,
          line: issue.range.start.line + 1,
        });
      if (
        language === "lua" &&
        issue &&
        (!issue.reference ||
          issue.reference.provider !== "luals" ||
          issue.reference.url !==
            "https://luals.github.io/wiki/diagnostics/#" + issue.code ||
          !issue.reference.summary ||
          !issue.range ||
          issue.range.start.line >= before.split("\n").length)
      ) {
        skipped[name] = "Missing LuaLS source reference or buffer range";
        continue;
      }
      if (!issue || !help?.matched) {
        skipped[name] = issue
          ? "No explanatory guidance for " + issue.message
          : "Expected diagnostic not observed: " +
            JSON.stringify(
              events
                .slice(-2)
                .map((e) => [
                  e.version,
                  e.diagnostics.map((d: any) => [d.source, d.code, d.message]),
                ]),
            );
        continue;
      }
      events.length = 0;
      await manager.notify("textDocument/didChange", {
        textDocument: { uri, version: ++version },
        contentChanges: [{ text: after }],
      });
      if (await latest((ds) => !ds.some(matches), version)) {
        verified[
          String(issue.source) +
            "/" +
            (issue.reference?.code ?? issue.code ?? help.id)
        ] = name;
        if (language === "lua")
          luaProofs[issue.code] = {
            before: sha(before),
            after: sha(after),
            url: issue.reference.url,
            line: issue.range.start.line + 1,
            beforeVersion: version - 1,
            afterVersion: version,
          };
      } else skipped[name] = "Diagnostic persisted after correction";
    }
  } finally {
    manager.close();
    await project.stop();
  }
  receipts[scope] = { verified, skipped };
  if (language === "lua") {
    const server = await tools.require("lua-language-server");
    if (JSON.stringify(inputs) !== JSON.stringify(await luaInputs()))
      throw new Error("Lua inputs changed during verification");
    receipts[scope].native = {
      version: (
        await execute(server, ["--version"], projectRoot)
      ).stdout.trim(),
      inputs,
      pairs: luaProofs,
    };
  }
  console.log(
    scope,
    Object.keys(verified).length,
    "verified",
    JSON.stringify(skipped),
  );
  await fs.writeFile(
    path.join(root, "editors.json"),
    JSON.stringify(receipts, null, 2) + "\n",
  );
}
