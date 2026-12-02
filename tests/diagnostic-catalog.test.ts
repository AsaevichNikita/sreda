import test from "node:test";
import { springPropertyFix } from "../src/shared/spring-property-fix";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  diagnosticReference,
  isCatalogUrl,
  nativeDiagnosticUrl,
} from "../src/main/diagnostic-catalog";
import { parseDiagnostics } from "../src/main/diagnostics";
import { clangFixTitle } from "../src/shared/cpp-warnings";
import { diagnosticHelp } from "../src/shared/diagnostic-help";
import { ToolRegistry } from "../src/main/tools";
import { LanguageManager } from "../src/main/language";
import { inspectWorkspace } from "../src/main/workspace";
import { dockerfileAdvice } from "../src/shared/dockerfile-diagnostics";
import { fastapiPrefixEdit } from "../src/shared/fastapi-prefix-fix";

test("C/C++ build warnings preserve the controlling flag, related notes and tool boundaries", () => {
  const diagnostics = parseDiagnostics(
    [
      "sample.c:3:8: error: size of array parameter [-Werror=sizeof-array-argument]",
      "    3 | return sizeof(values);",
      "      |        ^",
      "defs.h:2:1: note: 'values' declared here",
      "[2/4] Compiling another target",
      "other.c:1:4: note: unrelated",
      "sample.cpp:4:1: warning: use nullptr [modernize-use-nullptr]",
      "Main.java:3: error: message [-Wsizeof-array-argument]",
    ].join("\n"),
    process.cwd(),
  );
  assert.equal(diagnostics[0].source, "C/C++");
  assert.deepEqual(diagnostics[0].relatedNotes, [
    "defs.h:2:1 — 'values' declared here",
  ]);
  assert.equal(
    diagnosticHelp(diagnostics[0], "en")?.discussion,
    "https://stackoverflow.com/questions/25680014",
  );
  assert.equal(
    diagnostics.find((d) => d.line === 4)?.reference?.code,
    "modernize-use-nullptr",
  );
  assert.equal(diagnostics.at(-1)?.code, undefined);
  assert.equal(
    clangFixTitle("change 'const' to 'constexpr'"),
    "Заменить «const» на «constexpr»",
  );
});

