import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { watchJavaTestReports } from "../src/main/java-test-reports";
import { junitTestFix } from "../src/shared/junit-test-fix";

const repeated =
  "Configuration error: @RepeatedTest on method [void ex.ProbeTest.repeat()] must be declared with a positive 'value'.";
function suite(
  type: string,
  message: string,
  trace = "",
  name = "initializationError",
) {
  return (
    '<testsuites><testsuite><testcase classname="ex.ProbeTest" name="' +
    name +
    '"><failure type="' +
    type +
    '" message="' +
    message +
    '"><![CDATA[' +
    trace +
    ']]></failure></testcase><testcase classname="ex.ProbeTest" name="skip"><skipped/></testcase></testsuite></testsuites>'
  );
}

test("only fresh reports from the reporting module select a source and produce a reversible integer edit", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-junit-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const module = path.join(root, "first");
  const java = path.join("src", "test", "java", "ex", "ProbeTest.java");
  const content =
    "package ex;\r\nimport org.junit.jupiter.api.*;\r\nclass ProbeTest {\r\n  @RepeatedTest(value = -12) // count\r\n  void repeat() {}\r\n}\r\n";
  for (const m of [module, path.join(root, "second")]) {
    await fs.mkdir(path.dirname(path.join(m, java)), { recursive: true });
    await fs.writeFile(path.join(m, "pom.xml"), "<project/>");
    await fs.writeFile(path.join(m, java), content);
  }
  const dir = path.join(module, "target/surefire-reports");
  await fs.mkdir(dir, { recursive: true });
  const xml = suite(
    "org.junit.platform.commons.PreconditionViolationException",
    repeated,
  );
  await fs.writeFile(path.join(dir, "TEST-old.xml"), xml);
  const collect = await watchJavaTestReports(root, "maven");
  assert.deepEqual(await collect(""), []);
  await fs.writeFile(path.join(dir, "TEST-current.xml"), xml);
  await fs.writeFile(
    path.join(dir, "TEST-incomplete.xml"),
    "<testsuite><testcase",
  );
  await fs.writeFile(
    path.join(dir, "TEST-unexpected.xml"),
    "<!DOCTYPE testsuites>" + xml,
  );
  const [issue, ...extra] = await collect("");
  assert.deepEqual(extra, []);
  assert.equal(issue.path, path.join(module, java));
  assert.equal(issue.line, 4);
  assert.equal(issue.code, "repetition-count");
  const fix = junitTestFix(issue, content, "doc")!;
  const edit = fix.edit.changes.doc[0];
  assert.equal(
    issue.testSourceLine!.slice(
      edit.range.start.character,
      edit.range.end.character,
    ),
    "-12",
  );
  assert.equal(edit.newText, "1");
  assert.equal(
    junitTestFix(issue, content.replace("-12", "2"), "doc"),
    undefined,
  );
  const again = await watchJavaTestReports(root, "maven");
  await fs.writeFile(path.join(module, java), content.replace("-12", "20"));
  await fs.writeFile(path.join(dir, "TEST-new.xml"), xml);
  assert.equal((await again(""))[0].testSourceLine, undefined);
});

test("ambiguous methods, foreign engines and nested assertion stack traces do not gain an unrelated fix", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-junit-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, "src/test/java/ex");
  const reports = path.join(root, "build/test-results/test");
  await fs.mkdir(folder, { recursive: true });
  await fs.mkdir(reports, { recursive: true });
  await fs.writeFile(
    path.join(folder, "ProbeTest.java"),
    "package ex;\nclass ProbeTest {\n @RepeatedTest(0) void a(){}\n @RepeatedTest(0) void b(){}\n}\n",
  );
  const collect = await watchJavaTestReports(root, "gradle");
  await fs.writeFile(
    path.join(reports, "TEST-repeat.xml"),
    suite(
      "org.junit.platform.commons.PreconditionViolationException",
      repeated,
    ),
  );
  await fs.writeFile(
    path.join(reports, "TEST-other.xml"),
    suite(
      "org.junit.platform.commons.JUnitException",
      "Class [ex.ProbeTest] must declare a single constructor",
    ),
  );
  await fs.writeFile(
    path.join(reports, "TEST-cause.xml"),
    suite(
      "java.lang.IllegalArgumentException",
      "setup failed",
      "java.lang.IllegalArgumentException\nCaused by: org.opentest4j.AssertionFailedError\n at org.junit.jupiter.api.Assertions.assertTrue(Assertions.java:10)",
    ),
  );
  const issues = await collect("");
  assert.equal(issues.length, 3);
  assert.equal(issues.filter((d) => d.source === "Java test").length, 2);
  const repeat = issues.find((d) => d.code === "repetition-count")!;
  assert.equal(repeat.line, 2);
  assert.equal(repeat.testSourceLine, undefined);
});
