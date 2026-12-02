import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ToolRegistry } from "../../src/main/tools";
import { ProjectService } from "../../src/main/project";
import { execute } from "../../src/main/process";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp, documentationUrls } from "../../src/shared/diagnostic-help";
import { cmakeConfigureEdit } from "../../src/shared/cmake-configure";
import type { Diagnostic } from "../../src/shared/types";
import targetCases from "./cmake-configure-cases.json";
import importCases from "./cmake-import-cases.json";
import probeCases from "./cmake-probe-cases.json";
import { prepareCMakeFolder, prepareImportedCMakeFolder, prepareCMakeProbeFolder, prefix } from "./cmake-configure-fixtures";
import targetInputs from "./cmake-configure-inputs.json";
import importInputs from "./cmake-import-inputs.json";
import probeInputs from "./cmake-probe-inputs.json";
import genexInputs from "./cmake-genex-inputs.json";
import genexCases from "./cmake-genex-cases.json";
import installCases from "./cmake-install-cases.json";
import installInputs from "./cmake-install-inputs.json";

const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive:true });
const root = await fs.mkdtemp(path.join(audit,"CMake импорт "));
const suites = {
  "--install": {cases:installCases, files:installInputs, prepare:prepareCMakeFolder, receipt:"cmake-install"},
  "--genex": {cases:genexCases, files:genexInputs, prepare:prepareCMakeFolder, receipt:"cmake-genex"},
  "--imports": {cases:importCases, files:importInputs, prepare:prepareImportedCMakeFolder, receipt:"cmake-imports"},
  "--probes": {cases:probeCases, files:probeInputs, prepare:prepareCMakeProbeFolder, receipt:"cmake-probes"},
};
const suite = suites[process.argv[2] as keyof typeof suites] ??
  {cases:targetCases, files:targetInputs, prepare:prepareCMakeFolder, receipt:"cmake-configure"};
