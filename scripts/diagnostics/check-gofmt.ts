import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { formatDocument } from "../../src/main/format";
import { ToolRegistry } from "../../src/main/tools";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { goCommaFix } from "../../src/shared/go-comma-fix";
import { goSyntaxRules } from "../../src/shared/go-syntax";
import type { Diagnostic } from "../../src/shared/types";
import { editorProbe } from "./editor-probe";

const rows: [string, string, string][] = [
  [
    "literal-comma",
    'var v = []string{\n "чай" // чашка\n}',
    'var v = []string{\n "чай", // чашка\n}',
  ],
  [
    "call-comma",
    'func f(){ println(\n "чай" // чашка\n) }',
    'func f(){ println(\n "чай", // чашка\n) }',
  ],
  ["if-brace", "func f(){ if true\n {} }", "func f(){ if true {} }"],
  ["function-brace", "func f()\n{}", "func f() {}"],
  [
    "else",
    "func f(){ if true {}\n else {} }",
    "func f(){ if true {} else {} }",
  ],
  ["condition", "func f(){ if {} }", "func f(){ if true {} }"],
  ["if-init", "func f(){ if var n=1; n>0 {} }", "func f(){ if n:=1; n>0 {} }"],
  ["import-order", 'var _=1\nimport _ "math"', 'import _ "math"\nvar _=1'],
  ["import-string", "import 42", 'import _ "math"'],
  ["import-missing", "import _", 'import _ "math"'],
  ["embedded-type", "type V struct { (int) }", "type V struct { int }"],
  ["ellipsis-final", "func f(a ...int,b int){}", "func f(b int,a ...int){}"],
  [
    "interface-method-parameters",
    "type T interface { F[A any](A) }",
    "type T[A any] interface { F(A) }",
  ],
  [
    "function-type-parameters",
    "var v func[T any](T)",
    "type Fn[T any] func(T)",
  ],
  ["constraint", "func f[T](v T){}", "func f[T any](v T){}"],
  ["slice-high", "var s = []int{0}[0::1]", "var s = []int{0}[0:1:1]"],
  ["slice-max", "var s = []int{0}[0:1:]", "var s = []int{0}[0:1:1]"],
  ["async-call", "func f(){ go 2 }", "func f(){ go println(2) }"],
  [
    "parenthesized-call",
    "func f(){ defer (println(2)) }",
    "func f(){ defer println(2) }",
  ],
  ["base-digits", "var n=0b", "var n=0b1"],
  ["digit", "var n=0o8", "var n=0o7"],
  ["separator", "var n=3_", "var n=3_000"],
  ["radix-point", "var n=0b1.1", "var n=1.5"],
  ["exponent-digits", "var n=1e", "var n=1e2"],
  ["hex-exponent", "var n=0x1.1", "var n=0x1.1p0"],
  ["exponent-base", "var n=0.1p3", "var n=0.1e3"],
  ["comment-end", "/* notes", "/* notes */"],
  ["rune-end", "var n='a", "var n='a'"],
  ["rune-count", "var n='аб'", 'var n="аб"'],
  ["quoted-string", 'var s="hello', 'var s="hello"'],
  ["raw-string", "var s=`hello", "var s=`hello`"],
  ["escape", 'var s="\\z"', 'var s="\\\\z"'],
  ["escape-range", "var n='\\uD800'", "var n='\\u0410'"],
];
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "gofmt-"));
await fs.writeFile(
  path.join(root, "go.mod"),
  "module example.local/formatcheck\n\ngo 1.23\n",
);
const tools = new ToolRegistry(() => ({
  tools: {},
  locale: "ru",
  theme: "system",
  recent: [],
  fontSize: 14,
}));
const manager = new LanguageManager(
  await inspectWorkspace(root),
  tools,
  () => {},
);
const go = await tools.require("go"),
  formatter = await tools.require("gofmt");
const version = (await execute(go, ["version", formatter], root)).stdout
  .trim()
  .split(/:\s+/)
  .at(-1);
assert.equal(version, "go1.27.4");
const spec = await fs.readFile(
  path.join(path.dirname(path.dirname(go)), "doc/go_spec.html"),
  "utf8",
);
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const verified: Record<
  string,
  { before: string; after: string; url: string; fix: boolean; live: boolean }
> = {};
const liveDir = path.join(root, "editor"),
  liveFile = path.join(liveDir, "sample.go");