test("Dockerfile codes are isolated from numeric diagnostics of other servers", () => {
  assert.equal(dockerfileAdvice.size, 53);
  const hit = diagnosticHelp({
    source: "dockerfile-utils",
    code: 23,
    path: "Dockerfile",
    message: "Invalid destination",
  });
  assert.match(hit?.explanation ?? "", /каталог назначения/);
  assert.match(hit?.documentation ?? "", /#copy$/);
  assert.notEqual(
    diagnosticHelp({
      source: "Java",
      code: 23,
      path: "Main.java",
      message: "Invalid destination",
    })?.id,
    hit?.id,
  );
});

test("Pydantic field errors retain the project call site and omit rejected values", () => {
  const issues = parseDiagnostics(
    [
      "Traceback (most recent call last):",
      '  File "app.py", line 8, in request',
      '  File ".venv/Lib/site-packages/pydantic/main.py", line 12, in __init__',
      "pydantic_core._pydantic_core.ValidationError: 2 validation errors for Request",
      "port",
      "  Input should be a valid integer [type=int_parsing, input_value='secret-example', input_type=str]",
      "    For further information visit https://errors.pydantic.dev/",
      "name",
      "  Field required [type=missing, input_value={}, input_type=dict]",
    ].join("\n"),
    process.cwd(),
  );
  assert.deepEqual(
    issues.map((i) => i.code),
    ["int_parsing", "missing"],
  );
  assert.ok(
    issues.every(
      (i) =>
        i.line === 8 &&
        i.path === path.resolve("app.py") &&
        i.reference?.provider === "pydantic",
    ),
  );
  assert.ok(issues.every((i) => !i.message.includes("secret-example")));
});

test("a Pydantic usage error keeps its project frame and code when Python adds a name suggestion", () => {
  const issues = parseDiagnostics(
    [
      "Traceback (most recent call last):",
      '  File "models.py", line 5, in <module>',
      '  File "<frozen abc>", line 100, in __new__',
      '  File ".venv/Lib/site-packages/pydantic/main.py", line 640, in model_rebuild',
      "pydantic.errors.PydanticUndefinedAnnotation: name 'Item' is not defined",
      "",
      "For further information visit https://errors.pydantic.dev/2.14/u/undefined-annotation. Did you mean: 'iter'?",
    ].join("\n"),
    process.cwd(),
  );
  assert.equal(issues.length, 1);
  assert.equal(issues[0].path, path.resolve("models.py"));
  assert.equal(issues[0].line, 5);
  assert.equal(issues[0].code, "undefined-annotation");
  const ru = diagnosticHelp(issues[0], "ru");
  const en = diagnosticHelp(issues[0], "en");
  assert.ok(ru?.matched && en?.matched);
  assert.notEqual(ru.explanation, en.explanation);
  assert.equal(ru.documentation, en.documentation);
});

test("diagnostic IDs belong to the emitting tool and links alone are distinct from guidance", () => {
  for (const [source, code, file, provider] of [
    ["clang", "expected_semi_after_expr", "main.cpp", "clang"],
    ["clang-tidy", "bugprone-use-after-move", "main.cpp", "clang-tidy"],
    ["Java", "536871073", "Main.java", "jdt"],
    ["compiler", "UnusedVar", "main.go", "go-types"],
    ["Pyright", "reportArgumentType", "main.py", "pyright"],
    ["Ruff", "B006", "main.py", "ruff"],
    ["Lua Diagnostics.", "undefined-global", "main.lua", "luals"],
    ["shellcheck", "SC2086", "start", "shellcheck"],
    ["CMake", "CMP0175", "CMakeLists.txt", "cmake"],
  ]) {
    const reference = diagnosticReference(source, code, "", file);
    assert.equal(reference?.provider, provider, code);
    assert.ok(isCatalogUrl(reference!.url));
    const help = diagnosticHelp({ message: "", path: file, source, reference });
    assert.equal(
      help?.matched,
      Boolean(reference?.summary || reference?.reason || reference?.action),
    );
  }
  assert.equal(
    diagnosticReference("Pyright", "F401", "", "main.py"),
    undefined,
  );
  assert.equal(
    diagnosticReference("Ruff", "constructor", "", "main.py"),
    undefined,
  );
  assert.equal(diagnosticReference("Ruff", "ZZ9999", "", "main.py"), undefined);
  assert.ok(nativeDiagnosticUrl("https://www.shellcheck.net/wiki/SC2086"));
  assert.equal(
    nativeDiagnosticUrl("https://www.shellcheck.net.example.org/wiki/SC2086"),
    undefined,
  );
  assert.equal(
    nativeDiagnosticUrl("https://www.shellcheck.net@other.example/wiki/SC2086"),
    undefined,
  );
  assert.equal(nativeDiagnosticUrl("file:///tmp/documentation"), undefined);
});

test("FastAPI prefix fixes require an unchanged literal and a traceback from the framework", () => {
  const line = 'router = APIRouter(prefix="/api/")  # public';
  const trace = [
    "Traceback (most recent call last):",
    '  File "main.py", line 4, in <module>',
    "    " + line,
  ];
  const message =
    "AssertionError: A path prefix must not end with '/', as the routes will start with '/'";
  const issue = parseDiagnostics(
    [
      ...trace,
      '  File ".venv/Lib/site-packages/fastapi/routing.py", line 20, in __init__',
      message,
    ].join("\n"),
    process.cwd(),
  )[0];
  assert.equal(issue.source, "FastAPI");
  assert.equal(issue.reportedSourceLine, line);
  const edit = fastapiPrefixEdit(issue, line)!;
  assert.equal(
    line.slice(0, edit.start) + edit.replacement + line.slice(edit.end),
    'router = APIRouter(prefix="/api")  # public',
  );
  assert.equal(
    fastapiPrefixEdit(issue, line.replace("/api/", "/v1/")),
    undefined,
  );
  const dynamic = "router = APIRouter(prefix=get_prefix())";
  assert.equal(
    fastapiPrefixEdit({ ...issue, reportedSourceLine: dynamic }, dynamic),
    undefined,
  );
  assert.equal(
    parseDiagnostics([...trace, message].join("\n"), process.cwd())[0].source,
    undefined,
  );
  assert.deepEqual(
    parseDiagnostics(
      'INFO: 127.0.0.1:3400 - "POST /check HTTP/1.1" 422 Unprocessable Entity',
      process.cwd(),
    ),
    [],
  );
});

test("common C# syntax and flow warnings retain their specific Microsoft Learn guidance", () => {
  const syntax = diagnosticReference(
    "dotnet",
    "CS1002",
    "; expected",
    "Program.cs",
  );
  assert.match(syntax?.url ?? "", /\/misc\/cs1002$/);
  assert.match(syntax?.reason ?? "", /semicolon/i);
  const nullable = diagnosticReference("C#", "CS8602", "", "Program.cs");
  assert.match(nullable?.summary ?? "", /dereference/i);
  assert.match(
    nullable?.url ?? "",
    /nullable-warnings#possible-dereference-of-null$/,
  );
});

test("clang-tidy shows the rule explanation on canonical pages that list aliases first", () => {
  const check = diagnosticReference(
    "clang-tidy",
    "readability-braces-around-statements",
    "",
    "sample.cpp",
  );
  assert.match(check?.summary ?? "", /inside braces/i);
  assert.doesNotMatch(check?.summary ?? "", /alias/i);
});

test("gopls numeric fallback codes resolve to the same Go diagnostic as their stable names", () => {
  const named = diagnosticReference("compiler", "InvalidClear", "", "main.go");
  assert.ok(named?.summary);
  assert.deepEqual(
    diagnosticReference("compiler", "ErrorCode(148)", "", "main.go"),
    named,
  );
  assert.equal(
    diagnosticReference("compiler", "ErrorCode(98765)", "", "main.go"),
    undefined,
  );
});

test("javac preserves the caret and symbol details, Maven retains warning severity", () => {
  const root = path.resolve("пример");
  const log = [
    "Main.java:3: error: cannot find symbol",
    "\tкласс.missing();",
    "\t     ^",
    "  symbol:   method missing()",
    "  location: variable класс of type Main",
    "[WARNING] src/Main.java:[8,12] [rawtypes] found raw type: List",
    "[ERROR] src/Main.java:[9,11] incompatible types: possible lossy conversion",
    "main.cpp:2:4: warning: unrelated message",
  ].join("\n");
  const [symbol, raw, failure, cpp] = parseDiagnostics(log, root);
  assert.equal(symbol.column, 7);
  assert.equal(symbol.relatedNotes?.length, 2);
  assert.equal(raw.path, path.join(root, "src/Main.java"));
  assert.equal(raw.severity, "warning");
  assert.equal(raw.column, 12);
  assert.equal(diagnosticHelp(raw)?.id, "javac/rawtypes");
  assert.equal(failure.severity, "error");
  const [maven] = parseDiagnostics(
    "[WARNING] " +
      (process.platform === "win32" ? "/" : "") +
      path.join(root, "Пример.java").replaceAll("\\", "/") +
      ":[3,11] found raw type: java.util.List",
    root,
  );
  assert.equal(maven.path, path.join(root, "Пример.java"));
  assert.equal(diagnosticHelp(maven)?.id, "javac/rawtypes");
  assert.notEqual(cpp.source, "javac");
  assert.notEqual(
    diagnosticHelp({ ...raw, source: "another tool", code: "rawtypes" })?.id,
    "javac/rawtypes",
  );
});

test("Spring Boot binding repairs match the live scalar, its document and declared type", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-config-"));
  const file = path.join(root, "application.yml");
  const text =
    "server:\r\n  port: 8081\r\n---\r\nserver:\r\n  port: bad # keep\r\n";
  await fs.writeFile(file, text);
  const report = [
    "APPLICATION FAILED TO START",
    "Description:",
    "Failed to bind properties under 'server.port' to java.lang.Integer:",
    '    Value: "bad"',
    "    Origin: URL [file:application.yml] - 5:9",
    "Action:",
    "Update configuration",
  ].join("\n");
  const [issue] = parseDiagnostics(report, root);
  assert.equal(issue.path, file);
  assert.equal(issue.line, 5);
  assert.equal(issue.reference?.propertyDefault, "8080");
  assert.ok(diagnosticHelp(issue)?.documentation?.endsWith(".server.port"));
  const uri = pathToFileURL(file).href;
  const fix = springPropertyFix(issue, text, uri);
  assert.deepEqual(fix?.edit.changes[uri], [
    {
      range: {
        start: { line: 4, character: 8 },
        end: { line: 4, character: 11 },
      },
      newText: "8080",
    },
  ]);
  assert.equal(
    springPropertyFix(issue, text.replace("bad", "8083"), uri),
    undefined,
  );
  assert.equal(
    springPropertyFix(issue, text.replace("  port: bad", "  name: bad"), uri),
    undefined,
  );
  const properties = {
    ...issue,
    path: path.join(root, "custom.properties"),
    line: 2,
  };
  assert.equal(
    springPropertyFix(properties, "message=first\\\nserver.port=bad\n", uri),
    undefined,
  );
  assert.equal(
    springPropertyFix(properties, "# previous\nserver.port: bad\n", uri)?.edit
      .changes[uri][0]?.newText,
    "8080",
  );
  assert.equal(
    parseDiagnostics(
      report.replace("java.lang.Integer", "com.example.CustomPort"),
      root,
    )[0].reference,
    undefined,
  );
  assert.equal(
    parseDiagnostics(" :: Spring Boot :: (v3.4.0)\n" + report, root)[0]
      .reference,
    undefined,
  );
  assert.equal(
    parseDiagnostics(
      report.replace("file:application.yml", "file:../application.yml"),
      root,
    )[0].path,
    "",
  );
  assert.equal(
    parseDiagnostics(
      "org.example.Error: Ambiguous mapping. Cannot map a method",
      root,
    ).length,
    0,
  );
});

