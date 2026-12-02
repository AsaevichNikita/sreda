import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { mavenCommand } from "../../src/main/managed-project";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { mavenModelRules, mavenValueFixes } from "../../src/shared/maven-model";

const dir = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(dir, { recursive: true });
const root = await fs.mkdtemp(path.join(dir, "maven-model-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const versionCmd = await mavenCommand(tools, root, ["--version"]);
const info = await execute(versionCmd.command, versionCmd.args, root);
const version = /Apache Maven (\d+\.\d+\.\d+)/.exec(info.stdout)?.[1];
assert.equal(version, "3.9.11");
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const files = [
  "scripts/diagnostics/check-maven-model.ts",
  "src/main/project.ts",
  "src/main/managed-project.ts",
  "src/main/maven-diagnostics.ts",
  "src/shared/maven-model.ts",
  "src/shared/diagnostic-help.ts",
];
const fingerprints = async () =>
  Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
const inputs = await fingerprints();
const pom = (id: string, extra: string) =>
  [
    "<project>",
    "  <modelVersion>4.0.0</modelVersion>",
    "  <groupId>local.sreda</groupId>",
    "  <artifactId>" + id + "</artifactId>",
    "  <version>1</version>",
    extra,
    "</project>",
    "",
  ].join("\n");
const aggregator =
  "  <packaging>pom</packaging> <!-- модули -->\n  <modules><module>java-lib</module></modules>";
const dep = (extra: string) =>
  "<dependency><groupId>org.slf4j</groupId><artifactId>slf4j-api</artifactId>" +
  extra +
  "</dependency>";
const deps = (s: string) =>
  "  <dependencies>\n    " + s + "\n  </dependencies>";
const ver = "<version>1.7.36</version>";
const bom = (extra: string) =>
  "  <dependencyManagement><dependencies>\n    <dependency><groupId>org.junit</groupId><artifactId>junit-bom</artifactId><version>5.11.4</version><scope>import</scope>" +
  extra +
  "</dependency>\n  </dependencies></dependencyManagement>";
const plug = (inner: string) =>
  "<plugin><artifactId>maven-compiler-plugin</artifactId>" +
  inner +
  "</plugin>";
const plugins = (text: string) =>
  "  <build><plugins>\n    " + text + "\n  </plugins></build>";
const pluginVer = "<version>3.13.0</version>";
const goodDep = deps(dep(ver));
const cases: [string, string, string][] = [];
function fragment(id: string, bad: string, good: string) {
  cases.push([
    id,
    pom("part", aggregator + "\n" + bad),
    pom("part", aggregator + "\n" + good),
  ]);
}
function replace(id: string, search: string, wrong: string) {
  const good = pom("part", aggregator);
  assert(good.includes(search));
  cases.push([id, good.replace(search, wrong), good]);
}
replace("aggregator-packaging", "<packaging>pom", "<packaging>jar");
replace(
  "duplicate-module",
  "<module>java-lib</module>",
  "<module>java-lib</module><module>java-lib</module>",
);
replace(
  "missing-module",
  "<module>java-lib</module>",
  "<module>java-lbi</module>",
);
replace("invalid-id", "<artifactId>part", "<artifactId>part invalid");
replace("model-version", "<modelVersion>4.0.0", "<modelVersion>3.0.0");
replace(
  "xml-tag",
  "<version>1</version>",
  "<versoin>1</versoin>\n  <version>1</version>",
);
replace("xml-end-tag", "<version>1</version>", "<version>1</ver>");
fragment("duplicate-dependency", deps(dep(ver) + "\n    " + dep(ver)), goodDep);
fragment("dependency-version", deps(dep("")), goodDep);
fragment(
  "dependency-scope",
  deps(dep(ver + "<scope>compil</scope>")),
  deps(dep(ver + "<scope>compile</scope>")),
);
fragment(
  "self-dependency",
  deps(
    "<dependency><groupId>local.sreda</groupId><artifactId>part</artifactId><version>1</version><type>pom</type></dependency>",
  ),
  "",
);
fragment("import-type", bom("<type>jar</type>"), bom("<type>pom</type>"));
fragment(
  "import-classifier",
  bom("<type>pom</type><classifier>bin</classifier>"),
  bom("<type>pom</type>"),
);
fragment(
  "system-path-scope",
  deps(
    dep(ver + "<scope>compile</scope><systemPath>/local/lib.jar</systemPath>"),
  ),
  goodDep,
);
fragment("dynamic-version", deps(dep("<version>LATEST</version>")), goodDep);
fragment(
  "duplicate-plugin",
  plugins(plug(pluginVer) + "\n    " + plug(pluginVer)),
  plugins(plug(pluginVer)),
);
const exec = "<execution><id>check</id></execution>";
fragment(
  "duplicate-execution",
  plugins(plug(pluginVer + "<executions>" + exec + exec + "</executions>")),
  plugins(plug(pluginVer + "<executions>" + exec + "</executions>")),
);
fragment("plugin-version", plugins(plug("")), plugins(plug(pluginVer)));
const profile = "<profile><id>build</id></profile>";
fragment(
  "duplicate-profile",
  "  <profiles>" + profile + profile + "</profiles>",
  "  <profiles>" + profile + "</profiles>",
);
const repo =
  "<repository><id>local-mirror</id><url>file:///repo</url></repository>";
fragment(
  "duplicate-repository",
  "  <repositories>" + repo + repo + "</repositories>",
  "  <repositories>" + repo + "</repositories>",
);
fragment(
  "parent-self",
  "  <parent><groupId>local.sreda</groupId><artifactId>part</artifactId><version>1</version></parent>",
  "",
);
replace(
  "repeated-tag",
  "<version>1</version>",
  "<version>1</version><version>2</version>",
);
replace("project-coordinate", "<groupId>local.sreda</groupId>", "");
replace(
  "coordinate-expression",
  "<artifactId>part</artifactId>",
  "<artifactId>${artifact.name}</artifactId>\n  <properties><artifact.name>part</artifact.name></properties>",
);
const repository = (s: string) =>
  "  <repositories><repository>" + s + "</repository></repositories>";
const addr = "<url>file:///repo</url>";
fragment(
  "repository-reserved",
  repository("<id>local</id>" + addr),
  repository("<id>cache-mirror</id>" + addr),
);
fragment(
  "repository-url",
  repository("<id>mirror</id>"),
  repository("<id>mirror</id>" + addr),
);
fragment(
  "repository-layout",
  repository("<id>mirror</id>" + addr + "<layout>legacy</layout>"),
  repository("<id>mirror</id>" + addr),
);
fragment(
  "boolean",
  deps(dep(ver + "<optional>sometimes</optional>")),
  deps(dep(ver + "<optional>true</optional>")),
);
fragment(
  "resource-directory",
  "  <build><resources><resource><filtering>false</filtering></resource></resources></build>",
  "  <build><resources><resource><directory>src/main/resources</directory><filtering>false</filtering></resource></resources></build>",
);
fragment(
  "system-path-absolute",
  deps(dep(ver + "<scope>system</scope><systemPath>jars/api.jar</systemPath>")),
  goodDep,
);
const parent =
  "<parent><groupId>local.sreda</groupId><artifactId>root</artifactId><version>1</version>";
fragment(
  "unresolved-parent",
  parent + "<relativePath>wrong.xml</relativePath></parent>",
  parent + "<relativePath>../pom.xml</relativePath></parent>",
);
assert.deepEqual(
  cases.map((c) => c[0]).sort(),
  mavenModelRules.map((r) => r.id).sort(),
);
const selected = process.argv
  .find((x) => x.startsWith("--only="))
  ?.slice(7)
  .split(",");
const queue = cases.filter(([code]) => !selected || selected.includes(code));
assert(queue.length);
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
const cachedRepo = path.resolve(".sreda/diagnostic-sources/spring-m2");
async function check([id, before, after]: (typeof cases)[number]) {
  const project = path.join(root, id),
    part = path.join(project, "nested"),
    leaf = path.join(part, "java-lib"),
    file = path.join(part, "pom.xml");
  await fs.mkdir(path.join(leaf, "src/main/java"), { recursive: true });
  await fs.mkdir(path.join(project, ".mvn"));
  await fs.mkdir(path.join(project, ".sreda"));
  await fs.writeFile(path.join(project, ".mvn/maven.config"), "--offline\n");
  await fs.symlink(
    cachedRepo,
    path.join(project, ".sreda/m2"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await fs.writeFile(
    path.join(project, "pom.xml"),
    pom(
      "root",
      "  <packaging>pom</packaging>\n  <modules><module>nested</module></modules>",
    ),
  );
  await fs.writeFile(
    path.join(leaf, "pom.xml"),
    pom(
      "library",
      "  <properties><maven.compiler.release>17</maven.compiler.release></properties>",
    ),
  );
  const java = path.join(leaf, "src/main/java/Sum.java");
  await fs.writeFile(
    java,
    "public class Sum { public int sum(){ return 15+15; } }",
  );
  await fs.writeFile(file, before);
  let output = "";
  const p = new ProjectService(await inspectWorkspace(project), tools, (e) => {
    if (e.type === "output") output += e.text;
  });
  const build = async (phase: string) => {
    output = "";
    const result = await p.build();
    await fs.writeFile(path.join(project, phase + ".log"), output);
    await fs.writeFile(
      path.join(project, phase + ".json"),
      JSON.stringify(result.diagnostics, null, 2),
    );
    return result;
  };
  const bad = await build("before");
  const issues = bad.diagnostics.filter(
    (x) => x.source === "Maven" && x.code === id,
  );
  assert.equal(
    issues.length,
    1,
    "Expected one diagnostic; got " + issues.length,
  );
  const issue = issues[0];
  assert.equal(issue.path, file);
  if (id === "missing-module")
    assert(
      before.split("\n")[issue.line - 1].includes("<module>java-lbi</module>"),
    );
  const help = diagnosticHelp(issue),
    en = diagnosticHelp(issue, "en");
  assert(
    help?.matched &&
      help.explanation &&
      help.documentation === en?.documentation &&
      en?.explanation,
  );
  if (id === "plugin-version" && bad.code !== 0)
    assert(
      output.includes(
        "Error resolving version for plugin 'org.apache.maven.plugins:maven-compiler-plugin'",
      ),
    );
  else assert.equal(issue.severity === "error", bad.code !== 0);
  const alternatives: string[] = [];
  if (id === "aggregator-packaging" || id === "dependency-scope") {
    const lines = before.split("\n"),
      stamp = (await fs.stat(file)).mtimeMs;
    const line = lines[issue.line - 1];
    const actions = mavenValueFixes(issue, line, stamp, "doc");
    assert.equal(actions.length, id === "dependency-scope" ? 4 : 1);
    if (id === "dependency-scope") {
      for (const action of actions.filter((a) => !a.isPreferred)) {
        const edit = action.edit.changes.doc[0],
          alternate = [...lines];
        alternate[issue.line - 1] =
          line.slice(0, edit.range.start.character) +
          edit.newText +
          line.slice(edit.range.end.character);
        alternatives.push(alternate.join("\n"));
      }
    }
    const fix = actions.find((a) => a.isPreferred)?.edit.changes.doc[0];
    assert(fix);
    assert.equal(mavenValueFixes(issue, line, stamp + 1, "doc").length, 0);
    lines[issue.line - 1] =
      line.slice(0, fix.range.start.character) +
      fix.newText +
      line.slice(fix.range.end.character);
    assert.equal(lines.join("\n"), after);
  }
  await fs.writeFile(file, after);
  // Require a newly compiled class in the corrected reactor, even if the
  // warning allowed the first build to finish.
  await fs.writeFile(
    java,
    "public class Sum { public int sum(){ return 15+15; } public int revision(){return 2;} }",
  );
  const fixed = await build("after");
  assert.equal(fixed.code, 0, output.slice(-800));
  assert(
    !fixed.diagnostics.some((x) => x.code === id || x.severity === "error"),
  );
  const compiled = await fs.readFile(
    path.join(leaf, "target/classes/Sum.class"),
  );
  assert(compiled.includes(Buffer.from("revision")));
  for (const [index, alternate] of alternatives.entries()) {
    await fs.writeFile(file, alternate);
    const result = await build("alternate-" + index);
    assert.equal(result.code, 0);
    assert(
      !result.diagnostics.some((d) => d.code === id || d.severity === "error"),
    );
  }
  verified[id] = {
    before: sha(before),
    after: sha(after),
    url: help.documentation,
    severity: issue.severity,
    line: issue.line,
    column: issue.column,
    file: path.relative(project, file),
    bytecode: sha(compiled),
  };
}
let index = 0;
await Promise.all(
  [0, 1].map(async () => {
    while (index < queue.length) {
      const entry = queue[index++];
      try {
        await check(entry);
      } catch (e) {
        skipped[entry[0]] = e instanceof Error ? e.message : String(e);
      }
      console.log(entry[0], skipped[entry[0]] ?? "verified");
    }
  }),
);
assert.deepEqual(await fingerprints(), inputs);
await fs.writeFile(
  path.join(selected ? root : dir, "maven-model.json"),
  JSON.stringify({ version, inputs, verified, skipped }, null, 2) + "\n",
);
console.log(root, Object.keys(verified).length + " / " + queue.length);
if (selected && Object.keys(skipped).length) process.exitCode = 1;
