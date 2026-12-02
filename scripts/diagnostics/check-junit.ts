import assert from "node:assert/strict";
import { junitFingerprint } from "./junit-fingerprint.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import {
  junitSuites,
  junitWorkspace,
  junitCases,
  verifyEngineVersion,
  assertionsDocs,
  sha,
} from "./junit-fixtures";
import { inspectWorkspace } from "../../src/main/workspace";
import {
  diagnosticHelp,
  documentationUrls,
} from "../../src/shared/diagnostic-help";
import { junitRules } from "../../src/shared/junit-diagnostics";
import type { Diagnostic } from "../../src/shared/types";

const assertions = [
  ["assertEquals", "assertEquals(30, 73);", "assertEquals(30, 15 + 15);"],
  ["assertNotEquals", "assertNotEquals(5, 5);", "assertNotEquals(5, 6);"],
  [
    "assertSame",
    "var ref=new Object(); assertSame(ref,new Object());",
    "var ref=new Object(); assertSame(ref,ref);",
  ],
  [
    "assertNotSame",
    "var ref=new Object(); assertNotSame(ref,ref);",
    "var ref=new Object(); assertNotSame(ref,new Object());",
  ],
  [
    "assertTrue",
    "assertTrue(List.of(1).isEmpty());",
    "assertTrue(List.of().isEmpty());",
  ],
  [
    "assertFalse",
    "assertFalse(List.of().isEmpty());",
    "assertFalse(List.of(1).isEmpty());",
  ],
  [
    "assertNull",
    "assertNull(Map.of(1, 2).get(1));",
    "assertNull(Map.of(1, 2).get(3));",
  ],
  [
    "assertNotNull",
    "assertNotNull(Map.of(1, 2).get(3));",
    "assertNotNull(Map.of(1, 2).get(1));",
  ],
  [
    "assertArrayEquals",
    "assertArrayEquals(new int[]{1,2},new int[]{1,3});",
    "assertArrayEquals(new int[]{1,2},new int[]{1,2});",
  ],
  [
    "assertIterableEquals",
    "assertIterableEquals(List.of(1,2),List.of(2,1));",
    "assertIterableEquals(List.of(1,2),List.of(1,2));",
  ],
  [
    "assertLinesMatch",
    'assertLinesMatch(List.of("ready"),List.of("waiting"));',
    'assertLinesMatch(List.of("ready"),List.of("ready"));',
  ],
  [
    "assertInstanceOf",
    "assertInstanceOf(Long.class, 1);",
    "assertInstanceOf(Long.class, 1L);",
  ],
  [
    "assertThrows.none",
    "assertThrows(IllegalStateException.class,()->{});",
    "assertThrows(IllegalStateException.class,()->{throw new IllegalStateException();});",
  ],
  [
    "assertThrows.type",
    "assertThrows(IllegalStateException.class,()->{throw new IllegalArgumentException();});",
    "assertThrows(IllegalStateException.class,()->{throw new IllegalStateException();});",
  ],
  [
    "assertThrowsExactly.none",
    "assertThrowsExactly(RuntimeException.class,()->{});",
    "assertThrowsExactly(RuntimeException.class,()->{throw new RuntimeException();});",
  ],
  [
    "assertThrowsExactly.type",
    "assertThrowsExactly(RuntimeException.class,()->{throw new IllegalArgumentException();});",
    "assertThrowsExactly(RuntimeException.class,()->{throw new RuntimeException();});",
  ],
  [
    "assertDoesNotThrow",
    'assertDoesNotThrow(()->{Integer.parseInt("no");});',
    'assertDoesNotThrow(()->{Integer.parseInt("12");});',
  ],
  [
    "assertTimeout",
    "assertTimeout(Duration.ofMillis(1),()->Thread.sleep(40));",
    "assertTimeout(Duration.ofSeconds(5),()->{});",
  ],
  [
    "assertTimeoutPreemptively",
    "assertTimeoutPreemptively(Duration.ofMillis(5),()->Thread.sleep(200));",
    "assertTimeoutPreemptively(Duration.ofSeconds(5),()->{});",
  ],
  [
    "assertAll",
    "assertAll(()->assertEquals(1,2),()->assertTrue(false));",
    "assertAll(()->assertEquals(1,1),()->assertTrue(true));",
  ],
  [
    "fail",
    'if(List.of().isEmpty()) fail("missing records");',
    'if(List.of(1).isEmpty()) fail("missing records");',
  ],
];
const audit = path.resolve(".sreda/diagnostic-audit");
const fingerprint = await junitFingerprint("junit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "junit-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  recent: [],
  tools: {},
}));
const html = await assertionsDocs();
const anchors = new Set(
  Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]),
);
const proof: Record<
  string,
  Record<string, { before: string; after: string; url: string }>
