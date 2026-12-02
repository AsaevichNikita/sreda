import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import catalog from "../../resources/diagnostics/clang.json";
import tidyCatalog from "../../resources/diagnostics/clang-tidy.json";
import { configureTidyRule } from "./tidy-config";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { alternativeClassExample, diagnosticExample, diagnosticExampleUrls } from "../../src/shared/diagnostic-example";
import { editorProbe } from "./editor-probe";
import { tokens, type ExampleSuite } from "./native-example";

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export async function checkNativeExamples(suite: ExampleSuite, selected = new Set<string>()) {
  const {language,inputs:files} = suite;
  const inputs = Object.fromEntries(await Promise.all(files.map(async f => [f, sha(await fs.readFile(f))])));
  const audit = path.resolve(".sreda/diagnostic-audit");
  await fs.mkdir(audit, { recursive: true });
  const root = await fs.mkdtemp(path.join(audit, suite.name + "-"));
  if (suite.tidyRule) await configureTidyRule(root,suite.tidyRule);
  const tools = new ToolRegistry(() => ({ theme: "system", locale: "ru", fontSize: 14, tools: {}, recent: [] }));
  const compiler = await tools.require(language === "cpp" ? "cxx" : "cc"), env = await tools.environment();
  const version = (await execute(compiler, ["--version"], root, { env })).stdout.split(/\r?\n/)[0];
  const main = path.join(root, "lab." + language);
  const file = suite.header ? path.join(root, suite.header) : main, uri = pathToFileURL(file).href;
  const sources = [main];
  if (suite.header) {
    const second = path.join(root, "second.cpp");
    await fs.writeFile(second, '#include "' + suite.header + '"\n');
    sources.push(second);
  }
  const exe = path.join(root, process.platform === "win32" ? "lab.exe" : "lab");
  const flags = [language === "cpp" ? "-std=c++20" : "-std=c17",...(suite.warningFlags ?? (suite.tidyRule ? [] : ["-pedantic-errors"])),...(suite.compilerFlags ?? [])];
  await fs.writeFile(main, "int main() {}\n");
  if (suite.header) await fs.writeFile(file, "#pragma once\n");
  await fs.writeFile(path.join(root,"compile_commands.json"),JSON.stringify([...new Set([...sources, file])]
    .map(src => ({ file:src, directory:root, arguments:[compiler,...flags,"-c",src] }))));
  const probe = await editorProbe(root,tools,"clangd");
  const verified: Record<string, unknown> = {};
  async function clean(program: string) {
    await fs.writeFile(file,program);
    const issues = await probe.publish(file,language,program);
    assert.deepEqual(issues.filter(d => d.severity <= 2 || (suite.tidyRule && d.code === suite.tidyRule)).map(d => d.message), []);
    const build = await execute(compiler,[...flags,...sources,"-o",exe],root,{env});
    assert.equal(build.code,0,build.stderr);
    assert.equal((await execute(exe,[],root,{env})).code,0);
  }
  try {
    for (const sample of suite.examples) {
      if (selected.size && !selected.has(sample.id)) continue;
      const { id, code, bad, good } = sample;
      if (suite.header) {
        assert.ok(sample.client);
        await fs.writeFile(main, sample.client);
      }
      console.log(id);
      await probe.closeFile(file);
      await fs.writeFile(file,bad);
      const failed = await execute(compiler,[...flags,"-fsyntax-only",main],root,{env});
      if (suite.warningFlags) {
        assert.equal(failed.code,0,failed.stderr);
        assert.ok(failed.stderr.split(/\r?\n/).some(row=>row.includes("warning:") && row.endsWith("["+code+"]")),failed.stderr);
      } else if (suite.tidyRule && failed.code !== 0 && sample.compilerError)
        assert.ok(failed.stderr.includes("error: " + sample.compilerError),failed.stderr);
      else if (suite.tidyRule) assert.equal(failed.code,0,failed.stderr);
      else { assert.notEqual(failed.code,0); assert.match(failed.stderr,/error:/); }
      const issues = await probe.publish(file,language,bad);
      const diagnostic = issues.find(d => d.source === (suite.tidyRule ? "clang-tidy" : "clang") &&
        d.code === code && d.severity === (sample.severity ?? (suite.tidyRule ? 2 : 1)));
      assert.ok(diagnostic, id + ": " + issues.map(d => d.code));
      const catalogUrl = suite.tidyRule ? tidyCatalog.entries[code as keyof typeof tidyCatalog.entries].url :
        catalog.entries[code as keyof typeof catalog.entries].url;
      assert.equal(diagnostic.reference?.url, catalogUrl);
      const context = { ...diagnostic, content: bad, path: file, line: diagnostic.range.start.line + 1 };
      for (const locale of ["ru","en"] as const) {
        assert.ok(diagnosticHelp(context,locale));
        const shown = [diagnosticExample(context,locale), alternativeClassExample(context,locale)]
          .find(example => example?.explanation === sample[locale]);
        assert.ok(shown,id + ": missing explanation for this example");
        assert.equal(shown.before,sample.before); assert.equal(shown.after,sample.after);
        assert.equal(shown.documentation,sample.documentation);
        assert.ok(diagnosticExampleUrls.has(shown.documentation!));
      }
      let applied: string | undefined;
      if (sample.action) {
        const fixes = (await probe.actions(file,diagnostic)).filter((a:any) => !a.disabled && a.title === sample.action);
        assert.equal(fixes.length,1,id + ": " + sample.action);
        const changes = fixes[0].edit.changes;
        assert.deepEqual(Object.keys(changes),[uri]);
        if (!suite.tidyRule) assert.equal(changes[uri].length,sample.editCount ?? 1);
        const lines = bad.split("\n"), starts:number[] = [];
        let offset = 0;
        for (const line of lines) { starts.push(offset); offset += line.length + 1; }
        const at = (p:{line:number;character:number}) => {
          assert.ok(lines[p.line] !== undefined && p.character >= 0 && p.character <= lines[p.line].length);
          return starts[p.line] + p.character;
        };
        const edits = changes[uri].map((e:any) => ({from:at(e.range.start),to:at(e.range.end),text:e.newText}))
          .sort((a:any,b:any) => b.from-a.from || b.to-a.to);
        let patched = bad, boundary = bad.length;
        for (const edit of edits) {
          assert.ok(edit.to <= boundary && edit.from <= edit.to);
          patched = patched.slice(0,edit.from) + edit.text + patched.slice(edit.to);
          boundary = edit.from;
        }
        assert.deepEqual(tokens(patched),tokens(good),id);
        await clean(patched);
        applied = sha(patched);
      }
      await clean(good);
      verified[id] = { code, before:sha(bad), after:sha(good), applied, compilerBefore:failed.code, runtime:0, url:diagnostic.reference.url,
        documentation:sample.documentation, client:sample.client && sha(sample.client), line:context.line };
    }
  } finally { probe.close(); }
  if (!selected.size) {
    const name = path.join(root,"receipt.json");
    await fs.writeFile(name,JSON.stringify({version,revision:suite.tidyRule ? tidyCatalog.version : catalog.version,inputs,verified},null,2)+"\n");
    await fs.rename(name,path.join(audit,suite.name+".json"));
  }
}
