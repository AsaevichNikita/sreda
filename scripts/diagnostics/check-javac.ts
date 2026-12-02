import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { mavenCommand } from "../../src/main/managed-project";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import {
  javacWarnings,
  javacLintManual,
} from "../../src/shared/javac-warnings";
import type { Diagnostic } from "../../src/shared/types";

const samples = [
  [
    "cast",
    'String name() { return (String) "Ada"; }',
    'String name() { return "Ada"; }',
  ],
  [
    "deprecation",
    "int year(java.util.Date d) { return d.getYear()+1900; }",
    "int year(java.util.Date d) { return d.toInstant().atZone(java.time.ZoneId.systemDefault()).getYear(); }",
  ],
  [
    "dep-ann",
    "/** @deprecated use next instead */\npublic int old(){return next();}\nint next(){return 1;}",
    "/** @deprecated use next instead */\n@Deprecated public int old(){return next();}\nint next(){return 1;}",
  ],
  [
    "divzero",
    "int divide(int n){return n / 0;}",
    "int divide(int n){return n / 2;}",
  ],
  [
    "empty",
    "void show(boolean yes){if(yes); System.out.println(yes);}",
    "void show(boolean yes){if(yes) System.out.println(yes);}",
  ],
  [
    "fallthrough",
    "void show(int n){switch(n){case 1: n++; case 2: System.out.println(n);}}",
    "void show(int n){switch(n){case 1: n++; break; case 2: System.out.println(n);}}",
  ],
  [
    "finally",
    "int sample(){try {return 1;} finally {return 2;}}",
    'int sample(){try {return 1;} finally {System.out.println("done");}}',
  ],
  [
    "lossy-conversions",
    "int add(int value, double delta){value+=delta; return value;}",
    "double add(double value,double delta){value+=delta; return value;}",
  ],
  ["rawtypes", "java.util.List values;", "java.util.List<String> values;"],
  [
    "removal",
    "Integer boxed(int n){return new Integer(n);}",
    "Integer boxed(int n){return Integer.valueOf(n);}",
  ],
  [
    "serial",
    "static class Saved implements java.io.Serializable { int n; }",
    "static class Saved implements java.io.Serializable { private static final long serialVersionUID=1L; int n; }",
  ],
  [
    "static",
    "static int n; int read(Main other){return other.n;}",
    "static int n; int read(Main other){return Main.n;}",
  ],
  [
    "strictfp",
    "strictfp double half(double x){return x/2;}",
    "double half(double x){return x/2;}",
  ],
  [
    "synchronization",
    "Integer lock=42; void read(){synchronized(lock){System.out.print(lock);}}",
    "final Object lock=new Object(); void read(){synchronized(lock){System.out.print(42);}}",
  ],
  [
    "text-blocks",
    'String words="""\n    ready  \n    """;',
    'String words="""\n    ready\\s\\s\n    """;',
  ],
  [
    "this-escape",
    "public Main(){initialize();} protected void initialize(){}",
    "public Main(){initialize();} private void initialize(){}",
  ],
  [
    "try",
    'void read() throws Exception {try(var in=new java.io.StringReader("a")){in.read(); in.close();}}',
    'void read() throws Exception {try(var in=new java.io.StringReader("a")){in.read();}}',
  ],
  [
    "unchecked",
    "java.util.List<String> strings(Object values){return (java.util.List<String>)values;}",
    "java.util.List<String> strings(java.util.List<String> values){return values;}",
  ],
  [
    "varargs",
    "@SafeVarargs static <T> T[] expose(T... args){return args;}",
    "static <T> java.util.List<T> expose(java.util.List<T> args){return java.util.List.copyOf(args);}",
  ],
  [
    "unreachable",
    'int health(){return 1; System.out.println("mem");}',
    'int health(){System.out.println("mem"); return 1;}',
  ],
  [
    "java-symbol",
    "ArrayList<String> names = new java.util.ArrayList<>();",
    "java.util.ArrayList<String> names = new java.util.ArrayList<>();",
  ],
  [
    "java-definite-assignment",
    "int size(boolean full){int value; if(full) value=10; return value;}",
    "int size(boolean full){int value; if(full) value=10; else value=0; return value;}",
  ],
];
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "javac-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const binary = await tools.require("javac");
const version = await execute(binary, ["-version"], root);
assert.equal(version.code, 0);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const verified: Record<
  string,
  { before: string; after: string; url: string; severity: string }
