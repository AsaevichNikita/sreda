import { editorProbe } from "./editor-probe";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { parse } from "yaml";

const repo = path.resolve(".sreda/diagnostic-sources/llvm");
const base = path.join(repo, "clang-tools-extra/test/clang-tidy/checkers");
const docs = path.join(repo, "clang-tools-extra/docs/clang-tidy/checks");
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "tidy-"));
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/clang-tidy.json", "utf8"),
);
assert.equal(
  (await execute("git", ["rev-parse", "HEAD"], repo)).stdout.trim(),
  catalog.version,
);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const suffix = process.platform === "win32" ? ".exe" : "";
const tidy =
  process.env.SREDA_CLANG_TIDY ??
  path.join(await tools.localDirectory(), "llvm", "bin", "clang-tidy" + suffix);
const cc = await tools.require("cc"),
  cxx = await tools.require("cxx");
const version = (await execute(tidy, ["--version"], root)).stdout.trim();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
type Case = {
  rule: string;
  lang: "c" | "cpp";
  file: string;
  examples: string[];
  manual: string;
};
const cases: Case[] = [];
// Each program is only parsed. Lit RUN commands and flags from fixtures are never executed.
const families = [
  "modernize",
  "readability",
  "performance",
  "portability",
  "misc",
  "bugprone",
  "cppcoreguidelines",
  "google",
  "boost",
  "abseil",
  "llvm",
  "llvmlibc",
  "fuchsia",
  "altera",
  "android",
  "concurrency",
  "mpi",
  "openmp",
  "linuxkernel",
];
for (const family of families) {
  const folder = path.join(base, family),
    files = await fs.readdir(folder);
  const rules = Object.keys(catalog.entries)
    .filter((r) => r.startsWith(family + "-"))
    .map((r) => r.slice(family.length + 1))
    .sort((a, b) => b.length - a.length);
  for (const name of rules) {
    const rule = family + "-" + name,
      manual = path.join(docs, family, name + ".rst");
    const fixtures = files
      .filter(
        (f) =>
          rules.find(
            (key) => f.startsWith(key + ".") || f.startsWith(key + "-"),
          ) === name,
      )
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    for (const lang of ["c", "cpp"] as const) {
      const examples = fixtures
        .filter((f) => f.endsWith("." + lang))
        .map((f) => path.join(folder, f));
      if (!examples.length && lang === "c") continue;
      const directory = path.join(root, rule);
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(
        path.join(directory, ".clang-tidy"),
        "Checks: '-*," + rule + "'\nInheritParentConfig: false\n",
      );
      cases.push({
        rule,
        lang,
        examples,
        manual,
        file: path.join(directory, "case." + lang),
      });
    }
  }
}
const flags = (c: Case) => [c.lang === "c" ? "-std=c17" : "-std=c++20"];
await fs.writeFile(
  path.join(root, ".clangd"),
  "Index:\n  Background: Skip\nDiagnostics:\n  ClangTidy:\n    FastCheckFilter: None\n",
);
await fs.writeFile(
  path.join(root, "compile_commands.json"),
  JSON.stringify(
    cases.map((c) => ({
      directory: path.dirname(c.file),
      file: c.file,
      arguments: [c.lang === "c" ? cc : cxx, ...flags(c), "-c", c.file],
    })),
  ),
);
const probe = await editorProbe(root, tools);
async function* inputs(c: Case) {
  // Prefer complete upstream files. If the fixture contains unrelated later defects
  // or target-specific code, also try a complete leading group of declarations.
  for (const source of c.examples.slice(0, 3)) {
    const text = await fs.readFile(source, "utf8");
    if (!text.includes("CHECK-FIXES")) continue;
    const lines = text.split(/\r?\n/);
    yield { source, text };
    const first = lines.findIndex((l) => l.includes("CHECK-MESSAGES"));
    if (first < 0) continue;
    const end = lines.findIndex(
      (l, i) => i > first && /^(?:\}|};)\s*(?:\/\/.*)?$/.test(l),
    );
    if (end > first && end < lines.length - 2)
      yield { source, text: lines.slice(0, end + 1).join("\n") + "\n" };
  }
  const manual = await fs.readFile(c.manual, "utf8");
  for (const m of manual.matchAll(
    /^\.\. (?:code-block|code):: (c\+\+|cpp|c)\s*\r?\n((?:(?:[ \t]+[^\n]*|[ \t]*)\r?\n)+)/gm,
  )) {
    if ((m[1] === "c") !== (c.lang === "c")) continue;
    const block = m[2]
      .trimEnd()
      .split(/\r?\n/)
      .filter((l) => !l.trim().startsWith(":linenos:"));
    const indentation = Math.min(
      ...block.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length),
    );
    const text =
      block
        .map((l) => l.slice(indentation))
        .join("\n")
        .trim() + "\n";
    if (text.trim()) yield { source: c.manual, text };
  }
}
type Proof = {
  source: string;
  before: string;
  after: string;
  url: string;
  build: boolean;
};
const verified: Record<string, Record<string, Proof>> = { c: {}, cpp: {} };
const skipped: Record<string, string> = {};
async function check(c: Case) {
  let reason = "No buildable example with a native repair";
  try {
    for await (const { source, text } of inputs(c)) {
      await fs.writeFile(c.file, text);
      const exportFile = c.file + ".yaml";
      await fs.writeFile(exportFile, "");
      const result = await execute(
        tidy,
        ["--quiet", "--export-fixes=" + exportFile, c.file, "--", ...flags(c)],
        path.dirname(c.file),
      );
      if (result.code !== 0 || !result.stdout.includes("[" + c.rule + "]"))
        continue;
      const report = parse(await fs.readFile(exportFile, "utf8"));
      const replacements = (report?.Diagnostics ?? [])
        .filter((d: any) => d.DiagnosticName === c.rule)
        .flatMap((d: any) => d.DiagnosticMessage.Replacements ?? []);
      if (
        !replacements.length ||
        replacements.some((e: any) => path.resolve(e.FilePath) !== c.file)
      )
        continue;
      const buffer = Buffer.from(text),
        pieces: Buffer[] = [];
      let pos = 0,
        conflict = false;
      for (const edit of replacements.sort(
        (a: any, b: any) => a.Offset - b.Offset || a.Length - b.Length,
      )) {
        if (edit.Offset < pos || edit.Offset + edit.Length > buffer.length) {
          conflict = true;
          break;
        }
        pieces.push(
          buffer.subarray(pos, edit.Offset),
          Buffer.from(edit.ReplacementText),
        );
        pos = edit.Offset + edit.Length;
      }
      if (conflict) continue;
      const corrected = Buffer.concat([
        ...pieces,
        buffer.subarray(pos),
      ]).toString("utf8");
      if (corrected === text) continue;
      await fs.writeFile(c.file, corrected);
      const comp = await execute(
        c.lang === "c" ? cc : cxx,
        [...flags(c), "-fsyntax-only", c.file],
        path.dirname(c.file),
      );
      if (comp.code !== 0) continue;
      const before = await probe.publish(c.file, c.lang, text);
      const matches = (d: any) =>
        d.source === "clang-tidy" && d.code === c.rule;
      const item = before.find(matches);
      if (!item || before.some((d) => d.severity === 1)) {
        reason =
          "Original file did not produce an isolated buildable editor example";
        continue;
      }
      const help = diagnosticHelp({ ...item, path: c.file, content: text });
      if (
        !help?.matched ||
        help.documentation !== catalog.entries[c.rule].url
      ) {
        reason = "No rule-specific help";
        continue;
      }
      const after = await probe.publish(c.file, c.lang, corrected);
      if (after.some((d) => matches(d) || d.severity === 1)) {
        reason = "Corrected editor buffer retained a finding or an error";
        continue;
      }
      const fromBuild = parseDiagnostics(
        result.stdout + "\n" + result.stderr,
        root,
      ).find((d) => d.code === c.rule && diagnosticHelp(d)?.matched);
      const checked = await execute(
        tidy,
        ["--quiet", c.file, "--", ...flags(c)],
        path.dirname(c.file),
      );
      const build =
        !!fromBuild &&
        checked.code === 0 &&
        !parseDiagnostics(checked.stdout + "\n" + checked.stderr, root).some(
          (d) => d.code === c.rule,
        );
      verified[c.lang][c.rule] = {
        source: path.relative(repo, source).split(path.sep).join("/"),
        before: digest(text),
        after: digest(corrected),
        url: help.documentation,
        build,
      };
      return;
    }
    skipped[c.lang + "/" + c.rule] = reason;
  } finally {
    await probe.closeFile(c.file);
  }
}
try {
  for (let i = 0; i < cases.length; i += 4) {
    await Promise.all(cases.slice(i, i + 4).map(check));
    if (i % 48 === 0)
      console.log(
        i + "/" + cases.length,
        "cases;",
        Object.keys(verified.cpp).length,
        "C++ rules",
      );
  }
} finally {
  probe.close();
}
await fs.writeFile(
  path.join(audit, "clang-tidy.json"),
  JSON.stringify(
    { version, revision: catalog.version, verified, skipped },
    null,
    2,
  ) + "\n",
);
console.log(
  "C",
  Object.keys(verified.c).length,
  "C++",
  Object.keys(verified.cpp).length,
  "unverified",
  Object.keys(skipped).length,
);