await fs.mkdir(liveDir);
await fs.writeFile(liveFile, "package sample\n");
const probe = await editorProbe(root, tools);
try {
  assert.deepEqual(
    rows.map(([id]) => id).sort(),
    goSyntaxRules.map((rule) => rule.id).sort(),
  );
  for (const [id, bad, good] of rows) {
    const dir = path.join(root, id),
      file = path.join(dir, "пример.go");
    await fs.mkdir(dir);
    const program = (src: string) => "package sample\n" + src + "\n";
    const before = program(bad),
      after = program(good);
    async function format(text: string) {
      let issues: Diagnostic[] | undefined;
      const output = await formatDocument(
        file,
        text,
        root,
        tools,
        manager,
        (result) => {
          issues = result;
        },
      );
      assert(issues);
      return { output, issues };
    }
    const rejected = await format(before);
    assert.equal(rejected.output, before);
    const item = rejected.issues.find(
      (issue) => issue.code === id && issue.path === file,
    );
    assert(item, id + ": " + JSON.stringify(rejected.issues));
    const help = diagnosticHelp(item, "ru"),
      english = diagnosticHelp(item, "en");
    assert(
      help?.matched &&
        help.id === "go-syntax/" + id &&
        help.documentation &&
        english?.matched,
    );
    assert(
      spec.includes('id="' + new URL(help.documentation).hash.slice(1) + '"'),
      help.documentation,
    );
    const lines = before.split("\n"),
      row = item.line - 1,
      uri = pathToFileURL(file).href;
    const edit = goCommaFix(uri, row, lines[row], item.message)?.edit.changes[
      uri
    ][0];
    if (id.endsWith("-comma")) {
      assert(edit);
      const pos = edit.range.start.character;
      lines[row] =
        lines[row].slice(0, pos) + edit.newText + lines[row].slice(pos);
      assert.equal(lines.join("\n"), after);
    }
    const fixed = await format(after);
    assert.deepEqual(fixed.issues, []);
    assert.equal((await format(fixed.output)).output, fixed.output);
    await fs.writeFile(file, fixed.output);
    const liveItems = await probe.publish(liveFile, "go", before);
    const liveIssue = liveItems.find(
      (issue) =>
        diagnosticHelp({ ...issue, path: liveFile }, "ru")?.id === help.id,
    );
    if (liveIssue && edit) {
      const actions = await probe.actions(liveFile, liveIssue);
      const change = actions.find(
        (a: any) => a.title === "Insert trailing comma",
      )?.edit.changes[pathToFileURL(liveFile).href]?.[0];
      assert.deepEqual(change, edit);
    }
    const repairedItems = await probe.publish(liveFile, "go", after);
    assert(
      !repairedItems.some(
        (issue) => diagnosticHelp({ ...issue, path: liveFile })?.id === help.id,
      ),
    );
    verified[id] = {
      before: sha(before),
      after: sha(after),
      url: help.documentation,
      fix: !!edit,
      live: !!liveIssue,
    };
  }
  const env = {
    ...(await tools.environment()),
    GOCACHE: path.resolve(".tools/go-cache"),
    GOWORK: "off",
    GOPROXY: "off",
    GOTOOLCHAIN: "local",
  };
  const built = await execute(go, ["build", "./..."], root, { env });
  assert.equal(built.code, 0, built.stderr);
  const inputs: Record<string, string> = {};
  for (const file of [
    "src/shared/go-syntax.ts",
    "src/shared/go-comma-fix.ts",
    "src/main/gofmt-diagnostics.ts",
    "src/main/format.ts",
    "scripts/diagnostics/check-gofmt.ts",
    "src/main/language.ts",
    "scripts/diagnostics/editor-probe.ts",
  ])
    inputs[file] = sha(await fs.readFile(file));
  const serverVersion = (
    await execute(await tools.require("gopls"), ["version"], root)
  ).stdout.trim();
  await fs.writeFile(
    path.join(audit, "gofmt.json"),
    JSON.stringify({ version, serverVersion, inputs, verified }, null, 2) +
      "\n",
  );
  console.log(
    root,
    Object.keys(verified).length,
    "explained and compiled,",
    Object.values(verified).filter((v) => v.live).length,
    "also confirmed live",
  );
} finally {
  manager.close();
  probe.close();
}