test("Spring Boot and Gradle keep the cause and suggested action from a multi-line report", () => {
  const spring = parseDiagnostics(
    [
      "APPLICATION FAILED TO START",
      "***************************",
      "",
      "Description:",
      "Web server failed to start.",
      "Port 8080 was already in use.",
      "",
      "Action:",
      "Configure this application to listen on another port.",
      "[INFO] BUILD FAILURE",
    ].join("\n"),
    process.cwd(),
  ).find((issue) => issue.source === "Spring Boot");
  assert.deepEqual(spring?.nativeAdvice, {
    explanation: "Web server failed to start.\nPort 8080 was already in use.",
    action: "Configure this application to listen on another port.",
  });
  const gradle = parseDiagnostics(
    [
      "FAILURE: Build failed with an exception.",
      "",
      "* What went wrong:",
      "Task 'assembleApp' not found in root project.",
      "",
      "* Try:",
      "> Run gradle tasks to get a list of available tasks.",
      "* Exception is:",
      "at example.Trace(Trace.java:1)",
      "BUILD FAILED in 1s",
    ].join("\n"),
    process.cwd(),
  ).find((issue) => issue.source === "Gradle");
  assert.deepEqual(gradle?.nativeAdvice, {
    explanation: "Task 'assembleApp' not found in root project.",
    action: "> Run gradle tasks to get a list of available tasks.",
  });
});