const {cases,files} = suite;
await suite.prepare(root);
const file = path.join(root,"CMakeLists.txt");
const tools = new ToolRegistry(() => ({theme:"system",locale:"ru",tools:{},recent:[],fontSize:14}));
const env = await tools.environment();
let issues: Diagnostic[] = [], revealed = false, output = "";
const workspace = await inspectWorkspace(root);
const project = new ProjectService(workspace, tools, event => {
  if (event.type === "output") output += event.text;
  if (event.type === "diagnostics") { issues.push(...event.items); revealed ||= !!event.reveal; }
});
const filter = new Set(process.argv.slice(2).filter(arg=>!Object.hasOwn(suites,arg))), verified: Record<string, unknown> = {}, failures = [];
for (const [id, fixture] of Object.entries(cases)) {
  if (filter.size && !filter.has(id)) continue;
  try {
    const before = prefix + fixture.before + "\n", after = prefix + fixture.after + "\n";
    await fs.writeFile(file, before);
    // This fixture models an edit completed before Configure. NTFS can give a just-written
    // file a fractional mtime inside the same millisecond as Date.now().
    const saved = (await fs.stat(file)).mtimeMs;
    while (Date.now() <= saved) await new Promise(resolve=>setTimeout(resolve,2));
    issues = []; revealed = false; output = "";
    await assert.rejects(project.configure(), /CMake configure failed/);
    assert.ok(revealed, "configure failure did not open Problems");
    const issue = issues.find(d => d.source === "CMake" && d.code === fixture.code && d.severity === "error");
    assert.ok(issue, output + JSON.stringify(issues));
    assert.equal(issue.path, file, "expected navigation to the correct manifest");
    assert.equal(issue.line, fixture.line, "expected navigation to the offending invocation");
    const ru = diagnosticHelp(issue,"ru"), en = diagnosticHelp(issue,"en");
    assert.ok(ru?.matched && en?.matched && ru.explanation !== en.explanation &&
      ru.documentation && documentationUrls.has(ru.documentation) && ru.documentation === en.documentation);
    let applied;
    if ("replacement" in fixture) {
      const lines = before.split("\n"), row = issue.line - 1;
      const edit = cmakeConfigureEdit(issue, lines[row], (await fs.stat(file)).mtimeMs);
      assert.equal(edit?.replacement, fixture.replacement, JSON.stringify(issue));
      lines[row] = lines[row].slice(0,edit!.start) + edit!.replacement + lines[row].slice(edit!.end);
      const edited = lines.join("\n");
      assert.equal(edited, after);
      applied = sha(edited);
    }
    // The build tree is reused. A previous example's export must not satisfy
    // the check that this corrected configure invocation produced its own file.
    if ("artifact" in fixture && typeof fixture.artifact === "string" && fixture.artifact.startsWith("build/")) {
      const oldExport = path.join(workspace.buildDir,fixture.artifact.slice("build/".length));
      await fs.rename(oldExport,oldExport+"."+id+".previous").catch((error:NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
    await fs.writeFile(file, after);
    issues = []; output = "";
    const built = await project.build();
    assert.equal(built.code, 0, output);
    assert.ok(issues.every(d => d.severity !== "error" && d.code !== fixture.code), JSON.stringify(issues));
    const run = await execute(await project.executable("app"), [], root, {env});
    assert.equal(run.code, 0);
    assert.equal(run.stdout.trim(), "target-42");
    let artifact, consumer;
    if ("artifact" in fixture && typeof fixture.artifact === "string") {
      const cmake = await tools.require("cmake");
      const runCmake = async (args:string[]) => {
        const result = await execute(cmake,args,root,{env});
        assert.equal(result.code,0,result.stdout + result.stderr);
      };
      const destination = path.join(root,"installed",id);
      await runCmake(["--install",workspace.buildDir,"--config","Debug","--prefix",destination]);
      const [tree,...parts] = fixture.artifact.split("/");
      if (process.platform === "win32" && fixture.artifact === "prefix/bin/app") parts[parts.length-1] += ".exe";
      const product = await fs.readFile(path.join(tree === "prefix" ? destination : workspace.buildDir,...parts));
      assert.ok(product.length);
      artifact = {path:fixture.artifact,sha256:sha(product)};
      if ("consumer" in fixture && fixture.consumer) {
        const moved = destination + "-relocated", client = path.join(root,"consumer");
        await fs.rename(destination,moved);
        await fs.mkdir(client);
        await fs.writeFile(path.join(client,"CMakeLists.txt"), [
          "cmake_minimum_required(VERSION 4.0)", "project(consumer LANGUAGES C)",
          'include("${LAB_PREFIX}/lib/cmake/lab/LabTargets.cmake")',
          "add_executable(client client.c)", "target_link_libraries(client PRIVATE Lab::mathlib)", "",
        ].join("\n"));
        await fs.writeFile(path.join(client,"client.c"),"#include <stdio.h>\nint answer(void);\nint main(void){printf(\"%d\\n\",answer());return answer()!=42;}\n");
        const clientBuild = path.join(client,"build");
        await runCmake(["-S",client,"-B",clientBuild,"-G","Ninja","-DCMAKE_C_COMPILER="+await tools.require("cc"),"-DLAB_PREFIX="+moved]);
        await runCmake(["--build",clientBuild]);
        const check = await execute(path.join(clientBuild,process.platform === "win32" ? "client.exe" : "client"),[],client,{env});
        assert.equal(check.code,0,check.stderr);
        assert.equal(check.stdout.trim(),"42");
        consumer = check.stdout.trim();
      }
    }
    verified[id] = { code:fixture.code, before:sha(before), after:sha(after), applied, documentation:ru.documentation,artifact,consumer,
      location:path.basename(issue.path) + ":" + issue.line, runtime:run.stdout.trim() };
    console.log(id, applied ? "editor correction" : "manual correction");
  } catch (error) { console.error(id, String(error)); failures.push(id); }
}
assert.deepEqual(failures, []);
if (!filter.size) {
  const version = (await execute(await tools.require("cmake"), ["--version"], root, {env})).stdout.split(/\r?\n/)[0];
  const inputs = Object.fromEntries(await Promise.all(files.map(async f => [f, sha(await fs.readFile(f))])));
  const temp = path.join(root,"receipt.json");
  await fs.writeFile(temp, JSON.stringify({version, inputs, verified},null,2) + "\n");
  await fs.rename(temp, path.join(audit, suite.receipt + ".json"));
}
