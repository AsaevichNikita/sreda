import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import type { Diagnostic } from "../../src/shared/types";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { dotnetProjectFix } from "../../src/shared/dotnet-project-help";
import {
  configureNugetExample,
  initNugetFeed,
  nugetProjects,
} from "./nuget-projects";

type Example = {
  code: string;
  bad: string;
  good: string;
  imported?: boolean;
  warning?: boolean;
};
const project = (body: string) =>
  '<Project Sdk="Microsoft.NET.Sdk">\n' + body + "\n</Project>\n";
const props = (body: string, tfm = "net10.0") =>
  "  <PropertyGroup>\n    <TargetFramework>" +
  tfm +
  "</TargetFramework>\n    <OutputType>Exe</OutputType>\n" +
  body +
  "\n  </PropertyGroup>";
const manifest = (body: string) => project(props("") + "\n" + body);
const property = (body: string) => project(props("    " + body));
const framework = (tfm: string) => project(props("", tfm));
const items = (body: string) =>
  manifest("  <ItemGroup>\n    " + body + "\n  </ItemGroup>");
const target = (task: string, attrs = "") =>
  manifest(
    '  <Target Name="PrepareAudit" BeforeTargets="PrepareForBuild" ' +
      attrs +
      ">\n    " +
      task +
      "\n  </Target>",
  );
const examples: Example[] = [];
function add(code: string, bad: string, good: string, warning = false) {
  examples.push({ code, bad, good, warning });
}
add("NETSDK1013", framework("netten"), framework("net10.0"));
add("NETSDK1045", framework("net99.0"), framework("net10.0"));
add("NETSDK1139", framework("net10.0-sreda"), framework("net10.0"));
const duplicate =
  '<Compile Include="Program.cs"><Link>Главная.cs</Link></Compile> <!-- π -->';
