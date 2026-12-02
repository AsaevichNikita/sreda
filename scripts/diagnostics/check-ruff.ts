import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { checkRuff, ruffDiagnostics } from "../../src/main/python-fixes";
import { diagnosticReference } from "../../src/main/diagnostic-catalog";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { documentedRuffPair } from "./ruff-examples";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const exe = path.join(
  await tools.localDirectory(),
  "python-tools",
  os.platform() === "win32" ? "Scripts/ruff.exe" : "bin/ruff",
);
const rules = await execute(
  exe,
  ["rule", "--all", "--output-format", "json"],
  process.cwd(),
);
if (rules.code !== 0) throw new Error(rules.stderr);
const directory = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(directory, { recursive: true });
const root = await fs.mkdtemp(path.join(directory, "ruff-"));
await fs.writeFile(
  path.join(root, "ruff.toml"),
  'preview = true\ntarget-version = "py312"\n[lint]\nselect = ["ALL"]\n',
);
const results: Record<string, { before: string; after: string; url: string }> =
  {};
const skipped: Record<string, string> = {};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
async function check(rule: any) {
  const id = rule.code;
  if (!id || !diagnosticReference("Ruff", id, "", "case.py")) return;
  const pair = documentedRuffPair(rule.explanation, id);
  if (!pair) {
    skipped[id] = "no explicit before/after Python pair";
    return;
  }
  const [before, after] = pair;
  const file = path.join(root, id + ".py"),
    uri = pathToFileURL(file).href;
  async function diagnose(text: string) {
    return ruffDiagnostics(text, await checkRuff(uri, text, tools));
  }
  const bad = (await diagnose(before)).find((issue) => issue.code === id);
  if (!bad) {
    skipped[id] = "example did not emit the rule";
    return;
  }
  const reference = diagnosticReference(
    bad.source,
    bad.code,
    bad.message,
    file,
  );
  if (
    !reference ||
    !diagnosticHelp({ ...bad, reference, path: file })?.matched
  ) {
    skipped[id] = "missing explanation";
    return;
  }
  const good = await diagnose(after);
  if (
    good.some((issue) => issue.code === id || issue.code === "invalid-syntax")
  ) {
    skipped[id] =
      "corrected example retained the finding or had a syntax error";
    return;
  }
  results[id] = {
    before: hash(before),
    after: hash(after),
    url: reference.url,
  };
}
const all = JSON.parse(rules.stdout);
for (let i = 0; i < all.length; i += 4)
  await Promise.all(all.slice(i, i + 4).map(check));
const version = (
  await execute(exe, ["--version"], process.cwd())
).stdout.trim();
const ordered = (record: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => a.localeCompare(b)),
  );
await fs.writeFile(
  path.join(directory, "ruff.json"),
  JSON.stringify(
    {
      scope: "Ruff",
      version,
      verified: ordered(results),
      skipped: ordered(skipped),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  version,
  Object.keys(results).length,
  "distinct rules reproduced and cleared;",
  Object.keys(skipped).length,
  "unverified",
);
