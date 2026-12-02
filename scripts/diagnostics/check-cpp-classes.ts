import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { cppClassDocumentationUrls, diagnosticExample } from "../../src/shared/diagnostic-example";
import examples from "../../src/shared/cpp-class-examples.json";
import catalog from "../../resources/diagnostics/clang.json";
import cases from "./cpp-class-cases.json";
import { editorProbe } from "./editor-probe";
import { classInputs } from "./cpp-class-inputs.mjs";

const sha = (input: string | Buffer) => createHash("sha256").update(input).digest("hex");
const inputs = Object.fromEntries(await Promise.all(classInputs.map(async file => [file, sha(await fs.readFile(file))])));
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "cpp-classes-"));
const tools = new ToolRegistry(() => ({ theme: "system", locale: "ru", fontSize: 14, tools: {}, recent: [] }));
const compiler = await tools.require("cxx");
const env = await tools.environment();
const version = (await execute(compiler, ["--version"], root, { env })).stdout.split(/\r?\n/)[0];
const file = path.join(root, "lab.cpp");
const executable = path.join(root, process.platform === "win32" ? "lab.exe" : "lab");
await fs.writeFile(file, "int main() {}\n");
await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify([
  { file, directory: root, arguments: [compiler, "-std=c++20", "-c", file] },
]));
const probe = await editorProbe(root, tools, "clangd");
const verified: Record<string, unknown> = {};

async function requireWorkingProgram(text: string) {
  const diagnostics = await probe.publish(file, "cpp", text);
  assert.deepEqual(diagnostics.filter(d => d.severity <= 2).map(d => d.message), []);
  await fs.writeFile(file, text);
  const built = await execute(compiler, ["-std=c++20", file, "-o", executable], root, { env });
  assert.equal(built.code, 0, built.stderr);
  const run = await execute(executable, [], root, { env });
  assert.equal(run.code, 0, run.stderr || "The repaired program failed its runtime assertion");
}

const only = new Set(process.argv.slice(2));
try {
  for (const [id, fixture] of Object.entries(cases)) {
    if (only.size && !only.has(id)) continue;
    const code = fixture.code as keyof typeof examples;
    const sample = examples[code]["variant" in fixture ? fixture.variant : 0];
    const program = (source: string) => source + "\nint main() { return (" + fixture.check + ") ? 0 : 1; }\n";
    const before = program(sample.before), after = program(sample.after);
    const issues = await probe.publish(file, "cpp", before);
    const diagnostic = issues.find(d => d.code === code && d.source === "clang" && d.severity === 1);
    assert.ok(diagnostic, id + ": missing clang error");
    assert.equal(diagnostic.reference?.code, code);
    assert.equal(diagnostic.reference.url, catalog.entries[code].url);
    for (const locale of ["ru", "en"] as const) {
      assert.ok(diagnosticHelp(diagnostic, locale));
      const shown = diagnosticExample(diagnostic, locale);
      assert.equal(shown?.before, sample.before);
      assert.equal(shown?.after, sample.after);
      assert.equal(shown?.explanation, sample[locale]);
      assert.ok(cppClassDocumentationUrls.has(shown!.documentation!));
    }
    await fs.writeFile(file, before);
    const failed = await execute(compiler, ["-std=c++20", "-fsyntax-only", file], root, { env });
    assert.notEqual(failed.code, 0);
    assert.match(failed.stderr, /error:/);
    let applied: string | undefined;
    if ("remove" in fixture) {
      const title = "remove '" + fixture.remove + "'";
      const actions = await probe.actions(file, diagnostic);
      const matches = actions.filter((a: any) => a.title === title && a.edit && !a.disabled);
      assert.equal(matches.length, 1, id + ": expected one " + title);
      const { changes } = matches[0].edit;
      const uri = pathToFileURL(file).href;
      assert.deepEqual(Object.keys(changes), [uri]);
      assert.equal(changes[uri].length, 1);
      const [{ range, newText }] = changes[uri];
      const lines = before.split("\n"), row = range.start.line, original = lines[row];
      assert.equal(row, range.end.line);
      assert.equal(newText, "");
      assert.equal(original.slice(range.start.character, range.end.character).trim(), fixture.remove);
      lines[row] = original.slice(0, range.start.character) + original.slice(range.end.character);
      const edited = lines.join("\n");
      await requireWorkingProgram(edited);
      applied = sha(edited);
    }
    await requireWorkingProgram(after);
    verified[id] = { code, before: sha(before), after: sha(after), url: diagnostic.reference.url,
      documentation: "https://eel.is/c++draft/" + sample.section, runtime: 0, applied };
    console.log(id, applied ? "editor action, compiled and ran" : "example compiled and ran");
  }
} finally {
  probe.close();
}
if (!only.size) {
  const temp = path.join(root, "receipt.json");
  await fs.writeFile(temp, JSON.stringify({ version, revision: catalog.version, inputs, verified }, null, 2) + "\n");
  await fs.rename(temp, path.join(audit, "cpp-classes.json"));
}