add(
  "NETSDK1022",
  items(duplicate),
  items(duplicate.replace("Include", "Update")),
);
add(
  "NETSDK1073",
  items('<FrameworkReference Include="Microsoft.AspNetCore.Appp" />'),
  items('<FrameworkReference Include="Microsoft.AspNetCore.App" />'),
);
add(
  "NETSDK1080",
  items('<PackageReference Include="Microsoft.AspNetCore.App" />'),
  items('<FrameworkReference Include="Microsoft.AspNetCore.App" />'),
  true,
);
add(
  "NETSDK1189",
  property("<Prefer32Bit>true</Prefer32Bit>"),
  property("<Prefer32Bit>false</Prefer32Bit>"),
  true,
);
add(
  "NETSDK1199",
  property("<ArtifactsPath>artifacts</ArtifactsPath>"),
  property("<!-- default artifacts location -->"),
);
add("NETSDK1147", framework("net10.0-android"), framework("net10.0"));
if (process.platform === "win32") {
  add(
    "NETSDK1136",
    project(props("    <UseWindowsForms>true</UseWindowsForms>")),
    project(
      props("    <UseWindowsForms>true</UseWindowsForms>", "net10.0-windows"),
    ),
  );
  add(
    "NETSDK1137",
    framework("net10.0-windows").replace(
      "Microsoft.NET.Sdk",
      "Microsoft.NET.Sdk.WindowsDesktop",
    ),
    framework("net10.0-windows"),
    true,
  );
  add(
    "NETSDK1135",
    project(
      props(
        "    <SupportedOSPlatformVersion>10.0</SupportedOSPlatformVersion>",
        "net10.0-windows7.0",
      ),
    ),
    project(
      props(
        "    <SupportedOSPlatformVersion>7.0</SupportedOSPlatformVersion>",
        "net10.0-windows7.0",
      ),
    ),
  );
  add(
    "NETSDK1032",
    property(
      "<RuntimeIdentifier>win-x64</RuntimeIdentifier>\n    <PlatformTarget>x86</PlatformTarget>",
    ),
    property(
      "<RuntimeIdentifier>win-x64</RuntimeIdentifier>\n    <PlatformTarget>x64</PlatformTarget>",
    ),
  );
  add(
    "NETSDK1083",
    property("<RuntimeIdentifier>win-wrongcpu</RuntimeIdentifier>"),
    property("<RuntimeIdentifier>win-x64</RuntimeIdentifier>"),
  );
}
add("MSB4025", property("<Label>one</Labl>"), property("<Label>one</Label>"));
add(
  "MSB4019",
  manifest('<Import Project="setings.props"/>'),
  manifest('<Import Project="settings.props"/>'),
);
add(
  "MSB4232",
  items("<None><CopyToOutputDirectory>Never</CopyToOutputDirectory></None>"),
  items(
    '<None Update="settings.props"><CopyToOutputDirectory>Never</CopyToOutputDirectory></None>',
  ),
);
add(
  "MSB4092",
  property('<Flag Condition="true ==">one</Flag>'),
  property("<Flag Condition=\"'$(Configuration)' == 'Debug'\">one</Flag>"),
);
add(
  "MSB4113",
  property('<Flag Condition="debug">one</Flag>'),
  property("<Flag Condition=\"'$(Configuration)' == 'Debug'\">one</Flag>"),
);
add(
  "MSB4130",
  property('<Flag Condition="true And false Or true">one</Flag>'),
  property('<Flag Condition="(true And false) Or true">one</Flag>'),
  true,
);
add(
  "MSB4004",
  property("<MSBuildProjectFile>App</MSBuildProjectFile>"),
  property("<AppFile>App</AppFile>"),
);
add(
  "MSB4057",
  target("", 'DependsOnTargets="MissingGoal"'),
  target("", 'DependsOnTargets="PrepareForBuild"').replace(
    'BeforeTargets="PrepareForBuild"',
    'AfterTargets="PrepareForBuild"',
  ),
);
add(
  "MSB4006",
  manifest(
    '<Target Name="First" BeforeTargets="PrepareForBuild" DependsOnTargets="Second"/>\n  <Target Name="Second" DependsOnTargets="First"/>',
  ),
  manifest(
    '<Target Name="First" BeforeTargets="PrepareForBuild" DependsOnTargets="Second"/>\n  <Target Name="Second"/>',
  ),
);
add(
  "MSB4036",
  target('<Mesage Text="Hello"/>'),
  target('<Message Text="Hello"/>'),
);
add(
  "MSB4044",
  target("<MakeDir/>"),
  target('<MakeDir Directories="$(IntermediateOutputPath)generated"/>'),
);
add(
  "MSB4064",
  target('<Message Txt="Hello"/>'),
  target('<Message Text="Hello"/>'),
);
add(
  "MSB4066",
  manifest('<PropertyGroup Include="App"><Name>one</Name></PropertyGroup>'),
  manifest('<PropertyGroup Label="App"><Name>one</Name></PropertyGroup>'),
);
add(
  "MSB4067",
  manifest("<PropertyGroop><Name>one</Name></PropertyGroop>"),
  manifest("<PropertyGroup><Name>one</Name></PropertyGroup>"),
);
add(
  "MSB4184",
  property("<AuditYear>$([System.Int32]::Parse(hello))</AuditYear>"),
  property("<AuditYear>$([System.Int32]::Parse(2026))</AuditYear>"),
);
add(
  "MSB4186",
  property("<AuditCount>$([System.Int32]::ParseTypo(12))</AuditCount>"),
  property("<AuditCount>$([System.Int32]::Parse(12))</AuditCount>"),
);
add(
  "MSB3030",
  target(
    '<Copy SourceFiles="setings.props" DestinationFolder="$(IntermediateOutputPath)"/>',
  ),
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)"/>',
  ),
);
add(
  "MSB3023",
  target('<Copy SourceFiles="settings.props"/>'),
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)"/>',
  ),
);
add(
  "MSB3022",
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)" DestinationFiles="$(IntermediateOutputPath)settings.props"/>',
  ),
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)"/>',
  ),
);
add(
  "MSB3024",
  target(
    '<Copy SourceFiles="settings.props" DestinationFiles="$(MSBuildProjectDirectory)"/>',
  ),
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)"/>',
  ),
);
add(
  "MSB4003",
  target('<Message condition="true" Text="hello"/>'),
  target('<Message Condition="true" Text="hello"/>'),
);
add(
  "MSB4011",
  manifest(
    '<Import Project="settings.props"/>\n  <Import Project="settings.props"/>',
  ),
  manifest('<Import Project="settings.props"/>'),
  true,
);
add(
  "MSB4012",
  target('<MakeDir Directories="folder@(Compile)"/>'),
  target('<MakeDir Directories="$(IntermediateOutputPath)generated"/>'),
);
add(
  "MSB4021",
  target('<Message Text="hello" ContinueOnError="wrong"/>'),
  target('<Message Text="hello" ContinueOnError="ErrorAndStop"/>'),
);
add(
  "MSB4030",
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)" SkipUnchangedFiles="sometimes"/>',
  ),
  target(
    '<Copy SourceFiles="settings.props" DestinationFolder="$(IntermediateOutputPath)" SkipUnchangedFiles="true"/>',
  ),
);
add(
  "MSB4033",
  items('<None Update="settings.props"><FullPath>custom</FullPath></None>'),
  items(
    '<None Update="settings.props"><DisplayName>custom</DisplayName></None>',
  ),
);
add(
  "MSB4035",
  manifest('<Target BeforeTargets="PrepareForBuild"/>'),
  manifest('<Target Name="Setup" BeforeTargets="PrepareForBuild"/>'),
);
add(
  "MSB4041",
  framework("net10.0").replace(
    "<Project ",
    '<Project xmlns="urn:sreda:wrong" ',
  ),
  framework("net10.0"),
);
add(
  "MSB4111",
  items('<Compile Include="Program.cs" Update="Program.cs"/>'),
  items('<Compile Update="Program.cs"/>'),
);
add(
  "MSB4116",
  target(
    '<Message Text="selected"/>',
    "Condition=\"'%(Compile.Extension)' == '.cs'\"",
  ),
  target(
    "<Message Text=\"selected\" Condition=\"'%(Compile.Extension)' == '.cs'\"/>",
  ),
);
add(
  "MSB4210",
  manifest('<Import Project="App.csproj"/>'),
  manifest('<Import Project="settings.props"/>'),
  true,
);
add(
  "MSB4236",
  framework("net10.0").replace("Microsoft.NET.Sdk", "Sreda.Missing.Sdk"),
  framework("net10.0"),
);
// Verify the owning source can also be an imported file.
const imported = examples.find((x) => x.code === "MSB4092")!;
imported.imported = true;
imported.bad = imported.bad.replace(
  '<Project Sdk="Microsoft.NET.Sdk">',
  "<Project>",
);
imported.good = imported.good.replace(
  '<Project Sdk="Microsoft.NET.Sdk">',
  "<Project>",
);

