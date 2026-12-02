import test from "node:test";
import assert from "node:assert/strict";
import { javaQuickFixes } from "../src/main/java-fixes";
import { diagnosticHelp } from "../src/shared/diagnostic-help";
import { errorMessage } from "../src/shared/error-message";
import fs from "node:fs/promises";
import path from "node:path";
import { mavenModelDiagnostics } from "../src/main/maven-diagnostics";

test("a Maven warning follows its explicit parent origin and ambiguous reactor coordinates do not select a POM", async () => {
  await fs.mkdir(".sreda", { recursive: true });
  const root = await fs.mkdtemp(path.resolve(".sreda", "pom-origin-"));
  const folders = ["parent, shared", "first", "second"];
  for (const folder of folders) {
    await fs.mkdir(path.join(root, folder));
    await fs.writeFile(path.join(root, folder, "pom.xml"), "<project/>");
  }
  const parent = path.join(root, folders[0], "pom.xml");
  const warning =
    "'dependencies.dependency.scope' for x:y:jar must be one of [compile, test] but is 'tst'.";
  const log = [
    "[WARNING] Some problems were encountered while building the effective model for g:app:jar:1",
    "[WARNING] " + warning + " @ g:parent:1, " + parent + ", line 7, column 16",
    "[WARNING] " + warning + " @ line 4, column 11",
    "[INFO] ------< g:app >------",
    "[INFO]   from first/pom.xml",
    "[INFO] ------< g:app >------",
    "[INFO]   from second/pom.xml",
  ].join("\n");
  const items = mavenModelDiagnostics(log, root, Date.now());
  assert.deepEqual(
    items.map((d) => [d.path, d.line, d.column]),
    [
      [parent, 7, 16],
      ["", 4, 11],
    ],
  );
});

const uri = "file:///Main.java";
const diagnostic = (message: string, line: number) => ({
  message,
  severity: 1,
  range: { start: { line, character: 0 }, end: { line, character: 10 } },
});
test("Java fixes stay within the owning class and require a matching unreachable diagnostic", () => {
  const text =
    'class First { static void main(String[] args) {} }\r\nclass Second {\r\n  System.out.println("mem");\r\n}';
  assert.deepEqual(
    javaQuickFixes(uri, text, [diagnostic("Syntax error", 2)], 2, 2),
    [],
  );
  const reachable =
    "class Main { void health(boolean skip) {\n if (skip)\n   return;\n System.out.println(missing);\n} }";
  assert.deepEqual(
    javaQuickFixes(
      uri,
      reachable,
      [
        diagnostic("missing cannot be resolved", 3),
        diagnostic("Unreachable code", 8),
      ],
      3,
      3,
    ),
    [],
  );
  const outside = text.replace(
    "class Second {",
    "class Second {\r\n  static void main(String[] args) {}",
  );
  const [fix] = javaQuickFixes(
    uri,
    outside,
    [diagnostic("Syntax error", 3)],
    3,
    3,
  );
  assert.equal(fix.edit.changes[uri][1].range.start.line, 2);
  assert.match(fix.edit.changes[uri][1].newText, /^\r\n/);
  assert.equal(
    diagnosticHelp({
      path: "Second.java",
      line: 4,
      content: outside,
      message: "Syntax error",
    })?.id,
    "java-outside-method",
  );
});
test("diagnostic explanations retain the original tool and account for file context", () => {
  assert.equal(
    diagnosticHelp({ message: "Unreachable code", path: "Main.java" }, "ru")
      ?.title,
    "Недостижимый код",
  );
  assert.match(
    diagnosticHelp({ message: "Incorrect type", path: "compose.yaml" })!
      .documentation!,
    /docker\.com/,
  );
  assert.equal(
    errorMessage(
      new Error(
        "Error invoking remote method 'sreda': Error: RUN_TARGET_MISSING",
      ),
    ),
    "RUN_TARGET_MISSING",
  );
});
