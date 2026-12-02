import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { parse, stringify } from "yaml";
import { formatDocument } from "../../src/main/format";
import { ToolRegistry } from "../../src/main/tools";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { clangFormatFix } from "../../src/shared/clang-format-fix";
import type { Diagnostic } from "../../src/shared/types";

const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "clang-format-"));
const file = path.join(root, "пример.cpp"),
  config = path.join(root, ".clang-format");
const src = "int sample(){return 7;}\n";
await fs.writeFile(file, "// unchanged on disk\n");
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  tools: {},
  recent: [],
  fontSize: 14,
}));
const manager = new LanguageManager(
  await inspectWorkspace(root),
  tools,
  () => {},
);
const cmd = await tools.require("clang-format");
const version = (await execute(cmd, ["--version"], root)).stdout.trim();
assert.match(version, /clang-format version 23\.1\.6\b/);
const defaults = parse(
  (await execute(cmd, ["--style=LLVM", "--dump-config"], root)).stdout,
);
defaults.BasedOnStyle = "LLVM";
const sha = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const catalogBytes = await fs.readFile(
  "resources/diagnostics/clang-format.json",
);
const catalog = JSON.parse(catalogBytes.toString()) as {
  entries: Record<
    string,
    { formatOption: { kind: string; example?: string }; url: string }
  >;
};
const verified: Record<
    string,
    { before: string; after: string; url: string; fix: boolean }
  > = {},
  skipped: string[] = [];
async function format(value: string) {
  let issues: Diagnostic[] | undefined;
  const text = await formatDocument(file, value, root, tools, manager, (i) => {
    issues = i;
  });
  assert(issues, "the formatter should publish a result");
  return { text, issues };
}
try {
  const files: string[] = [];
  for (const [key, ref] of Object.entries(catalog.entries)) {
    if (!Object.hasOwn(defaults, key)) {
      skipped.push(key);
      continue;
    }
    const input =
      ref.formatOption.kind === "String"
        ? "[not, a, string]"
        : "SredaInvalidValue";
    const before = key + ": " + input + "  # local style\n";
    await fs.writeFile(config, before);
    const rejected = await format(src);
    const issue = rejected.issues.find(
      (i) =>
        i.path === config &&
        i.line === 1 &&
        i.code === key &&
        i.reference?.url === ref.url,
    );
    if (
      !issue ||
      rejected.text !== src ||
      !["ru", "en"].every((l) => {
        const h = diagnosticHelp(issue, l as "ru" | "en");
        return (
          h?.id === "clang-format/" + key &&
          h.matched &&
          h.documentation === ref.url &&
          !!h.sourceExcerpt
        );
      })
    ) {
      skipped.push(key);
      continue;
    }
    const row = before.trimEnd();
    const fix = clangFormatFix(issue, row, "file:///style")?.edit.changes[
      "file:///style"
    ][0];
    const after = fix
      ? row.slice(0, fix.range.start.character) +
        fix.newText +
        row.slice(fix.range.end.character) +
        "\n"
      : stringify({ [key]: defaults[key] });
    await fs.writeFile(config, after);
    const corrected = await format(src);
    if (
      corrected.issues.length ||
      corrected.text === src ||
      (await format(corrected.text)).text !== corrected.text
    ) {
      skipped.push(key);
      continue;
    }
    const output = path.join(root, key + ".cpp");
    await fs.writeFile(output, corrected.text);
    files.push(output);
    verified[key] = {
      before: sha(before),
      after: sha(after),
      url: ref.url,
      fix: !!fix,
    };
  }
  const unknown = "IndentWidht: 2\n",
    good = "IndentWidth: 2\n";
  await fs.writeFile(config, unknown);
  const result = await format(src);
  const unknownIssue = result.issues.find(
    (d) => d.path === config && d.line === 1 && d.source === "clang-format",
  );
  const help = unknownIssue && diagnosticHelp(unknownIssue);
  assert.equal(help?.id, "clang-format/unknown-key");
  assert.equal(
    help?.discussion,
    "https://stackoverflow.com/questions/66426477",
  );
  await fs.writeFile(config, good);
  const valid = await format(src);
  assert.equal(valid.issues.length, 0);
  assert.notEqual(valid.text, src);
  verified["unknown-key"] = {
    before: sha(unknown),
    after: sha(good),
    url: help!.documentation!,
    fix: false,
  };
  assert(files.length);
  // Compile in batches to stay inside the Windows command-line limit.
  const compiler = await tools.require("cxx");
  for (let i = 0; i < files.length; i += 20) {
    const built = await execute(
      compiler,
      ["-fsyntax-only", ...files.slice(i, i + 20)],
      root,
    );
    assert.equal(built.code, 0, built.stderr);
  }
  assert.equal(await fs.readFile(file, "utf8"), "// unchanged on disk\n");
  const inputs: Record<string, string> = {};
  for (const source of [
    "src/main/clang-format-diagnostics.ts",
    "src/main/format.ts",
    "src/shared/clang-format-fix.ts",
    "scripts/diagnostics/check-clang-format-options.ts",
  ])
    inputs[source] = sha(await fs.readFile(source));
  await fs.writeFile(
    path.join(audit, "clang-format-options.json"),
    JSON.stringify(
      { version, catalogSha: sha(catalogBytes), inputs, verified, skipped },
      null,
      2,
    ) + "\n",
  );
  console.log(
    root,
    Object.keys(verified).length,
    "verified",
    Object.values(verified).filter((v) => v.fix).length,
    "editor edits",
    skipped.length,
    "unverified",
  );
} finally {
  manager.close();
}
