import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { editorProbe } from "./editor-probe";
import { documentedRuffPair } from "./ruff-examples";

const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const defaults = process.argv.includes("--defaults");
const suite = defaults ? "ruff-editor-defaults" : "ruff-editor";
const root = await fs.mkdtemp(path.join(audit, suite + "-"));
// An empty local config pins discovery to this directory and keeps Ruff defaults.
const config = defaults ? "" :
  'preview = true\ntarget-version = "py312"\n[lint]\nselect = ["ALL"]\n';
await fs.writeFile(path.join(root, "ruff.toml"), config);
const tools = new ToolRegistry(() => ({
  locale: "ru",
  theme: "system",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const exe = path.join(
  await tools.localDirectory(),
  "python-tools",
  process.platform === "win32" ? "Scripts/ruff.exe" : "bin/ruff",
);
const version = (await execute(exe, ["--version"], root)).stdout.trim();
const cli = JSON.parse(
  await fs.readFile(path.join(audit, "ruff.json"), "utf8"),
);
assert.equal(cli.version, version);
const rules = JSON.parse(
  (await execute(exe, ["rule", "--all", "--output-format", "json"], root))
    .stdout,
);
const probe = await editorProbe(root, tools, "Ruff");
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
async function inputs() {
  const files = [
    "src/main/language.ts",
    "src/main/python-fixes.ts",
    "src/shared/diagnostic-help.ts",
    "src/shared/ruff-help.ts",
    "scripts/diagnostics/editor-probe.ts",
    "scripts/diagnostics/check-ruff-editor.ts",
    "scripts/diagnostics/ruff-examples.ts",
    "resources/diagnostics/ruff.json",
  ];
  return Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
}
const fingerprint = await inputs();
const verified: Record<
  string,
  {
    before: string;
    after: string;
    url: string;
    applied?: string;
    unsafe?: boolean;
  }
> = {};
const skipped: Record<string, string> = {};
const scratch = "# unchanged on disk\n";
function apply(text: string, edits: any[]) {
  const starts = [0];
  for (const match of text.matchAll(/\n/g)) starts.push(match.index! + 1);
  const offset = (p: any) => (starts[p.line] ?? text.length) + p.character;
  const ranges = edits
    .map((e, index) => ({
      a: offset(e.range.start),
      b: offset(e.range.end),
      value: e.newText,
      index,
    }))
    .sort((a, b) => b.a - a.a || b.b - a.b || b.index - a.index);
  let boundary = text.length;
  for (const { a, b, value } of ranges) {
    assert(a >= 0 && a <= b && b <= boundary);
    text = text.slice(0, a) + value + text.slice(b);
    boundary = a;
  }
  return text;
}
async function check(rule: any) {
  const id = rule.code,
    original = cli.verified[id];
  if (!original) return;
  const pair = documentedRuffPair(rule.explanation, id);
  assert(
    pair && sha(pair[0]) === original.before && sha(pair[1]) === original.after,
  );
  const [before, after] = pair,
    file = path.join(root, id + ".py"),
    uri = pathToFileURL(file).href;
  await fs.writeFile(file, scratch);
  try {
    const bad = (await probe.publish(file, "python", before)).find(
      (d) => d.source === "Ruff" && d.code === id,
    );
    if (!bad) {
      skipped[id] = "No matching editor marker";
      return;
    }
    if (
      !["en", "ru"].every((loc) => {
        const h = diagnosticHelp({ ...bad, path: file }, loc as "en" | "ru");
        return (
          h?.matched &&
          h.documentation === original.url &&
          !!(h.explanation || h.sourceExcerpt)
        );
      })
    ) {
      skipped[id] = "Missing documented explanation";
      return;
    }
    const actions = await probe.actions(file, bad);
    const action = actions.find(
      (a: any) =>
        a.diagnostics?.some((d: any) => d.source === "Ruff" && d.code === id) &&
        a.edit?.changes?.[uri],
    );
    let applied: string | undefined, unsafe: boolean | undefined;
    if (action) {
      assert(action.sredaPreview && action.sredaTitle?.ru);
      const edited = apply(before, action.edit.changes[uri]);
      const result = await probe.publish(file, "python", edited);
      if (
        edited !== before &&
        !result.some(
          (item) =>
            item.source === "Ruff" &&
            (item.code === id || item.code === "invalid-syntax"),
        )
      ) {
        applied = sha(edited);
        unsafe = action.title.includes("(may change behavior)");
        assert.equal(
          action.sredaTitle.ru.includes("может изменить поведение"),
          unsafe,
        );
      }
    }
    const good = await probe.publish(file, "python", after);
    if (
      good.some(
        (d) =>
          d.source === "Ruff" && (d.code === id || d.code === "invalid-syntax"),
      )
    ) {
      skipped[id] = "Finding remains";
      return;
    }
    assert.equal(await fs.readFile(file, "utf8"), scratch);
    verified[id] = {
      before: sha(before),
      after: sha(after),
      url: original.url,
      applied,
      unsafe,
    };
  } finally {
    await probe.closeFile(file);
  }
}
try {
  const enabled = new Set<string>();
  if (defaults) {
    const file = "settings_probe.py";
    await fs.writeFile(path.join(root,file),scratch);
    const result = await execute(exe,["check","--show-settings",file],root);
    assert.equal(result.code,0,result.stderr);
    const selected = /linter\.rules\.enabled = \[([\s\S]*?)\]/.exec(result.stdout);
    assert(selected);
    for (const match of selected[1].matchAll(/\(([A-Z]+\d+)\)/g)) enabled.add(match[1]);
    assert(enabled.has("F401") && !enabled.has("D100"));
  }
  const candidates = rules.filter((rule: any) => cli.verified[rule.code] && (!defaults || enabled.has(rule.code)));
  for (let i = 0; i < candidates.length; i += 8) {
    await Promise.all(candidates.slice(i, i + 8).map(check));
    if ((i + 8) % 120 === 0)
      console.log("Checked", i + 8, "of", candidates.length);
  }
  assert.deepEqual(
    await inputs(),
    fingerprint,
    "The editor or fixture changed during the audit",
  );
  await fs.writeFile(
    path.join(audit, suite + ".json"),
    JSON.stringify(
      { version, config, defaultRules: defaults ? [...enabled] : undefined, inputs: fingerprint, verified, skipped },
      null,
      2,
    ) + "\n",
  );
  console.log(
    root,
    Object.keys(verified).length,
    "rules,",
    Object.values(verified).filter((v) => v.applied).length,
    "editor repairs,",
    Object.keys(skipped).length,
    "unconfirmed",
  );
} finally {
  probe.close();
}
