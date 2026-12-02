import fs from "node:fs/promises";
import { createHash } from "node:crypto";

// A receipt applies to the classifier, location resolver, guidance and fixtures
// that were used to produce it. Other suites can be rechecked independently.
export async function junitFingerprint(suite) {
  const hash = createHash("sha256");
  for (const file of [
    "src/shared/junit-diagnostics.ts",
    "src/shared/junit-test-fix.ts",
    "src/main/java-test-reports.ts",
    "src/main/java-test-source.ts",
    "src/shared/java-statements.ts",
    "scripts/diagnostics/junit-fixtures.ts",
    "scripts/diagnostics/check-" + suite + ".ts",
  ]) {
    hash.update(file + "\0");
    hash.update((await fs.readFile(file, "utf8")).replaceAll("\r\n", "\n"));
    hash.update("\0");
  }
  return hash.digest("hex");
}
