import assert from "node:assert/strict";
import { junitFingerprint } from "./junit-fingerprint.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import {
  diagnosticHelp,
  documentationUrls,
} from "../../src/shared/diagnostic-help";
import { junitRules } from "../../src/shared/junit-diagnostics";
import { junitTestFix } from "../../src/shared/junit-test-fix";
import {
  junitCases,
  junitSuites,
  junitWorkspace,
  sha,
  verifyEngineVersion,
} from "./junit-fixtures";
import type { Diagnostic } from "../../src/shared/types";

const param = "@ParameterizedTest ";
const resolver =
  'static class P implements ParameterResolver{public boolean supportsParameter(ParameterContext p, ExtensionContext c){return true;} public Object resolveParameter(ParameterContext p, ExtensionContext c){return "";}} static class Q extends P{}\n';
const cases = [
  [
    "MissingResolverTest",
    "resolver-missing",
    "@Test void sample(String text) {}",
    '@ParameterizedTest @ValueSource(strings="one") void sample(String text) {}',
  ],
  [
    "CompetingTest",
    "resolver-competing",
    resolver +
      "@Test @ExtendWith({P.class,Q.class}) void sample(String text){}",
    resolver + "@Test @ExtendWith(P.class) void sample(String text){}",
  ],
  [
    "NoSourceTest",
    "arguments-source-missing",
    param + "void sample(String value){}",
    param + '@ValueSource(strings="ok") void sample(String value){}',
  ],
  [
    "NoArgsTest",
    "arguments-empty",
    param +
      '@MethodSource("values") void sample(String value){} static Stream<String> values(){return Stream.empty();}',
    param +
      '@MethodSource("values") void sample(String value){} static Stream<String> values(){return Stream.of("ok");}',
  ],
  [
    "NoFactoryTest",
    "method-source-missing",
    param + '@MethodSource("absent") void sample(String value){}',
    param +
      '@MethodSource("values") void sample(String value){} static Stream<String> values(){return Stream.of("ok");}',
  ],
  [
    "BadFactoryTypeTest",
    "method-source-signature",
    param +
      '@MethodSource("values") void sample(int n){} static int values(){return 2;}',
    param +
      '@MethodSource("values") void sample(int n){} static IntStream values(){return IntStream.of(2);}',
  ],
  [
    "NonStaticSourceTest",
    "method-source-static",
    param +
      '@MethodSource("values") void sample(int n){} IntStream values(){return IntStream.of(2);}',
    param +
      '@MethodSource("values") void sample(int n){} static IntStream values(){return IntStream.of(2);}',
  ],
  [
    "WrongValueTest",
    "argument-conversion",
    param + '@ValueSource(strings={"no"}) void sample(int n){}',
    param + '@ValueSource(strings={"2"}) void sample(int n){}',
  ],
  [
    "NullPrimitiveTest",
    "null-primitive",
    param + "@NullSource void sample(int n){}",
    param + "@NullSource void sample(Integer n){}",
  ],
  [
    "BadCsvTest",
    "csv-delimiter",
    param +
      '@CsvSource(value={"x"}, delimiter=\':\', delimiterString="::") void sample(String value){}',
    param +
      '@CsvSource(value={"x"}, delimiterString="::") void sample(String value){}',
  ],
  [
    "BadEnumTest",
    "enum-name",
    "enum Data{A,B}\n" +
      param +
      '@EnumSource(value=Data.class,names={"UNKNOWN"}) void sample(Data value){}',
    "enum Data{A,B}\n" +
      param +
      '@EnumSource(value=Data.class,names={"A"}) void sample(Data value){}',
  ],
  [
    "WrongValuesTest",
    "value-source-types",
    param + '@ValueSource(strings={"1"},ints={1}) void sample(int n){}',
    param + "@ValueSource(ints={1}) void sample(int n){}",
  ],
  [
    "BadRepetitionsTest",
    "repetition-count",
    "@RepeatedTest(value = 0) // count\nvoid sample(){}",
    "@RepeatedTest(value = 1) // count\nvoid sample(){}",
  ],
  [
    "MissingTemplateTest",
    "template-provider",
    "@TestTemplate void sample(){}",
    "@Test void sample(){}",
  ],
  [
    "BadDynamicTest",
    "dynamic-result",
    '@TestFactory Object sample(){return "no";}',
    '@TestFactory Stream<DynamicTest> sample(){return Stream.of(DynamicTest.dynamicTest("ok",()->{}));}',
  ],
  [
    "TwoConstructorsTest",
    "single-constructor",
    "TwoConstructorsTest(){} TwoConstructorsTest(String s){} @Test void sample(){}",
    "TwoConstructorsTest(){} @Test void sample(){}",
  ],
] as const;
const lifecycle = [
  "BadBeforeAllTest",
  "lifecycle-static",
  "@BeforeAll void init(){}\n@Test void sample(){}",
  "@BeforeAll static void init(){}\n@Test void sample(){}",
] as const;
type Fixture = (typeof cases)[number] | typeof lifecycle;
const source = (name: string, body: string) =>
  [
    "package local.sreda;",
    "import org.junit.jupiter.api.*;",
    "import org.junit.jupiter.api.extension.*;",
    "import org.junit.jupiter.params.*;",
    "import org.junit.jupiter.params.provider.*;",
    "import java.util.stream.*;",
    "class " + name + " {",
    body,
    "}",
    "",
  ].join("\n");
