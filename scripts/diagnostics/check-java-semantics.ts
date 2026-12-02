import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LanguageManager } from "../../src/main/language";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import {
  diagnosticHelp,
  documentationUrls,
} from "../../src/shared/diagnostic-help";
import { javaSemanticHelp } from "../../src/shared/java-semantic-help";

const cases: [string, string, string, string][] = [
  [
    "16777373",
    "abstract class Item {}",
    "Item read(){return new Item();}",
    "class Actual extends Item {} Item read(){return new Actual();}",
  ],
  [
    "16777529",
    "final class Item {}",
    "class Child extends Item {}",
    "class Child { Item value; }",
  ],
  [
    "67109265",
    "class Item { final void f(){} }",
    "class Child extends Item { void f(){} }",
    "class Child extends Item { void other(){} }",
  ],
  ["134217865", "", "Main(){this();}", "Main(){}"],
  [
    "16777384",
    "",
    "void read(){throw new java.io.IOException();}",
    "void read() throws java.io.IOException {throw new java.io.IOException();}",
  ],
  [
    "536870970",
    "",
    "int n(){final int v=1; v=2;return v;}",
    "int n(){int v=1; v=2;return v;}",
  ],
  ["16778720", "", "void f(){var value=null;}", "void f(){String value=null;}"],
  [
    "603979884",
    "",
    "int f(boolean ok){if(ok)return 1;}",
    "int f(boolean ok){if(ok)return 1;return 0;}",
  ],
  [
    "67109498",
    "",
    "@Override public void absent(){}",
    "public void absent(){}",
  ],
  [
    "67109264",
    "interface Item { int read(); }",
    "class Child implements Item {}",
    "class Child implements Item {public int read(){return 1;}}",
  ],
  [
    "33554602",
    "",
    "int f(int n){switch(n){case 1:return 1;case 1:return 2;default:return 0;}}",
    "int f(int n){switch(n){case 1:return 1;case 2:return 2;default:return 0;}}",
  ],
  ["536871112", "", "static Main f(){return this;}", "Main f(){return this;}"],
];
const extraCases: [string, string, string, string][] = JSON.parse(
  await fs.readFile("scripts/diagnostics/java-semantic-cases.json", "utf8"),
);
cases.push(...extraCases);
assert.equal(new Set(cases.map((c) => c[0])).size, cases.length);
assert.deepEqual(
  new Set(cases.map((c) => c[0])),
  new Set(Object.keys(javaSemanticHelp)),
);
const rootAudit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(rootAudit, { recursive: true });
const root = await fs.mkdtemp(path.join(rootAudit, "java-semantics-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const file = path.join(root, "src", "Main.java"),
  uri = pathToFileURL(file).href,
  build = path.join(root, "classes");
await fs.mkdir(path.dirname(file));
await fs.mkdir(build);
await fs.writeFile(file, "class Main {}\n");
const javac = await tools.require("javac"),
  env = await tools.environment();
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/jdt.json", "utf8"),
);
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const compilerJar = path.join(
  await tools.localDirectory(),
  "jdtls",
  "plugins",
  "org.eclipse.jdt.core.compiler.batch_" + catalog.version + ".jar",
);
const compilerSha = sha(await fs.readFile(compilerJar));
const javacVersion = (
  await execute(javac, ["-version"], root, { env })
).stdout.trim();
assert.match(javacVersion, /^javac 21\./);
const inputs = [
  "scripts/diagnostics/check-java-semantics.ts",
  "scripts/diagnostics/java-semantic-cases.json",
  "src/main/language.ts",
  "src/main/language-spec.ts",
  "src/main/diagnostic-catalog.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/java-semantic-help.ts",
  "resources/diagnostics/jdt.json",
  "src/renderer/quick-fixes.ts",
  "src/renderer/App.tsx",
];
const fingerprint = async () =>
  Object.fromEntries(
    await Promise.all(inputs.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
const initial = await fingerprint();
const events: any[] = [];
const manager = new LanguageManager(
  await inspectWorkspace(root),
  tools,
  (e) => {
    if (
      e.type === "lsp" &&
      e.method === "textDocument/publishDiagnostics" &&
      path.relative(file, fileURLToPath(e.params.uri)) === ""
    )
      events.push(e.params);
  },
);
let revision = 0;
// JDT sometimes omits the document version. Its unused-local warning identifies the exact buffer.
async function publish(source: string) {
  const version = ++revision,
    marker = "sredaRevision" + version;
  const text = source.replace(
    "// revision marker",
    "void revision(){ int " + marker + " = 0; }",
  );
  assert.notEqual(text, source);
  events.length = 0;
  await fs.writeFile(file, text);
  if (version === 1)
    await manager.notify("textDocument/didOpen", {
      textDocument: { uri, version, languageId: "java", text },
    });
  else
    await manager.notify("textDocument/didChange", {
      textDocument: { uri, version },
      contentChanges: [{ text }],
    });
  const until = Date.now() + 40000;
  while (Date.now() < until) {
    const event = events.find(
      (e) =>
        (e.version == null || e.version === version) &&
        e.diagnostics.some(
          (d: any) => d.severity === 2 && d.message.includes(marker),
        ),
    );
    if (event) return { text, items: event.diagnostics as any[], marker };
    await new Promise((done) => setTimeout(done, 60));
  }
  throw new Error(
    "No JDT diagnostics identified " +
      marker +
      "; latest: " +
      JSON.stringify(
        events.at(-1)?.diagnostics?.map((d: any) => [d.code, d.message]),
      ).slice(0, 500),
  );
}
const compile = (output = build) =>
  execute(
    javac,
    ["-encoding", "UTF-8", "--release", "21", "-proc:none", "-d", output, file],
    root,
    { env },
  );
type Position = { line: number; character: number };
type Edit = { range: { start: Position; end: Position }; newText: string };
function applyNativeEdit(workspaceEdit: any, src: string) {
  const groups = [
    ...Object.entries(workspaceEdit.changes ?? {}).map(([uri, edits]) => ({
      textDocument: { uri },
      edits,
    })),
    ...(workspaceEdit.documentChanges ?? []),
  ];
  if (
    !groups.length ||
    groups.some(
      (group) =>
        !group.textDocument ||
        path.relative(file, fileURLToPath(group.textDocument.uri)) !== "" ||
        !Array.isArray(group.edits),
    )
  )
    return;
  const lines = src.split("\n"),
    starts = [0];
  for (const line of lines) starts.push(starts.at(-1)! + line.length + 1);
  function index(p: Position) {
    if (
      p.line < 0 ||
      p.line >= lines.length ||
      p.character < 0 ||
      p.character > lines[p.line].length
    )
      throw new Error("Invalid JDT edit range");
    return starts[p.line] + p.character;
  }
  const edits = groups
    .flatMap((group) =>
      (group.edits as Edit[]).map((e) => ({
        a: index(e.range.start),
        b: index(e.range.end),
        text: e.newText,
      })),
    )
    .sort((l, r) => r.a - l.a || r.b - l.b);
  let last = src.length;
  for (const e of edits) {
    if (e.b > last || e.b < e.a) return;
    src = src.slice(0, e.a) + e.text + src.slice(e.b);
    last = e.a;
  }
  return src;
}
const only = process.argv.slice(2),
  verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
try {
  for (const [code, context, bad, good] of cases.filter(
    (c) => !only.length || only.includes(c[0]),
  )) {
    try {
      const wrap = (s: string) =>
        "class Main {\n " +
        context +
        "\n " +
        s +
        "\n}\nclass SredaFrame { // revision marker\n}\n";
      const before = await publish(wrap(bad));
      const issue = before.items.find(
        (d) =>
          String(d.code) === code &&
          d.severity === 1 &&
          d.range.start.line === 2,
      );
      assert(issue, "JDT code absent at expected line");
      assert.equal(issue.reference?.url, catalog.entries[code].url);
      assert.notEqual((await compile()).code, 0);
      const ru = diagnosticHelp({
          ...issue,
          path: file,
          content: before.text,
          line: 3,
        }),
        en = diagnosticHelp(
          { ...issue, path: file, content: before.text, line: 3 },
          "en",
        );
      assert(
        ru?.matched &&
          en?.matched &&
          ru.explanation !== en.explanation &&
          ru.documentation &&
          documentationUrls.has(ru.documentation),
        "Missing localized guidance",
      );
      assert.equal(ru.documentation, javaSemanticHelp[code].url);
      const actions = await manager.request("textDocument/codeAction", {
        textDocument: { uri },
        range: issue.range,
        context: { diagnostics: [issue], only: ["quickfix"] },
      });
      // Resolve while the server still holds the original buffer.
      const choices: { title: string; text: string }[] = [];
      for (const action of actions ?? []) {
        if (!action.edit && !action.data) continue;
        const resolved = action.edit
          ? action
          : await manager.request("codeAction/resolve", { uri, item: action });
        if (!resolved?.edit) continue;
        const candidate = applyNativeEdit(resolved.edit, before.text);
        if (candidate && candidate !== before.text)
          choices.push({ title: action.title, text: candidate });
      }
      let native: string | undefined,
        after = wrap(good);
      for (const choice of choices) {
        const markerLine = "void revision(){ int " + before.marker + " = 0; }";
        const candidate = choice.text.replace(markerLine, "// revision marker");
        if (!candidate.includes("// revision marker")) continue;
        const updated = await publish(candidate);
        if (
          !updated.items.some((d) => d.severity === 1) &&
          (await compile()).code === 0
        ) {
          native = choice.title;
          after = candidate;
          break;
        }
      }
      // Repeat with a fresh buffer marker for both manual and native corrections.
      const final = await publish(after);
      assert(
        !final.items.some((d) => d.severity === 1 || String(d.code) === code),
      );
      const cleanOutput = await fs.mkdtemp(path.join(build, "final-"));
      assert.equal((await compile(cleanOutput)).code, 0);
      const bytecode = await fs.readFile(path.join(cleanOutput, "Main.class"));
      assert.equal(bytecode.readUInt32BE(0), 0xcafebabe);
      verified[code] = {
        before: sha(wrap(bad)),
        after: sha(after),
        bytecode: sha(bytecode),
        url: ru.documentation,
        source: issue.reference.url,
        line: issue.range.start.line + 1,
        discussion: ru.discussion,
        fix: native ?? null,
      };
      console.log(code, native ?? "manual correction verified");
    } catch (e) {
      skipped[code] = String(e);
      console.log(code, skipped[code]);
    }
  }
} finally {
  manager.close();
}
assert.deepEqual(await fingerprint(), initial);
if (!only.length)
  await fs.writeFile(
    path.join(rootAudit, "java-semantics.json"),
    JSON.stringify(
      {
        version: catalog.version,
        compilerSha,
        javacVersion,
        inputs: initial,
        verified,
        skipped,
      },
      null,
      2,
    ) + "\n",
  );
console.log(
  Object.keys(verified).length,
  "verified,",
  Object.keys(skipped).length,
  "unconfirmed",
);
if (Object.keys(skipped).length) process.exitCode = 1;
