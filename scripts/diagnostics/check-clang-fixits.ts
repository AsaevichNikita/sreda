import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { editorProbe } from "./editor-probe";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";

const repo = path.resolve(".sreda/diagnostic-sources/llvm");
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "fixits-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  tools: {},
  recent: [],
  fontSize: 14,
}));
const compilers = {
  c: await tools.require("cc"),
  cpp: await tools.require("cxx"),
};
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/clang.json", "utf8"),
);
assert.equal(
  (await execute("git", ["rev-parse", "HEAD"], repo)).stdout.trim(),
  catalog.version,
);
const versions = Object.fromEntries(
  await Promise.all(
    Object.entries(compilers).map(async ([k, exe]) => [
      k,
      (await execute(exe, ["--version"], root)).stdout.split(/\r?\n/)[0],
    ]),
  ),
);
assert(Object.values(versions).every((v) => /clang version/i.test(v)));
type Case = {
  lang: "c" | "cpp";
  file: string;
  source: string;
  flags: string[];
};
const cases: Case[] = [];
for (const suite of ["FixIt", "Parser"]) {
  const dir = path.join(repo, "clang/test", suite);
  for (const name of await fs.readdir(dir)) {
    if (
      !/\.(c|cpp)$/.test(name) ||
      /(?:crash|overflow|bounds|sanitize|microsoft|openmp|opencl|objc|asm)/i.test(
        name,
      )
    )
      continue;
    if (
      suite === "Parser" &&
      !/^(?:attributes?|cxx|class|enum|declar|lambda|namespace|stmt|template|switch)/.test(
        name,
      )
    )
      continue;
    const source = path.join(dir, name),
      text = await fs.readFile(source, "utf8");
    if (
      !/expected-(?:warning|error)/.test(text) ||
      /#pragma\s+clang\s+__debug\b/.test(text)
    )
      continue;
    const lang = name.endsWith(".c") ? "c" : "cpp";
    const options = text
      .split("\n")
      .filter((l) => /^\/\/ RUN:/.test(l))
      .join("\n");
    const standards = Array.from(
      options.matchAll(
        /(?:^|\s)-std=(c\+\+(?:98|11|14|17|20|23)|c(?:99|11|17|23))(?=\s|$)/g,
      ),
      (m) => m[1],
    );
    const std =
      standards.find((s) => s.startsWith("c++") === (lang === "cpp")) ??
      (lang === "cpp" ? "c++20" : "c17");
    // Only known warning switches and a language standard may enter the compiler command.
    const switches =
      options.match(
        /(?:^|\s)-W(?:extra-semi|unused-label|missing-braces|return-type|vexing-parse|deprecated-declarations|parentheses)(?=\s|$)/g,
      ) ?? [];
    cases.push({
      file: path.join(root, suite + "-" + name),
      source,
      lang,
      flags: [
        "-std=" + std,
        "-Wall",
        "-Wextra",
        "-pedantic",
        ...new Set(switches.map((s) => s.trim())),
      ],
    });
  }
}
await fs.writeFile(path.join(root, ".clangd"), "Index:\n  Background: Skip\n");
await fs.writeFile(
  path.join(root, "compile_commands.json"),
  JSON.stringify(
    cases.map((c) => ({
      directory: root,
      file: c.file,
      arguments: [compilers[c.lang], ...c.flags, "-c", c.file],
    })),
  ),
);
const probe = await editorProbe(root, tools);
type Edit = { start: number; end: number; text: string; group: number };
const starts = (text: string) => [
  0,
  ...Array.from(text.matchAll(/\n/g), (m) => m.index! + 1),
];
// Clang prints escaped byte strings. Reject unsupported escapes rather than guessing replacements.
function decoded(raw: string) {
  const bytes: Buffer[] = [];
  for (const m of raw
    .slice(1, -1)
    .matchAll(/([^\\]+)|\\([0-7]{1,3})|\\(["\\tnr])|(\\.)/g)) {
    if (m[1]) bytes.push(Buffer.from(m[1]));
    else if (m[2]) bytes.push(Buffer.from([parseInt(m[2], 8)]));
    else if (m[3])
      bytes.push(
        Buffer.from(
          ({ t: "\t", n: "\n", r: "\r" } as Record<string, string>)[m[3]] ??
            m[3],
        ),
      );
    else return;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(bytes),
    );
  } catch {
    return undefined;
  }
}
function nativeEdits(file: string, original: string, log: string) {
  let group = 0;
  const buf = Buffer.from(original),
    lines = [0];
  for (let i = 0; i < buf.length; i++) if (buf[i] === 10) lines.push(i + 1);
  const edits: Edit[] = [];
  for (const line of log.split(/\r?\n/)) {
    if (/\b(?:error|warning): /.test(line) && !line.startsWith("fix-it:"))
      group++;
    const m =
      /^fix-it:("(?:\\.|[^"\\])*"):\{(\d+):(\d+)-(\d+):(\d+)\}:("(?:\\.|[^"\\])*")$/.exec(
        line,
      );
    if (!m || !group) continue;
    const target = decoded(m[1]),
      text = decoded(m[6]);
    if (!target || path.resolve(root, target) !== file || text == null)
      continue;
    const start = lines[+m[2] - 1] + Number(m[3]) - 1,
      end = lines[+m[4] - 1] + Number(m[5]) - 1;
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      end > buf.length
    )
      continue;
    edits.push({ start, end, text, group });
  }
  return edits;
}
function patched(buf: Buffer, edits: Edit[], omit?: number) {
  const pieces: Buffer[] = [];
  let pos = 0;
  for (const e of edits) {
    if (e.group === omit) continue;
    if (e.start < pos) return;
    pieces.push(buf.subarray(pos, e.start), Buffer.from(e.text));
    pos = e.end;
  }
  return Buffer.concat([...pieces, buf.subarray(pos)]).toString("utf8");
}
function applyAction(file: string, text: string, action: any) {
  const uri = pathToFileURL(file).href,
    changes = action.edit?.changes;
  if (!changes || Object.keys(changes).length !== 1 || !changes[uri]?.length)
    return;
  const line = starts(text);
  const edits = changes[uri].map((e: any) => ({
    start: line[e.range.start.line] + e.range.start.character,
    end: line[e.range.end.line] + e.range.end.character,
    text: e.newText,
  }));
  edits.sort((a: Edit, b: Edit) => b.start - a.start || b.end - a.end);
  let limit = text.length;
  for (const e of edits) {
    if (
      !Number.isSafeInteger(e.start) ||
      !Number.isSafeInteger(e.end) ||
      e.start < 0 ||
      e.start > e.end ||
      e.end > limit
    )
      return;
    text = text.slice(0, e.start) + e.text + text.slice(e.end);
    limit = e.start;
  }
  return text;
}
type Proof = {
  source: string;
  before: string;
  after: string;
  url: string;
  title: string;
};
const verified: Record<string, Record<string, Proof>> = { c: {}, cpp: {} };
const files: Record<
  string,
  {
    groups: number;
    confirmed: number;
    cleanBaseline: boolean;
    skipped?: string;
  }
> = {};
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
async function check(c: Case) {
  const name = path.relative(repo, c.source).split(path.sep).join("/");
  const status: (typeof files)[string] = (files[name] = {
    groups: 0,
    confirmed: 0,
    cleanBaseline: false,
  });
  const original = (await fs.readFile(c.source, "utf8")).replace(/\r\n/g, "\n");
  const compile = async (text: string, fixes = false) => {
    await fs.writeFile(c.file, text);
    return execute(
      compilers[c.lang],
      [
        ...c.flags,
        "-fsyntax-only",
        "-ferror-limit=0",
        "-fno-color-diagnostics",
        ...(fixes ? ["-fdiagnostics-parseable-fixits"] : []),
        path.basename(c.file),
      ],
      root,
    );
  };
  // Prefer the whole upstream example. A complete declaration prefix can also provide
  // a self-contained witness when a later test in the same file needs another target.
  const boundaries = Array.from(
    original.matchAll(/^}(?:;)?\s*(?:\/\/[^\n]*)?$/gm),
    (m) => m.index! + m[0].length,
  );
  const samples = [
    original,
    ...[0, 2, 6]
      .filter((i) => i < boundaries.length)
      .map((i) => original.slice(0, boundaries[i]) + "\n"),
  ];
  try {
    for (const text of new Set(samples)) {
      const log = await compile(text, true),
        buf = Buffer.from(text);
      const edits = nativeEdits(c.file, text, log.stderr).sort(
        (a, b) => a.start - b.start || a.end - b.end,
      );
      if (!edits.length) continue;
      const corrected = patched(buf, edits);
      if (
        corrected == null ||
        corrected === text ||
        (await compile(corrected)).code !== 0
      )
        continue;
      status.cleanBaseline = true;
      const base = await probe.publish(c.file, c.lang, corrected);
      if (base.some((d) => d.severity === 1)) continue;
      const prior = new Set(
        base.filter((d) => d.source === "clang").map((d) => d.code),
      );
      for (const group of new Set(edits.map((e) => e.group))) {
        const before = patched(buf, edits, group);
        if (before == null || before === corrected) continue;
        status.groups++;
        const ds = await probe.publish(c.file, c.lang, before);
        for (const issue of ds) {
          const code = issue.code,
            ref = issue.reference;
          if (
            issue.source !== "clang" ||
            !ref ||
            prior.has(code) ||
            verified[c.lang][code] ||
            !issue.nativeFixes?.length
          )
            continue;
          if (!diagnosticHelp({ ...issue, path: c.file })?.matched) continue;
          const actions = await probe.actions(c.file, issue);
          for (const action of actions ?? []) {
            if (!issue.nativeFixes.includes(action.title)) continue;
            const after = applyAction(c.file, before, action);
            if (
              after == null ||
              after === before ||
              (await compile(after)).code !== 0
            )
              continue;
            const final = await probe.publish(c.file, c.lang, after);
            if (
              !final.some(
                (d) =>
                  d.severity === 1 || (d.source === "clang" && d.code === code),
              )
            ) {
              verified[c.lang][code] = {
                source: name,
                before: sha(before),
                after: sha(after),
                url: ref.url,
                title: action.title,
              };
              status.confirmed++;
            }
            await probe.publish(c.file, c.lang, before);
            break;
          }
        }
      }
      if (text === original) break;
    }
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.startsWith("No versioned diagnostic publication")
    )
      throw error;
    status.skipped = "No versioned editor reply";
  } finally {
    await probe.closeFile(c.file);
  }
}
try {
  for (let i = 0; i < cases.length; i += 4) {
    await Promise.all(cases.slice(i, i + 4).map(check));
    if (i % 28 === 0)
      console.log(
        i + "/" + cases.length,
        "upstream files;",
        Object.keys(verified.c).length,
        "C,",
        Object.keys(verified.cpp).length,
        "C++",
      );
  }
} finally {
  probe.close();
}
await fs.writeFile(
  path.join(audit, "clang-fixits.json"),
  JSON.stringify(
    { revision: catalog.version, versions, verified, files },
    null,
    2,
  ) + "\n",
);
console.log(
  "Native Alt+Enter repairs:",
  Object.keys(verified.c).length,
  "C,",
  Object.keys(verified.cpp).length,
  "C++",
);