> = {};
const failures: string[] = [];
for (const config of junitSuites) {
  const { root, dir, reports, suite } = await junitWorkspace(base, config);
  const file = path.join(dir, "AssertionProbeTest.java");
  const prelude = [
    "package local.sreda;",
    "import java.util.*;",
    "import java.time.Duration;",
    "import org.junit.jupiter.api.Test;",
    "import static org.junit.jupiter.api.Assertions.*;",
    "class AssertionProbeTest {",
  ];
  let published: Diagnostic[] | undefined;
  const project = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (e) => {
      if (e.type === "diagnostics") published = e.items;
    },
  );
  proof[suite] = {};
  let observed = new Set<string>();
  for (const [offset, phase] of [
    [1, "before"],
    [2, "after"],
  ] as const) {
    const source = [
      ...prelude,
      ...assertions.flatMap((row, i) => [
        "@Test void probe" + i + "(){",
        "    " + row[offset],
        "}",
      ]),
      "}",
      "",
    ].join("\n");
    await fs.writeFile(file, source);
    published = undefined;
    const run = await project.test();
    const log = run.stdout + "\n" + run.stderr;
    await fs.writeFile(path.join(base, suite + "-" + phase + ".log"), log);
    assert.equal(run.code === 0, phase === "after", log.slice(-3000));
    assert.deepEqual(published, run.diagnostics, "Missing Problems event");
    await verifyEngineVersion(reports);
    const reportPath = path.join(
      reports,
      "TEST-local.sreda.AssertionProbeTest.xml",
    );
    const xml = await fs.readFile(reportPath, "utf8");
    await fs.writeFile(path.join(base, suite + "-" + phase + ".xml"), xml);
    const cases = junitCases(xml);
    const ids = new Set(
      cases.map((c) => c.getAttribute("name")?.replace(/\(\)$/, "")),
    );
    assert.equal(ids.size, assertions.length);
    if (phase === "after")
      assert(
        !run.diagnostics.some((i) => i.severity === "error"),
        JSON.stringify(run.diagnostics),
      );
    for (const [i, [key, bad, good]] of assertions.entries()) {
      const c = cases.find(
        (c) => c.getAttribute("name")?.replace(/\(\)$/, "") === "probe" + i,
      );
      assert(c && !c.getElementsByTagName("skipped").length);
      assert.equal(
        c.getElementsByTagName("failure").length,
        phase === "before" ? 1 : 0,
      );
      if (phase === "before") {
        const issue = run.diagnostics.find(
          (d) =>
            d.source === "JUnit Jupiter" &&
            d.code === key &&
            d.path === file &&
            d.line === prelude.length + i * 3 + 2 &&
            d.severity === "error",
        );
        const help = issue && diagnosticHelp(issue);
        const rule = junitRules.get(key);
        if (
          !help?.matched ||
          !rule ||
          help.id !== "junit/" + key ||
          help.documentation !== rule.url ||
          !documentationUrls.has(rule.url) ||
          !anchors.has(rule.url.split("#")[1]) ||
          !diagnosticHelp(issue!, "en")?.explanation
        ) {
          failures.push(suite + "/" + key);
          console.log(
            "missing",
            suite,
            key,
            run.diagnostics
              .filter(
                (d) =>
                  d.message.includes("probe" + i + " ") ||
                  d.message.includes("probe" + i + "() "),
              )
              .map((d) => [d.source, d.code, d.line]),
          );
        } else observed.add(key);
      } else if (observed.has(key))
        proof[suite][key] = {
          before: sha(bad),
          after: sha(good),
          url: junitRules.get(key)!.url,
        };
    }
  }
  console.log(suite, Object.keys(proof[suite]).length, "verified");
}
console.log(base);
await fs.writeFile(
  path.join(audit, "junit.json"),
  JSON.stringify(
    {
      fingerprint,
      verified: proof,
      skipped: failures,
    },
    null,
    2,
  ) + "\n",
);
if (failures.length) process.exitCode = 1;
