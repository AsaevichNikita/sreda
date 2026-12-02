import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ToolRegistry } from "../../src/main/tools";
import { ProjectService } from "../../src/main/project";
import { execute } from "../../src/main/process";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp, documentationUrls } from "../../src/shared/diagnostic-help";
import { cmakeLinkEdit } from "../../src/shared/cmake-link-fix";
import { configFile, linkCases, projectFiles } from "./link-project-cases";
import files from "./link-proof-inputs.json";

const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "C++ задачи "));
await fs.mkdir(path.join(root, "cmake"));
async function write(caseFiles: Record<string,string>) {
  for (const [name, content] of Object.entries(caseFiles)) await fs.writeFile(path.join(root, name), content);
}
const tools = new ToolRegistry(() => ({ theme:"system", locale:"ru", fontSize:14, tools:{}, recent:[] }));
const env = await tools.environment();
await write(projectFiles);
let output = "";
const project = new ProjectService(await inspectWorkspace(root), tools, event => {
  if (event.type === "output") output += event.text;
});
const filter = process.argv.slice(2);
const verified: Record<string,unknown> = {}, failed: string[] = [];
for (const c of linkCases) {
  if ((filter.length && !filter.includes(c.id)) || (c.pe && process.platform !== "win32")) continue;
  try {
    const broken = { ...projectFiles, ...c.broken }, repaired = { ...projectFiles, ...c.repaired };
    output = "";
    await write(broken);
    const result = await project.build("app");
    assert.notEqual(result.code, 0, "unexpectedly built");
    const issue = result.diagnostics.find(d => d.source === "Linker" && d.code === c.code);
    assert.ok(issue, output.slice(-3500));
    assert.equal(issue.severity, "error");
    const ru = diagnosticHelp(issue,"ru"), en = diagnosticHelp(issue,"en");
    assert.ok(ru?.matched && en?.matched && ru.explanation !== en.explanation && ru.documentation && documentationUrls.has(ru.documentation));
    if (c.sourceLine) assert.equal(path.basename(issue.path) + ":" + issue.line, c.sourceLine, JSON.stringify(issue));
    let keyboard: string | undefined;
    if (c.id === "misspelled-local-library") {
      const rows = broken[configFile].split("\n"), row = issue.line - 1;
      const edit = cmakeLinkEdit(issue, rows[row], (await fs.stat(issue.path)).mtimeMs);
      assert.ok(edit, JSON.stringify(issue));
      rows[row] = rows[row].slice(0, edit.start) + edit.replacement + rows[row].slice(edit.end);
      assert.equal(rows.join("\n"), repaired[configFile]);
      keyboard = sha(rows.join("\n"));
    }
    await write(repaired);
    const fixed = await project.build("app");
    assert.equal(fixed.code, 0, output.slice(-2800));
    assert.ok(fixed.diagnostics.every(d => d.severity !== "error" && d.code !== c.code));
    const run = await execute(await project.executable("app"), [], root, { env });
    assert.equal(run.code, 0);
    assert.equal(run.stdout.trim(), "linked-42");
    verified[c.id] = { code:c.code, before:sha(JSON.stringify(broken)), after:sha(JSON.stringify(repaired)),
      documentation:ru.documentation, runtime:run.stdout.trim(), keyboard };
    console.log(c.id, c.code, "verified");
  } catch (error) { failed.push(c.id); console.error(c.id, String(error)); }
}
if (failed.length) throw new Error("Unconfirmed: " + failed.join(", "));
if (!filter.length) {
  const inputs = Object.fromEntries(await Promise.all(files.map(async file => [file, sha(await fs.readFile(file))])));
  const version = (await execute(await tools.require("cxx"), ["--version"], root, {env})).stdout.split(/\r?\n/)[0];
  const file = path.join(root, "link-projects.json");
  await fs.writeFile(file, JSON.stringify({ version, inputs, verified }, null, 2));
  await fs.rename(file, path.join(audit, "link-projects.json"));
}
