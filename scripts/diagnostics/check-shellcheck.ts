import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import { diagnosticReference } from "../../src/main/diagnostic-catalog";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const exe = await tools.require("shellcheck"),
  wiki = path.resolve(".sreda/diagnostic-sources/shellcheck-wiki");
const revision = (
  await execute("git", ["-C", wiki, "rev-parse", "HEAD"], process.cwd())
).stdout.trim();
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/shellcheck.json", "utf8"),
);
if (catalog.version !== revision)
  throw new Error("ShellCheck wiki revision differs from the IDE catalog");
const root = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(root, { recursive: true });
const verified: Record<
    string,
    { url: string; before: string; after: string; nativeFix: boolean }
  > = {},
  skipped: Record<string, string> = {};
async function lint(text: string) {
  // ShellCheck statically analyses stdin. Examples never execute; external source loading is disabled.
  const shell =
    /^#![^\n]*(?:\b(sh|dash|ksh|bash))\s*(?:\n|$)/.exec(text)?.[1] ?? "bash";
  const run = await execute(
    exe,
    ["--norc", "--enable=all", "--format=json1", "--shell=" + shell, "-"],
    root,
    { input: text },
  );
  if (run.code !== 0 && run.code !== 1) throw new Error(run.stderr);
  return JSON.parse(run.stdout).comments as any[];
}
function sample(md: string, heading: RegExp) {
  const match = heading.exec(md);
  if (!match) return;
  const section = md
    .slice(match.index + match[0].length)
    .split(/^#{2,}\s+/m)[0];
  return /^\x60{3}(?:sh|bash|shell|ksh)?[ \t]*\r?\n([\s\S]*?)^\x60{3}/m.exec(
    section,
  )?.[1];
}
async function check(code: string) {
  const md = await fs.readFile(path.join(wiki, code + ".md"), "utf8");
  const before = sample(md, /^#{2,}\s+Problematic code[^\n]*/im),
    after = sample(md, /^#{2,}\s+Correct code[^\n]*/im);
  if (!before || !after) {
    skipped[code] = "missing explicit pair";
    return;
  }
  const bad = (await lint(before)).find((d) => "SC" + d.code === code);
  if (!bad) {
    skipped[code] = "example did not emit the rule";
    return;
  }
  const reference = diagnosticReference(
    "ShellCheck",
    code,
    bad.message,
    "case.sh",
  );
  const help = diagnosticHelp({
    source: "ShellCheck",
    code,
    reference,
    message: bad.message,
    path: "case.sh",
  });
  if (!reference || !(help?.matched || bad.fix?.replacements?.length)) {
    skipped[code] = "reference only";
    return;
  }
  if ((await lint(after)).some((d) => "SC" + d.code === code)) {
    skipped[code] = "corrected example retained the finding";
    return;
  }
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  verified[code] = {
    url: reference.url,
    before: hash(before),
    after: hash(after),
    nativeFix: Boolean(bad.fix?.replacements?.length),
  };
}
const codes = Object.keys(catalog.entries);
for (let i = 0; i < codes.length; i += 4)
  await Promise.all(codes.slice(i, i + 4).map(check));
// Confirm the CLI candidates again in the server Sreda uses for unsaved scripts.
// The linter can offer extra checks on request, and some CLI fixes never reach LSP.
const work = await fs.mkdtemp(path.join(root, "shell-editor-"));
const uri = pathToFileURL(path.join(work, "case.sh")).href;
let version = 0;
let receive: ((issues: any[]) => void) | undefined;
const manager = new LanguageManager(
  await inspectWorkspace(work),
  tools,
  (ev) => {
    if (
      ev.type === "lsp" &&
      ev.method === "textDocument/publishDiagnostics" &&
      ev.params.uri === uri &&
      ev.params.version === version
    )
      receive?.(ev.params.diagnostics);
  },
);
async function publish(text: string) {
  const first = version++ === 0;
  let timer: ReturnType<typeof setTimeout>;
  const result = new Promise<any[]>((resolve, reject) => {
    receive = resolve;
    timer = setTimeout(
      () => reject(new Error("Bash editor timed out, version " + version)),
      30000,
    );
  });
  try {
    const doc = { uri, version };
    const [, issues] = await Promise.all([
      manager.notify(
        first ? "textDocument/didOpen" : "textDocument/didChange",
        first
          ? { textDocument: { ...doc, languageId: "shell", text } }
          : { textDocument: doc, contentChanges: [{ text }] },
      ),
      result,
    ]);
    return issues;
  } finally {
    clearTimeout(timer!);
    receive = undefined;
  }
}
function script(text: string, optional: boolean) {
  const source = text.startsWith("#!") ? text : "#!/usr/bin/env bash\n" + text;
  return optional
    ? source.replace(/\n/, "\n# shellcheck enable=all\n")
    : source;
}
function editText(text: string, edits: any[]) {
  const starts = [0, ...Array.from(text.matchAll(/\n/g), (m) => m.index! + 1)];
  const offset = (p: { line: number; character: number }) =>
    starts[p.line] + p.character;
  return edits
    .map((e) => ({
      start: offset(e.range.start),
      end: offset(e.range.end),
      text: e.newText,
    }))
    .sort((a, b) => b.start - a.start || b.end - a.end)
    .reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), text);
}
const editor: Record<
    string,
    {
      optional: boolean;
      dialect: string;
      nativeFix: boolean;
      explained: boolean;
    }
  > = {},
  editorMissed: Record<string, string> = {};
try {
  for (const code of Object.keys(verified).sort()) {
    const md = await fs.readFile(path.join(wiki, code + ".md"), "utf8");
    const bad = sample(md, /^#{2,}\s+Problematic code[^\n]*/im)!,
      good = sample(md, /^#{2,}\s+Correct code[^\n]*/im)!;
    const matches = (item: any) =>
      item.source === "shellcheck" && item.code === code;
    for (const optional of [false, true]) {
      const text = script(bad, optional),
        emitted = await publish(text),
        issue = emitted.find(matches);
      if (!issue?.reference || issue.reference.url !== verified[code].url)
        continue;
      const explained = !!diagnosticHelp({ ...issue, path: "case.sh" })
        ?.matched;
      let nativeFix = false;
      let current = text,
        hits = emitted.filter(matches);
      const original = new Set(emitted.map((d) => d.source + "/" + d.code));
      while (hits.length) {
        const actions = await manager.request("textDocument/codeAction", {
          textDocument: { uri },
          range: hits[0].range,
          context: { only: ["quickfix"], diagnostics: [hits[0]] },
        });
        const action = actions?.find(
          (a: any) =>
            a.title === "Apply fix for " + code &&
            a.edit?.changes?.[uri]?.length,
        );
        if (!action) break;
        const patched = editText(current, action.edit.changes[uri]);
        if (patched === current) break;
        const next = await publish(patched),
          remaining = next.filter(matches);
        if (
          remaining.length >= hits.length ||
          next.some(
            (d) => d.severity === 1 && !original.has(d.source + "/" + d.code),
          )
        )
          break;
        current = patched;
        hits = remaining;
        nativeFix = !hits.length;
      }
      if (
        (explained || nativeFix) &&
        !(await publish(script(good, optional))).some(matches)
      ) {
        const interpreter = /^#![^\n]*\b(bash|dash|ksh|sh)\b/.exec(text)?.[1];
        editor[code] = {
          optional,
          dialect: interpreter ?? "unknown",
          nativeFix,
          explained,
        };
      }
      break;
    }
    if (!editor[code])
      editorMissed[code] =
        "No editor-confirmed explanation or successful native repair";
  }
} finally {
  manager.close();
}
await fs.writeFile(
  path.join(root, "shellcheck.json"),
  JSON.stringify(
    { revision, verified, skipped, editor, editorMissed },
    null,
    2,
  ) + "\n",
);
console.log(
  "ShellCheck:",
  Object.keys(verified).length,
  "documented pairs with guidance or a native fix;",
  Object.keys(skipped).length,
  "unverified",
  Object.keys(editor).length,
  "also verified on the editor path",
);