const audit = path.resolve(".sreda/diagnostic-audit");
const fingerprint = await junitFingerprint("junit-engine");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "junit-engine-"));
console.log(base);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  recent: [],
  tools: {},
}));
const proof: Record<
  string,
  Record<string, { before: string; after: string; url: string }>
> = {};
const skipped: string[] = [];
for (const config of junitSuites) {
  const { root, dir, reports, suite } = await junitWorkspace(base, config);
  let published: Diagnostic[] | undefined;
  const project = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (e) => {
      if (e.type === "diagnostics") published = e.items;
    },
  );
  proof[suite] = {};
  async function verify(items: readonly Fixture[], label: string) {
    const observed = new Set<string>();
    for (const [phase, offset] of [
      ["before", 2],
      ["after", 3],
    ] as const) {
      for (const item of items)
        await fs.writeFile(
          path.join(dir, item[0] + ".java"),
          source(item[0], item[offset]),
        );
      const run = await project.test();
      const stem = path.join(base, suite + "-" + label + "-" + phase);
      await fs.writeFile(stem + ".log", run.stdout + "\n" + run.stderr);
      await fs.writeFile(
        stem + ".json",
        JSON.stringify(run.diagnostics, null, 2),
      );
      assert.deepEqual(published, run.diagnostics);
      assert.equal(run.code === 0, phase === "after", stem);
      if (phase === "after") {
        await verifyEngineVersion(reports);
        assert(!run.diagnostics.some((d) => d.severity === "error"), stem);
      }
      for (const [name, key, bad, good] of items) {
        const file = path.join(dir, name + ".java");
        const doc = source(name, bad);
        const xml = await fs
          .readFile(
            path.join(reports, "TEST-local.sreda." + name + ".xml"),
            "utf8",
          )
          .catch((e) => {
            if (e.code !== "ENOENT") throw e;
            return "";
          });
        if (xml) await fs.writeFile(stem + "-" + name + ".xml", xml);
        const native = junitCases(xml || "<testsuite/>");
        if (phase === "before") {
          const issue = run.diagnostics.find(
            (d) =>
              d.code === key &&
              d.source === "JUnit Jupiter" &&
              d.path === file &&
              d.severity === "error",
          );
          const text = issue && doc.split("\n")[issue.line - 1];
          const target =
            key === "single-constructor"
              ? "class TwoConstructorsTest"
              : key === "repetition-count"
                ? "@RepeatedTest"
                : key === "lifecycle-static"
                  ? "void init("
                  : "sample(";
          const help = issue && diagnosticHelp(issue);
          const rule = junitRules.get(key)!;
          const actualFailure =
            key === "lifecycle-static" ||
            native.some(
              (c) =>
                c.getElementsByTagName("error").length ||
                c.getElementsByTagName("failure").length,
            );
          if (
            !issue ||
            !text?.includes(target) ||
            !actualFailure ||
            !help?.matched ||
            help.id !== "junit/" + key ||
            !documentationUrls.has(help.documentation) ||
            help.documentation !== rule.url ||
            !diagnosticHelp(issue, "en")?.explanation
          ) {
            console.log(
              "missing",
              suite,
              key,
              issue?.line,
              issue?.message.slice(0, 130),
            );
            skipped.push(suite + "/" + key);
            continue;
          }
          if (key === "repetition-count") {
            const edit = junitTestFix(issue, doc, "probe")?.edit.changes
              .probe[0];
            assert(edit);
            const lines = doc.split("\n");
            lines[edit.range.start.line] =
              text.slice(0, edit.range.start.character) +
              edit.newText +
              text.slice(edit.range.end.character);
            assert.equal(lines.join("\n"), source(name, good));
          }
          observed.add(key);
        } else {
          assert(
            native.length &&
              native.every(
                (c) =>
                  !c.getElementsByTagName("skipped").length &&
                  !c.getElementsByTagName("failure").length &&
                  !c.getElementsByTagName("error").length,
              ),
            name + " did not execute " + stem,
          );
          if (observed.has(key))
            proof[suite][key] = {
              before: sha(doc),
              after: sha(source(name, good)),
              url: junitRules.get(key)!.url,
            };
        }
      }
    }
  }
  await verify(cases, "runtime");
  await verify([lifecycle], "discovery");
  console.log(suite, Object.keys(proof[suite]).length, "verified");
}
await fs.writeFile(
  path.join(audit, "junit-engine.json"),
  JSON.stringify(
    {
      fingerprint,
      verified: proof,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
if (skipped.length) process.exitCode = 1;
