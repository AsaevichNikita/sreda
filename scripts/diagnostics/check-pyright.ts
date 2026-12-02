import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { diagnosticExample } from "../../src/shared/diagnostic-example";
import examples from "../../src/shared/pyright-examples.json";
import { editorProbe } from "./editor-probe";
import cases from "./pyright-cases.json";
import catalog from "../../resources/diagnostics/pyright.json";

const require = createRequire(import.meta.url);
const version = require("pyright/package.json").version;
assert.equal(version, "1.1.414");
const sha = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");
const files = [
  "scripts/diagnostics/check-pyright.ts",
  "scripts/diagnostics/pyright-cases.json",
  "scripts/diagnostics/editor-probe.ts",
  "src/main/language.ts",
  "src/main/language-spec.ts",
  "src/main/diagnostic-catalog.ts",
  "src/main/python-fixes.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/diagnostic-example.ts",
  "src/shared/pyright-examples.json",
  "src/renderer/DiagnosticExplanation.tsx",
  "src/renderer/App.tsx",
  "resources/diagnostics/pyright.json",
];
const fingerprint = async () =>
  Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
const inputs = await fingerprint();
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "pyright-editor-"));
await fs.writeFile(
  path.join(root, "pom.xml"),
  "<project><modelVersion>4.0.0</modelVersion><groupId>local</groupId><artifactId>mixed</artifactId><version>1</version></project>",
);
const tools = new ToolRegistry(() => ({
  tools: {},
  locale: "ru",
  theme: "system",
  fontSize: 14,
  recent: [],
}));
const python = await tools.require("python");
const interpreter = (await execute(python, ["--version"], root)).stdout.trim();
const probe = await editorProbe(root, tools, "Pyright");
const only = process.argv.slice(2);
const verified: Record<string, unknown> = {},
  skipped: Record<string, string> = {};
function applySingleEdit(file: string, input: string, action: any) {
  const changes = Object.entries(action.edit?.changes ?? {});
  if (
    changes.length !== 1 ||
    action.edit?.documentChanges?.length ||
    action.command ||
    action.disabled
  )
    return;
  const [uri, edits] = changes[0];
  if (
    path.relative(file, fileURLToPath(uri)) ||
    !Array.isArray(edits) ||
    edits.length !== 1
  )
    return;
  const { range, newText } = edits[0];
  const lines = input.split("\n");
  const offset = (p: { line: number; character: number }) => {
    assert.ok(
      p.line >= 0 &&
        p.line < lines.length &&
        p.character >= 0 &&
        p.character <= lines[p.line].length,
    );
    return (
      lines.slice(0, p.line).reduce((n, line) => n + line.length + 1, 0) +
      p.character
    );
  };
  return (
    input.slice(0, offset(range.start)) +
    newText +
    input.slice(offset(range.end))
  );
}
const runtime = [
  "import runpy, sys",
  "from pathlib import Path",
  "sys.path.insert(0, str(Path(sys.argv[1]).parent))",
  "scope = runpy.run_path(sys.argv[1])",
  "def run_immediate(coroutine):",
  "    try: coroutine.send(None)",
  "    except StopIteration as done: return done.value",
  "    finally: coroutine.close()",
  "    raise AssertionError('Test coroutine suspended')",
  "scope['run_immediate'] = run_immediate",
  "def raises(expected, function, *args):",
  "    try: function(*args)",
  "    except expected: return True",
  "    return False",
  "scope['raises'] = raises",
  "assert eval(sys.argv[2], scope)",
  "print('verified')",
].join("\n");
try {
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(examples).sort());
  for (const [rule, test] of Object.entries(cases)) {
    if (only.length && !only.includes(rule)) continue;
    const file = path.join(root, rule + ".py");
    try {
      const { before: bad, after: fixed } =
        examples[rule as keyof typeof examples];
      assert.notEqual(bad, fixed);
      await fs.writeFile(file, fixed + "\n");
      let mode = "basic",
        prefix = "";
      const target = (d: any) =>
        d.source?.toLowerCase() === "pyright" && d.code === rule;
      let items = await probe.publish(file, "python", bad + "\n");
      if (!items.some(target)) {
        mode = "opt-in";
        prefix = "# pyright: " + rule + "=warning\n";
        items = await probe.publish(file, "python", prefix + bad + "\n");
      }
      const issue = items.find(target);
      assert.ok(
        issue,
        "Expected " +
          rule +
          ", got " +
          JSON.stringify(items.map((i) => [i.code, i.message])),
      );
      const before = prefix + bad + "\n",
        after = prefix + fixed + "\n";
      assert.equal(issue.reference?.provider, "pyright");
      const source = catalog.entries[rule as keyof typeof catalog.entries].url;
      assert.equal(issue.reference.url, source);
      const line = issue.range.start.line + 1;
      assert.ok(line > (prefix ? 1 : 0) && line <= before.split("\n").length);
      const context = { ...issue, path: file, line, content: before };
      const ru = diagnosticHelp(context, "ru"),
        en = diagnosticHelp(context, "en");
      assert.ok(
        ru?.matched &&
          en?.matched &&
          ru.documentation &&
          (ru.explanation || ru.sourceExcerpt),
      );
      for (const locale of ["ru", "en"] as const) {
        const sample = diagnosticExample(context, locale);
        assert.ok(
          sample?.explanation &&
            (locale === "en" || /[а-яё]/i.test(sample.explanation)),
        );
        assert.equal(sample.before, bad);
        assert.equal(sample.after, fixed);
      }
      let applied: string | undefined,
        corrected = after;
      if (["reportUnusedImport", "reportDuplicateImport"].includes(rule)) {
        for (const action of (await probe.actions(file, issue)) ?? []) {
          const candidate = applySingleEdit(file, before, action);
          if (candidate === after) {
            applied = action.title;
            corrected = candidate;
            break;
          }
        }
      }
      const clean = (await probe.publish(file, "python", corrected)).filter(
        (i) =>
          i.source?.toLowerCase() === "pyright" &&
          (i.code === rule || i.severity === 1),
      );
      assert.deepEqual(
        clean.map((i) => [i.code, i.message]),
        [],
      );
      await fs.writeFile(file, corrected);
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const ran = await execute(
        python,
        ["-I", "-c", runtime, file, test],
        root,
        {
          spawned: (child) => {
            deadline = setTimeout(() => child.kill(), 15000);
          },
        },
      ).finally(() => clearTimeout(deadline));
      assert.ok(
        ran.code === 0 && ran.stdout.trim().endsWith("verified"),
        ran.stderr || ran.stdout,
      );
      verified[rule] = {
        before: sha(before),
        after: sha(after),
        url: source,
        help: ru.documentation,
        localized: true,
        mode,
        severity: issue.severity,
        line,
        column: issue.range.start.character + 1,
        runtime: sha(test),
        correction: applied ?? null,
      };
      console.log(rule, mode);
    } catch (e) {
      skipped[rule] = String(e);
      console.log(rule, skipped[rule]);
    } finally {
      await probe.closeFile(file);
    }
  }
} finally {
  probe.close();
}
assert.deepEqual(await fingerprint(), inputs);
if (!only.length)
  await fs.writeFile(
    path.join(audit, "pyright-editor.json"),
    JSON.stringify(
      {
        version,
        catalogRevision: catalog.version,
        interpreter,
        inputs,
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
