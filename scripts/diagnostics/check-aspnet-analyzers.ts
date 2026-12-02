import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { headerAddFixes } from "../../src/shared/aspnet-header-fix";
import { aspnetFixtures, type AspnetCase } from "./aspnet-fixtures";

const output = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(output, { recursive: true });
const root = await fs.mkdtemp(path.join(output, "aspnet-analyzers-"));
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const files = [
  "scripts/diagnostics/check-aspnet-analyzers.ts",
  "scripts/diagnostics/aspnet-fixtures.ts",
  "src/main/project.ts",
  "src/main/diagnostics.ts",
  "src/main/diagnostic-catalog.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/aspnet-analyzer-help.ts",
  "src/shared/aspnet-header-fix.ts",
  "resources/diagnostics/aspnet-analyzers.json",
];
const fingerprints = async () =>
  Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, hash(await fs.readFile(f))])),
  );
const inputs = await fingerprints();
const catalog = JSON.parse(await fs.readFile(files.at(-1)!, "utf8"));
assert.deepEqual(
  aspnetFixtures.map((c) => c.code).sort(),
  Object.keys(catalog.entries).sort(),
);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const sdk = (
  await execute(await tools.require("dotnet"), ["--version"], root)
).stdout.trim();
assert.match(sdk, /^10\.0\./);
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
const only = process.argv
  .find((arg) => arg.startsWith("--only="))
  ?.slice(7)
  .split(",");
const selected = aspnetFixtures.filter((c) => !only || only.includes(c.code));
assert(selected.length);
const manifest =
  '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable><NuGetAudit>false</NuGetAudit></PropertyGroup></Project>';
async function check(test: AspnetCase) {
  const dir = path.join(root, test.code),
    relative = test.file ?? "Program.cs",
    file = path.join(dir, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(path.join(dir, "Example.csproj"), manifest);
  await fs.writeFile(
    path.join(dir, "NuGet.Config"),
    "<configuration><packageSources><clear/></packageSources></configuration>",
  );
  if (test.program)
    await fs.writeFile(path.join(dir, "Program.cs"), test.program);
  await fs.writeFile(file, test.before);
  let log = "";
  const service = new ProjectService(
    await inspectWorkspace(dir),
    tools,
    (event) => {
      if (event.type === "output") log += event.text;
    },
  );
  const build = async (phase: string) => {
    log = "";
    const result = await service.build("Example");
    await fs.writeFile(path.join(dir, phase + ".log"), log);
    await fs.writeFile(
      path.join(dir, phase + ".json"),
      JSON.stringify(result.diagnostics, null, 2),
    );
    return result;
  };
  const original = await build("default");
  const matches = (d: (typeof original.diagnostics)[number]) =>
    d.code === test.code && d.path === file && d.line > 0 && d.column > 0;
  const defaultIssue = original.diagnostics.find(matches);
  let before = original,
    issue = defaultIssue;
  if (!issue) {
    await fs.writeFile(
      path.join(dir, ".editorconfig"),
      "root=true\n[*]\ndotnet_diagnostic." +
        test.code +
        ".severity = warning\n",
    );
    // A real source change invalidates CoreCompile even on incremental builds.
    await fs.writeFile(
      path.join(dir, "AuditBuild.cs"),
      "internal static class AuditBuild {}\n",
    );
    before = await build("configured");
    issue = before.diagnostics.find(matches);
  }
  const errors = before.diagnostics.filter(
    (d) => d.severity === "error" && d.code !== test.code,
  );
  assert.equal(errors.length, 0, errors.map((d) => d.message).join(" | "));
  assert(
    issue,
    "No positioned " +
      test.code +
      " in " +
      relative +
      " in a default or explicitly enabled build",
  );
  assert.equal(issue.reference?.provider, "aspnet-analyzers");
  const url = catalog.entries[test.code].url;
  for (const lang of ["ru", "en"] as const) {
    const help = diagnosticHelp(issue, lang);
    assert(help?.matched && help.explanation && help.documentation === url);
  }
  if (test.code === "ASP0019") {
    const lines = test.before.split("\n"),
      line = lines[issue.line - 1],
      stamp = (await fs.stat(file)).mtimeMs;
    const actions = headerAddFixes(issue, line, stamp, "doc");
    assert.equal(actions.length, 2);
    assert.equal(headerAddFixes(issue, line, stamp + 1000, "doc").length, 0);
    const edit = actions[0].edit.changes.doc[0];
    lines[issue.line - 1] =
      line.slice(0, edit.range.start.character) +
      edit.newText +
      line.slice(edit.range.end.character);
    assert.equal(lines.join("\n"), test.after);
  }
  await fs.writeFile(file, test.after);
  const good = await build("fixed");
  assert.equal(good.code, 0, log.slice(-700));
  assert(
    !good.diagnostics.some((d) => d.code === test.code),
    "Diagnostic persists after correction",
  );
  verified[test.code] = {
    before: hash(test.before),
    after: hash(test.after),
    url,
    defaultDetected: !!defaultIssue,
    file: relative,
    line: issue.line,
    column: issue.column,
    assembly: hash(
      await fs.readFile(path.join(dir, ".sreda/build/Example/Example.dll")),
    ),
  };
}
let cursor = 0;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (cursor < selected.length) {
      const c = selected[cursor++];
      try {
        await check(c);
      } catch (e) {
        skipped[c.code] = e instanceof Error ? e.message : String(e);
      }
      console.log(c.code, skipped[c.code] ?? "verified");
    }
  }),
);
assert.deepEqual(await fingerprints(), inputs);
const result = { sdk, version: catalog.version, inputs, verified, skipped };
await fs.writeFile(
  path.join(only ? root : output, "aspnet-analyzers.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  root,
  Object.keys(verified).length + " confirmed of " + selected.length,
);
if (only && Object.keys(skipped).length) process.exitCode = 1;
