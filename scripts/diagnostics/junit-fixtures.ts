import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { createLanguageTemplate } from "../../src/main/templates";

export const junitSuites = [
  ["maven", "java-maven", "5.11.4"],
  ["gradle", "java-gradle", "5.11.4"],
  ["maven", "java-spring", "6.1.3"],
  ["gradle", "java-spring-gradle", "6.1.3"],
] as const;
export const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
export async function junitWorkspace(
  base: string,
  [builder, template, version]: (typeof junitSuites)[number],
) {
  const suite = builder + "-" + version;
  const root = await createLanguageTemplate(
    base,
    suite.replaceAll(".", "-"),
    template,
  );
  if (builder === "maven") {
    const cache = path.resolve(".sreda/diagnostic-sources/spring-m2");
    await fs.mkdir(cache, { recursive: true });
    await fs.mkdir(path.join(root, ".sreda"), { recursive: true });
    await fs.symlink(
      cache,
      path.join(root, ".sreda/m2"),
      process.platform === "win32" ? "junction" : "dir",
    );
  }
  const dir = path.join(root, "src/test/java/local/sreda");
  const reports = path.join(
    root,
    builder === "maven" ? "target/surefire-reports" : "build/test-results/test",
  );
  await fs.writeFile(
    path.join(dir, "RuntimeVersionTest.java"),
    `package local.sreda;
import org.junit.jupiter.api.*;
class RuntimeVersionTest {
    @Test void runtimeVersion() throws Exception {
        Assertions.assertEquals("${version}", Assertions.class.getPackage().getImplementationVersion());
        Assertions.assertEquals("${version}", Class.forName("org.junit.jupiter.engine.JupiterTestEngine").getPackage().getImplementationVersion());
    }
}
`,
  );
  return { suite, root, dir, reports };
}
export function junitCases(xml: string) {
  return Array.from(
    new DOMParser()
      .parseFromString(xml, "application/xml")
      .getElementsByTagName("testcase"),
  );
}
export async function verifyEngineVersion(reports: string) {
  const cases = junitCases(
    await fs.readFile(
      path.join(reports, "TEST-local.sreda.RuntimeVersionTest.xml"),
      "utf8",
    ),
  );
  assert.equal(cases.length, 1);
  assert(cases[0].getAttribute("name")?.startsWith("runtimeVersion"));
  assert(
    !cases[0].getElementsByTagName("failure").length &&
      !cases[0].getElementsByTagName("error").length &&
      !cases[0].getElementsByTagName("skipped").length,
    "Jupiter runtime version mismatch",
  );
}
export async function assertionsDocs() {
  const file = path.resolve(
    ".sreda/diagnostic-sources/junit-assertions-6.1.3.html",
  );
  let data: Buffer;
  try {
    data = await fs.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const res = await fetch(
      "https://docs.junit.org/6.1.3/api/org.junit.jupiter.api/org/junit/jupiter/api/Assertions.html",
    );
    assert(res.ok);
    data = Buffer.from(await res.arrayBuffer());
    assert.equal(
      sha(data),
      "abf49d67aa7200f8f16051be2f7e745ca27b9e5cf183c4b4ec56242badf7a3be",
    );
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data);
  }
  assert.equal(
    sha(data),
    "abf49d67aa7200f8f16051be2f7e745ca27b9e5cf183c4b4ec56242badf7a3be",
  );
  return data.toString("utf8");
}