> = {};
for (const [key, before, after] of samples) {
  const dir = path.join(root, key);
  await fs.mkdir(dir);
  const file = path.join(dir, "Main.java");
  const source = (member: string) =>
    "public class Main {\n public static void main(String[] args) {}\n " +
    member +
    "\n}\n";
  await fs.writeFile(file, source(before));
  let published: Diagnostic[] = [];
  const service = new ProjectService(
    await inspectWorkspace(dir),
    tools,
    (e) => {
      if (e.type === "diagnostics") published = e.items;
    },
  );
  const invalid = await service.build();
  const warning = javacWarnings.has(key);
  const id = warning ? "javac/" + key : key;
  const issue = published.find(
    (d) =>
      d.path === file && d.source === "javac" && diagnosticHelp(d)?.id === id,
  );
  const help = issue && diagnosticHelp(issue);
  const en = issue && diagnosticHelp(issue, "en");
  assert(
    issue && help?.matched && en?.matched && help.documentation,
    key + " " + JSON.stringify(invalid),
  );
  assert(
    (warning ? invalid.code === 0 : invalid.code !== 0) &&
      issue.severity === (warning ? "warning" : "error") &&
      issue.line >= 3 &&
      issue.column > 1,
    key,
  );
  if (warning) assert.equal(help.documentation, javacLintManual);
  if (key === "java-symbol") {
    assert(
      issue.relatedNotes?.some((note) => note.includes("class ArrayList")),
    );
    assert(issue.relatedNotes?.some((note) => note.includes("class Main")));
  }
  await fs.writeFile(file, source(after));
  const corrected = await service.build();
  assert.equal(corrected.code, 0, JSON.stringify(corrected));
  assert(
    !published.some((d) => d.severity === "error" || d.severity === "warning"),
    key + " correction still emits diagnostics",
  );
  verified[key] = {
    before: sha(source(before)),
    after: sha(source(after)),
    url: help.documentation,
    severity: issue.severity,
  };
  console.log(key, "verified");
}
const guidanceSha = sha(
  await fs.readFile("src/shared/javac-warnings.ts", "utf8"),
);
const mavenVersion = "3.16.0";
const mavenRoot = path.join(root, "maven");
await fs.mkdir(mavenRoot);
await fs.writeFile(
  path.join(mavenRoot, "pom.xml"),
  `<project>
  <modelVersion>4.0.0</modelVersion><groupId>local.sreda</groupId><artifactId>lint</artifactId><version>1</version>
  <properties><maven.compiler.release>21</maven.compiler.release><project.build.sourceEncoding>UTF-8</project.build.sourceEncoding></properties>
  <build><plugins><plugin>
    <groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><version>${mavenVersion}</version>
    <configuration><showWarnings>true</showWarnings><compilerArgs><arg>-Xlint:all</arg></compilerArgs></configuration>
  </plugin></plugins></build>
</project>`,
);
const warnings = samples.filter(([key]) => javacWarnings.has(key));
const maven = await mavenCommand(tools, mavenRoot, [
  "-Dmaven.repo.local=" + path.resolve(".sreda/diagnostic-sources/spring-m2"),
  "org.apache.maven.plugins:maven-compiler-plugin:" + mavenVersion + ":compile",
]);
const env = await tools.environment();
const mavenProof: Record<
  string,
  { before: string; after: string; url: string }
> = {};
for (const corrected of [false, true]) {
  const inputs = new Map<string, { file: string; hash: string }>();
  for (const [key, bad, good] of warnings) {
    const pkg = "example_" + key.replaceAll("-", "_");
    const member = corrected ? good : bad;
    const input =
      "package " + pkg + ";\npublic class Main {\n" + member + "\n}\n";
    const dir = path.join(mavenRoot, "src/main/java", pkg);
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, "Main.java");
    await fs.writeFile(file, input);
    inputs.set(key, { file, hash: sha(input) });
  }
  const result = await execute(maven.command, maven.args, mavenRoot, { env });
  const log = result.stdout + "\n" + result.stderr;
  await fs.writeFile(
    path.join(mavenRoot, corrected ? "after.log" : "before.log"),
    log,
  );
  assert.equal(result.code, 0, log.slice(-3500));
  assert(
    log.includes("Compiling " + warnings.length + " source files with javac"),
    "Maven must recompile every fixture in both passes",
  );
  const issues = parseDiagnostics(log, mavenRoot);
  if (corrected)
    assert(
      !issues.some((d) => d.severity === "error" || d.severity === "warning"),
      log,
    );
  for (const [key, input] of inputs) {
    if (corrected) {
      mavenProof[key].after = input.hash;
    } else {
      const issue = issues.find(
        (d) => d.source === "javac" && d.path === input.file && d.code === key,
      );
      assert(
        issue &&
          issue.line >= 2 &&
          issue.column >= 1 &&
          issue.severity === "warning",
        key + " " + JSON.stringify(issues),
      );
      assert.equal(diagnosticHelp(issue)?.documentation, javacLintManual);
      assert.equal(diagnosticHelp(issue)?.id, "javac/" + key);
      mavenProof[key] = { before: input.hash, after: "", url: javacLintManual };
    }
  }
}
console.log(
  "Maven Compiler Plugin",
  mavenVersion,
  Object.keys(mavenProof).length,
  "verified warning categories",
);
await fs.writeFile(
  path.join(audit, "javac.json"),
  JSON.stringify(
    {
      version: (version.stdout + version.stderr).trim(),
      guidanceSha,
      verified,
      maven: { version: mavenVersion, verified: mavenProof },
    },
    null,
    2,
  ) + "\n",
);