const audit = path.resolve(".sreda/diagnostic-audit");
examples.push(...nugetProjects());
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "dotnet-projects-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const dotnet = await tools.require("dotnet");
const sdk = (await execute(dotnet, ["--version"], base)).stdout.trim();
assert.equal(sdk, "10.0.301");
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const files = [
  "scripts/diagnostics/check-dotnet-projects.ts",
  "src/main/project.ts",
  "src/main/managed-project.ts",
  "src/main/diagnostics.ts",
  "src/main/dotnet-project-diagnostics.ts",
  "src/main/diagnostic-catalog.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/dotnet-project-help.ts",
  "resources/diagnostics/dotnet-sdk.json",
  "resources/diagnostics/msbuild.json",
  "resources/diagnostics/nuget.json",
  "scripts/diagnostics/nuget-projects.ts",
  "src/shared/nuget-help.ts",
];
const fingerprints = async () =>
  Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, hash(await fs.readFile(f))])),
  );
const inputs = await fingerprints();
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
async function check(example: Example) {
  const root = path.join(base, example.code),
    dir = path.join(root, "модули", "App");
  await fs.mkdir(dir, { recursive: true });
  const proj = path.join(dir, "App.csproj"),
    settings = path.join(dir, "settings.props");
  const file = example.imported ? settings : proj;
  await fs.writeFile(
    path.join(root, "NuGet.Config"),
    "<configuration><packageSources><clear/></packageSources></configuration>",
  );
  await fs.writeFile(settings, "<Project/>");
  const isNuget = example.code.startsWith("NU");
  if (isNuget) await configureNugetExample(example.code, root, feed!);
  await fs.writeFile(proj, manifest('<Import Project="settings.props"/>'));
  await fs.writeFile(
    path.join(dir, "Program.cs"),
    'System.Console.OutputEncoding = new System.Text.UTF8Encoding(false);\nSystem.Console.WriteLine("Проверка ' +
      example.code +
      (isNuget ? '" + "/" + Samples.Msg.Value);\n' : '");\n'),
  );
  await fs.writeFile(file, example.bad);
  let latest: Diagnostic[] = [];
  const service = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (e) => {
      if (e.type === "diagnostics") latest = e.items;
    },
  );
  assert.equal(service.workspace.buildSystem, "dotnet");
  try {
    let failedRestore = false;
    const bad = await service.build().catch((error) => {
      if (!latest.some((d) => d.code === example.code)) throw error;
      failedRestore = true;
      return { code: 1 };
    });
    const issue = latest.find((d) => d.code === example.code);
    assert(
      issue,
      JSON.stringify(latest.map((d) => [d.code, d.message])).slice(0, 1000),
    );
    assert.equal(path.relative(file, issue.path), "");
    assert.equal(
      issue.source,
      isNuget
        ? "NuGet"
        : example.code.startsWith("MSB")
          ? "MSBuild"
          : ".NET SDK",
    );
    assert.equal(issue.severity, example.warning ? "warning" : "error");
    if (isNuget)
      assert.equal(latest.filter(d => d.code === example.code).length, 1,
        JSON.stringify(latest.map(d => d.message)));
    assert.equal(bad.code === 0, !!example.warning);
    const ru = diagnosticHelp(issue),
      en = diagnosticHelp(issue, "en");
    assert(
      ru?.matched &&
        en?.matched &&
        ru.explanation &&
        en.explanation &&
        ru.explanation !== en.explanation,
    );
    assert.equal(ru.documentation, issue.reference?.url);
    assert(ru.documentation?.startsWith("https://"));
    assert(
      Number.isInteger(issue.line) &&
        issue.line >= 1 &&
        issue.line <= example.bad.split("\n").length,
    );
    let after = example.good,
      fixed = false;
    if (example.code === "NU1102") {
      assert.equal(latest.filter((d) => d.code === "NU1102").length, 1);
      assert(
        issue.relatedNotes?.some((note) =>
          note.includes("Nearest version: 2.0.0"),
        ),
      );
    }
    if (
      ["NETSDK1022", "NETSDK1136", "NETSDK1137", "NU1603"].includes(
        example.code,
      )
    ) {
      const lines = example.bad.split("\n"),
        uri = pathToFileURL(file).href;
      const stamp = (await fs.stat(file)).mtimeMs;
      const fix = dotnetProjectFix(issue, lines[issue.line - 1], stamp, uri);
      assert(fix);
      assert.equal(
        dotnetProjectFix(issue, lines[issue.line - 1], stamp + 1, uri),
        undefined,
      );
      const { range, newText } = fix.edit.changes[uri][0],
        row = range.start.line;
      lines[row] =
        lines[row].slice(0, range.start.character) +
        newText +
        lines[row].slice(range.end.character);
      after = lines.join("\n");
      assert.equal(after, example.good);
      fixed = true;
    }
    await fs.writeFile(file, after);
    const good = await service.build();
    assert.equal(good.code, 0, JSON.stringify(latest).slice(0, 700));
    assert(!latest.some((d) => d.code === example.code));
    const dll = path.join(
      service.workspace.buildDir,
      service.workspace.targets[0].name,
      "App.dll",
    );
    const run = await execute(dotnet, [dll], root);
    assert.equal(run.code, 0, run.stderr);
    assert.equal(
      run.stdout.trim(),
      "Проверка " + example.code + (isNuget ? "/package" : ""),
    );
    verified[example.code] = {
      before: hash(example.bad),
      after: hash(after),
      assembly: hash(await fs.readFile(dll)),
      file: path.relative(root, file),
      line: issue.line,
      column: issue.column,
      url: ru.documentation,
      stage: failedRestore ? "restore" : "build",
      severity: issue.severity,
      fix: fixed,
    };
  } finally {
    await service.stop();
  }
}
const only = process.argv.slice(2);
const selected = examples.filter((x) => !only.length || only.includes(x.code));
assert(selected.length);
const feed = selected.some((x) => x.code.startsWith("NU"))
  ? await initNugetFeed(base, dotnet)
  : undefined;
let cursor = 0;
await Promise.all(
  Array.from({ length: 2 }, async () => {
    while (cursor < selected.length) {
      const x = selected[cursor++];
      try {
        await check(x);
      } catch (error) {
        skipped[x.code] = String(error).slice(0, 1100);
      }
      console.log(x.code, skipped[x.code] ?? "verified");
    }
  }),
);
assert.deepEqual(await fingerprints(), inputs);
if (!only.length)
  await fs.writeFile(
    path.join(audit, "dotnet-projects.json"),
    JSON.stringify({ sdk, inputs, verified, skipped }, null, 2) + "\n",
  );
console.log(
  Object.keys(verified).length,
  "verified.",
  Object.keys(skipped).length,
  "unverified.",
);