test("compiler output and framework logs reach documentation by source and code", () => {
  const items = parseDiagnostics(
    [
      "Program.cs(7,14): error CS1996: Cannot await in the body of a lock statement [Test.csproj]",
      "CSC : warning CS2008: No source files specified.",
      "CMake Warning (dev) at CMakeLists.txt:3 (add_custom_command):",
      "  Policy CMP0175 is not set.",
      'ERROR:    Error loading ASGI app. Could not import module "main".',
      "http: superfluous response.WriteHeader call from main.handler (main.go:9)",
      "Caused by: org.springframework.beans.factory.NoUniqueBeanDefinitionException: expected single matching bean",
      "Microsoft.AspNetCore.Routing.Matching.AmbiguousMatchException: The request matched multiple endpoints.",
    ].join("\n"),
    process.cwd(),
  );
  assert.equal(items.length, 7);
  assert.equal(items[0].reference?.code, "CS1996");
  assert.match(items[0].reference?.url ?? "", /microsoft\.com/);
  assert.equal(items[1].source, "dotnet");
  assert.equal(items[2].reference?.code, "CMP0175");
  assert.deepEqual(
    items.slice(3).map((item) => diagnosticHelp(item)?.id),
    [
      "uvicorn-import",
      "go-http-header",
      "spring-bean-ambiguous",
      "aspnet-route-ambiguous",
    ],
  );
  for (const issue of items.slice(3))
    assert.match(
      diagnosticHelp(issue)?.discussion ?? "",
      /^https:\/\/stackoverflow.com\/questions\/\d+$/,
    );
});

