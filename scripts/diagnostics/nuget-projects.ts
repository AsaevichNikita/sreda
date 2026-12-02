import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execute } from "../../src/main/process";

const id = "Sreda.Sample";
const ref = (name: string, version?: string) =>
  '    <PackageReference Include="' +
  name +
  '"' +
  (version === undefined ? "" : ' Version="' + version + '"') +
  "/>";
const manifest = (references: string, property = "") =>
  '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net10.0</TargetFramework>\n' +
  property +
  "\n  </PropertyGroup>\n  <ItemGroup>\n" +
  references +
  "\n  </ItemGroup>\n</Project>\n";

export function nugetProjects() {
  const normal = manifest(ref(id, "1.0.0"));
  const windowsLibrary = manifest(
    '    <ProjectReference Include="../../../packages/Sreda.Platform-2.0.0/Package.csproj"/>',
  );
  const cases = [
    { code: "NU1100", bad: manifest(ref("Sreda.Typo", "1.0.0")), good: normal },
    {
      code: "NU1108",
      bad: manifest(
        ref(id, "1.0.0"),
        "    <PackageId>Sreda.Sample</PackageId>",
      ),
      good: normal,
    },
    {
      code: "NU1201",
      bad: windowsLibrary,
      good: windowsLibrary.replace(
        "net10.0</TargetFramework>",
        "net10.0-windows</TargetFramework>",
      ),
    },
    { code: "NU1015", bad: manifest(ref(id)), good: normal },
    { code: "NU1101", bad: manifest(ref(id + ".Typo", "1.0.0")), good: normal },
    { code: "NU1102", bad: manifest(ref(id, "9.0.0")), good: normal },
    {
      code: "NU1103",
      bad: manifest(ref("Sreda.Preview", "2.0.0")),
      good: manifest(ref("Sreda.Preview", "2.1.0-beta.1")),
    },
    {
      code: "NU1202",
      bad: manifest(ref("Sreda.Platform", "2.0.0")),
      good: manifest(ref("Sreda.Platform", "1.0.0")),
    },
    {
      code: "NU1301",
      bad: manifest(
        ref(id, "1.0.0"),
        "    <RestoreSources>$(MSBuildProjectDirectory)/missing-feed</RestoreSources>",
      ),
      good: normal,
    },
    {
      code: "NU1504",
      bad: manifest(ref(id, "1.0.0") + "\n" + ref(id, "1.0.0")),
      good: normal,
      warning: true,
    },
    {
      code: "NU1603",
      bad: manifest(ref(id, "0.8.0")),
      good: normal,
      warning: true,
    },
    {
      code: "NU1604",
      bad: manifest(ref(id, "(,1.0.0]")),
      good: normal,
      warning: true,
    },
    {
      code: "NU1605",
      bad: manifest(ref("Sreda.Parent", "1.0.0") + "\n" + ref(id, "1.0.0")),
      good: manifest(ref("Sreda.Parent", "1.0.0") + "\n" + ref(id, "2.0.0")),
    },
    { code: "NU1008", bad: normal, good: manifest(ref(id)) },
    {
      code: "NU1010",
      bad: manifest(ref("Sreda.Sample.Typo")),
      good: manifest(ref(id)),
    },
  ];
  return cases;
}

export async function initNugetFeed(base: string, dotnet: string) {
  const dir = path.join(base, "packages"),
    feed = path.join(dir, "feed");
  await fs.mkdir(feed, { recursive: true });
  await fs.writeFile(
    path.join(dir, "NuGet.Config"),
    '<configuration><packageSources><clear/><add key="local" value="feed"/></packageSources></configuration>',
  );
  async function pack(
    name: string,
    version: string,
    target: string,
    dependency = false,
  ) {
    const lib = path.join(dir, name + "-" + version);
    await fs.mkdir(lib);
    const proj = path.join(lib, "Package.csproj");
    const xml =
      '<Project Sdk="Microsoft.NET.Sdk">\n<PropertyGroup><TargetFramework>' +
      target +
      "</TargetFramework><PackageId>" +
      name +
      "</PackageId><Version>" +
      version +
      "</Version><RestorePackagesPath>../cache</RestorePackagesPath></PropertyGroup>" +
      (dependency ? "<ItemGroup>" + ref(id, "2.0.0") + "</ItemGroup>" : "") +
      "</Project>";
    await fs.writeFile(proj, xml);
    await fs.writeFile(
      path.join(lib, "Data.cs"),
      dependency
        ? "namespace Parent; public static class Library { public static string Value => Samples.Msg.Value; }"
        : 'namespace Samples; public static class Msg { public static string Value => "package"; }',
    );
    const result = await execute(
      dotnet,
      ["pack", proj, "--output", feed, "--nologo"],
      lib,
    );
    assert.equal(result.code, 0, result.stdout + result.stderr);
  }
  await pack(id, "1.0.0", "net10.0");
  await pack(id, "2.0.0", "net10.0");
  await pack("Sreda.Platform", "1.0.0", "net10.0");
  await pack("Sreda.Platform", "2.0.0", "net10.0-windows");
  await pack("Sreda.Preview", "2.1.0-beta.1", "net10.0");
  await pack("Sreda.Parent", "1.0.0", "net10.0", true);
  return feed;
}

export async function configureNugetExample(
  code: string,
  root: string,
  feed: string,
) {
  const relative = path
    .relative(root, feed)
    .replaceAll("\\", "/")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  const mapping =
    code === "NU1100"
      ? '<packageSourceMapping><packageSource key="local"><package pattern="Sreda.Sample"/></packageSource></packageSourceMapping>'
      : "";
  await fs.writeFile(
    path.join(root, "NuGet.Config"),
    '<configuration><packageSources><clear/><add key="local" value="' +
      relative +
      '"/></packageSources>' +
      mapping +
      "</configuration>",
  );
  if (code === "NU1008" || code === "NU1010")
    await fs.writeFile(
      path.join(root, "Directory.Packages.props"),
      '<Project><PropertyGroup><ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally></PropertyGroup><ItemGroup><PackageVersion Include="Sreda.Sample" Version="1.0.0"/></ItemGroup></Project>',
    );
}
