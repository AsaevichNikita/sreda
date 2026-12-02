import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { dotnetProjectProblem } from "../src/main/dotnet-project-diagnostics";
import { dotnetProjectFix } from "../src/shared/dotnet-project-help";
import { parseDiagnostics } from "../src/main/diagnostics";

test("NETSDK links the emitting module and preserves multi-target context and MSBuild item metadata", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-msbuild-"));
  const dir = path.join(root, "модуль [2]"),
    file = path.join(dir, "App.csproj");
  await fs.mkdir(dir);
  await fs.writeFile(path.join(root, "App.csproj"), "<Project/>");
  const line = '      Include = "Пример.cs" Link="Данные.cs" /> <!-- 🌱 -->';
  const before =
    "<Project>\r\n  <ItemGroup>\r\n    <Compile\r\n" +
    line +
    "\r\n  </ItemGroup>\r\n</Project>";
  await fs.writeFile(file, before);
  const stamp = (await fs.stat(file)).mtimeMs;
  const message =
    "1>/opt/dotnet/sdk/test.targets(19,3): error NETSDK1022: Duplicate 'Compile' items were included. The duplicate items were: 'Пример.cs' [" +
    file +
    "::TargetFramework=net10.0]";
  const issue = dotnetProjectProblem(message, root, {
    project: path.join(root, "App.csproj"),
    started: stamp + 1,
  })!;
  assert.equal(path.relative(file, issue.path), "");
  assert.deepEqual(
    [issue.line, issue.column],
    [4, line.indexOf("Include") + 1],
  );
  assert.deepEqual(issue.relatedNotes, [
    "/opt/dotnet/sdk/test.targets(19,3)",
    "TargetFramework=net10.0",
  ]);
  assert.equal(
    dotnetProjectFix(issue, line, stamp, "test")?.sredaPreview,
    line.replace("Include", "Update"),
  );
  assert.equal(dotnetProjectFix(issue, line, stamp + 1, "test"), undefined);
  assert.equal(dotnetProjectFix(issue, " " + line, stamp, "test"), undefined);
  await fs.writeFile(
    file,
    before.replace("<ItemGroup>", '<ItemGroup Condition="true">'),
  );
  const conditional = dotnetProjectProblem(message, root, {
    started: Date.now() + 1,
  })!;
  assert.equal(conditional.buildSourceStamp, undefined);
  await fs.writeFile(
    file,
    '<Project><ItemGroup><Compile Include="Пример.cs"/><Compile Include="Пример.cs"/></ItemGroup></Project>',
  );
  const ambiguous = dotnetProjectProblem(message, root, {
    started: Date.now() + 1,
  })!;
  assert.equal(ambiguous.buildSourceStamp, undefined);
});

test("MSBuild keeps native locations in imports and avoids suggesting edits outside the workspace", async () => {
  const parent = await fs.mkdtemp(
    path.join(os.tmpdir(), "sreda-msbuild-import-"),
  );
  const root = path.join(parent, "project");
  await fs.mkdir(root);
  const file = path.join(root, "Directory.Build.props"),
    outside = path.join(parent, "external.csproj");
  await fs.writeFile(file, "<Project/>");
  await fs.writeFile(outside, "<Project/>");
  const text =
    file +
    "(7,16): error MSB4092: Invalid condition [sample]. [" +
    outside +
    "]";
  const issue = dotnetProjectProblem(text, root)!;
  assert.equal(path.relative(file, issue.path), "");
  assert.deepEqual([issue.line, issue.column], [7, 16]);
  assert.match(issue.message, /\[sample\]/);
  const external = dotnetProjectProblem(
    outside + "(2,4): error MSB4092: Invalid condition",
    root,
  )!;
  assert.equal(external.path, "");
  assert.deepEqual(external.relatedNotes, [outside + "(2,4)"]);
  assert.equal(
    dotnetProjectProblem("Program.cs(1,1): error CS1002: ; expected", root),
    undefined,
  );
});
test("NuGet keeps per-feed details together and proposes a version edit only for the direct literal package", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-nuget-"));
  const file = path.join(root, "App.csproj");
  const line =
    '    <PackageReference Include="Sreda.Sample" Version="0.8.0" /> <!-- 🌱 -->';
  const xml =
    "<Project>\n  <ItemGroup>\n" + line + "\n  </ItemGroup>\n</Project>";
  await fs.writeFile(file, xml);
  const stamp = (await fs.stat(file)).mtimeMs;
  const message =
    file +
    " : warning NU1603: App depends on Sreda.Sample (>= 0.8.0) but Sreda.Sample 0.8.0 was not found. Sreda.Sample 1.0.0 was resolved instead.";
  const problem = (value: string) =>
    dotnetProjectProblem(value, root, { started: stamp + 100 })!;
  const good = problem(message);
  assert.equal(good.line, 3);
  const fix = dotnetProjectFix(good, line, stamp, "file:///App.csproj");
  assert.equal(fix?.sredaPreview, line.replace("0.8.0", "1.0.0"));
  assert.equal(
    dotnetProjectFix(good, line, stamp + 1, "file:///App.csproj"),
    undefined,
  );
  assert.equal(
    problem(message.replace("App depends", "Transitive depends"))
      .buildSourceStamp,
    undefined,
  );
  await fs.writeFile(
    file,
    xml.replace('Version="0.8.0"', 'Version="$(SharedVersion)"'),
  );
  assert.equal(problem(message).buildSourceStamp, undefined);
  const twoFeeds = [
    "Unable to find package Sreda.Sample with version (>= 9.0.0)",
    "  - Found 1 version(s) in local [ Nearest version: 1.0.0 ]",
    "  - Found 0 version(s) in second",
  ]
    .map((detail) => file + " : error NU1102: " + detail)
    .join("\n");
  const problems = parseDiagnostics(twoFeeds, root);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].reference?.code, "NU1102");
  assert.equal(problems[0].relatedNotes?.length, 2);
  assert(problems[0].relatedNotes?.[0].includes("Nearest version"));
});