test(
  "Ruff respects local rules, UTF-16 offsets and unsaved edits through the IDE",
  { timeout: 30000 },
  async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-ruff-"));
    const file = path.join(root, "sample.py"),
      uri = pathToFileURL(file).href;
    await fs.writeFile(file, "pass\n");
    await fs.writeFile(
      path.join(root, "pyproject.toml"),
      '[tool.ruff.lint]\nselect=["F401","F541"]\n',
    );
    const tools = new ToolRegistry(() => ({
      theme: "system",
      locale: "en",
      fontSize: 14,
      tools: {},
      recent: [],
    }));
    const events: any[] = [];
    const manager = new LanguageManager(
      await inspectWorkspace(root),
      tools,
      (e) => {
        if (e.type === "lsp" && e.method === "textDocument/publishDiagnostics")
          events.push(e.params);
      },
    );
    t.after(() => manager.close());
    const text = 'import os\nx = "🌍"; y = f"constant"\n';
    await manager.notify("textDocument/didOpen", {
      textDocument: { uri, version: 1, languageId: "python", text },
    });
    const until = async (condition: () => boolean) => {
      for (let i = 0; i < 200 && !condition(); i++)
        await new Promise((r) => setTimeout(r, 40));
      assert.ok(condition(), JSON.stringify(events.slice(-2)));
    };
    await until(() =>
      events.at(-1)?.diagnostics.some((d: any) => d.code === "F541"),
    );
    const diag = events.at(-1).diagnostics.find((d: any) => d.code === "F541");
    assert.equal(diag.reference.provider, "ruff");
    assert.equal(diag.range.start.character, text.split("\n")[1].indexOf('f"'));
    const actions = await manager.request("textDocument/codeAction", {
      textDocument: { uri },
      range: diag.range,
      context: { diagnostics: [], only: ["quickfix"] },
    });
    assert.ok(
      actions.some((a: any) =>
        a.edit?.changes?.[uri]?.some(
          (e: any) => e.range.start.character === diag.range.start.character,
        ),
      ),
    );
    await manager.notify("textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: "import os  # noqa: F401\n" }],
    });
    await until(
      () =>
        events.at(-1)?.version === 2 &&
        !events.at(-1).diagnostics.some((d: any) => d.source === "Ruff"),
    );
    assert.equal(await fs.readFile(file, "utf8"), "pass\n");
  },
);
