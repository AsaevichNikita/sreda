import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticExample, diagnosticExampleUrls } from "../../src/shared/diagnostic-example";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { editorProbe } from "./editor-probe";
import { consumer, headerCases, keyboardResult } from "./preprocessor-fixtures";
import sources from "./preprocessor-inputs.json";
import catalog from "../../resources/diagnostics/clang.json";

const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const inputs = Object.fromEntries(await Promise.all(sources.native.map(async f => [f, digest(await fs.readFile(f))])));
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "headers-"));
const tools = new ToolRegistry(() => ({ tools: {}, locale: "ru", theme: "system", recent: [], fontSize: 14 }));
const env = await tools.environment();
const versions: Record<string, string> = {};
const verified: Record<string, Record<string, unknown>> = {};
const only = new Set(process.argv.slice(2));
const cases = headerCases.filter(sample => !only.size || only.has(sample.id));
assert.ok(cases.length);
for (const lang of ["c", "cpp"] as const) {
  const root = path.join(base, lang);
  await fs.mkdir(root);
  const compiler = await tools.require(lang === "cpp" ? "cxx" : "cc");
  const args = [lang === "cpp" ? "-std=c++20" : "-std=c23", "-I", root];
  const ext = lang === "cpp" ? ".hpp" : ".h";
  const file = path.join(root, "main." + lang);
  const exe = path.join(root, process.platform === "win32" ? "main.exe" : "main");
  const pathFor = (id: string, revision: string) => path.join(root, id + "-" + revision + ext);
  await fs.writeFile(path.join(root, "support.h"), "#define SUPPORT_VALUE 42\n");
  await fs.writeFile(file, "int main(void) { return 0; }\n");
  const database = [];
  for (const sample of cases) {
    for (const [revision, source] of [["bad", sample.before], ["good", sample.after],
      ...(sample.action ? [["action", keyboardResult(sample.id, sample.before, sample.after)]] : [])]) {
      const header = pathFor(sample.id, revision);
      await fs.writeFile(header, source + "\n");
      database.push({ file: header, directory: root, arguments: [compiler, "-x", lang === "cpp" ? "c++-header" : "c-header", ...args, "-c", header] });
    }
  }
  await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify(database));
  versions[lang] = (await execute(compiler, ["--version"], root, { env })).stdout.split(/\r?\n/)[0];
  const probe = await editorProbe(root, tools, "clangd");
  verified[lang] = {};
  try {
    for (const sample of cases) {
      const { id, code, before, after } = sample;
      const broken = pathFor(id, "bad");
      const errors = await probe.publish(broken, lang, before + "\n");
      const issue = errors.find(d => d.source === "clang" && d.code === code && d.severity <= 2);
      assert.ok(issue?.reference, id + ": missing reference for " + code);
      for (const locale of ["en", "ru"] as const) {
        const context = { ...issue, content: before + "\n", path: broken, line: issue.range.start.line + 1 };
        assert.ok(diagnosticHelp(context, locale), id + ": missing explanation in " + locale);
        const help = diagnosticExample(context, locale);
        assert.equal(help?.explanation, sample[locale], id);
        assert.equal(help.before, before);
        assert.equal(help.after, after);
        assert.ok(diagnosticExampleUrls.has(help.documentation!));
      }
      await fs.writeFile(file, consumer(id, path.basename(broken)));
      const rejected = await execute(compiler, [...args, "-Werror", "-fsyntax-only", file], root, { env });
      assert.notEqual(rejected.code, 0, id + ": compiler accepted original header");
      assert.match(rejected.stderr, /error:/);
      async function requireWorking(revision: string, text: string) {
        const header = pathFor(id, revision);
        const diagnostics = await probe.publish(header, lang, text + "\n");
        assert.deepEqual(diagnostics.filter(d => d.severity <= 2).map(d => d.message), [], id);
        await probe.closeFile(header);
        await fs.writeFile(header, text + "\n" + (id.startsWith("line-") ? "enum { reported_line = __LINE__ };\n" : ""));
        await fs.writeFile(file, consumer(id, path.basename(header)));
        const built = await execute(compiler, [...args, "-Werror", file, "-o", exe], root, { env });
        assert.equal(built.code, 0, id + ": " + built.stderr);
        assert.equal((await execute(exe, [], root, { env })).code, 0, id + ": incorrect runtime result");
      }
      let applied: string | undefined;
      if (sample.action) {
        const actions = await probe.actions(broken, issue);
        const matches = actions.filter((a: any) => a.title === sample.action && !a.disabled);
        assert.equal(matches.length, 1, id + ": " + JSON.stringify(actions.map((a: any) => a.title)));
        const uri = pathToFileURL(broken).href;
        const edits = matches[0].edit.changes;
        assert.deepEqual(Object.keys(edits), [uri]);
        assert.equal(edits[uri].length, 1);
        const [{ range, newText }] = edits[uri];
        assert.equal(range.start.line, range.end.line);
        const lines = before.split("\n"), row = range.start.line;
        lines[row] = lines[row].slice(0, range.start.character) + newText + lines[row].slice(range.end.character);
        const text = lines.join("\n");
        assert.equal(text, keyboardResult(id, before, after), id);
        await requireWorking("action", text);
        applied = digest(text);
      }
      await probe.closeFile(broken);
      await requireWorking("good", after);
      verified[lang][id] = { code, before: digest(before), after: digest(after), url: issue.reference.url,
        documentation: "https://gcc.gnu.org/onlinedocs/cpp/" + sample.manual + ".html", runtime: 0, applied };
      console.log(lang, id, sample.action ?? "manual");
    }
  } finally { probe.close(); }
}
if (!only.size) {
  const temp = path.join(base, "receipt.json");
  await fs.writeFile(temp, JSON.stringify({ versions, revision: catalog.version, inputs, verified }, null, 2) + "\n");
  await fs.rename(temp, path.join(audit, "preprocessor.json"));
}
