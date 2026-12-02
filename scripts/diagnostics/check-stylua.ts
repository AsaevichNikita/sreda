import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { formatDocument } from "../../src/main/format";
import { inspectWorkspace } from "../../src/main/workspace";
import { LanguageManager } from "../../src/main/language";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { styluaFix, styluaRules } from "../../src/shared/stylua-syntax";
import type { Diagnostic } from "../../src/shared/types";

// Mark the token reported by the formatter, including cases where it points
// at a preceding delimiter rather than the place where a repair belongs.
const cases: [string, string, string][] = [
  ["then", 'if "чай🌱" §return 1 end', 'if "чай🌱" then return 1 end'],
  ["condition", "§if then end", "if true then end"],
  ["loop-do", "while false §break end", "while false do break end"],
  [
    "block-end",
    "function count()\n  §return 1",
    "function count()\n  return 1\nend",
  ],
  ["repeat-until", "repeat print(1)§", "repeat print(1) until true"],
  ["for-name", "§for 1=1,3 do end", "for i=1,3 do end"],
  ["for-in", "for k,v §pairs({}) do end", "for k,v in pairs({}) do end"],
  ["for-iterator", "for k §in do end", "for k in pairs({}) do end"],
  ["for-start", "for i§=,3 do end", "for i=1,3 do end"],
  ["for-limit", "for i=1 §do end", "for i=1,3 do end"],
  ["for-step", "for i=1§,3, do end", "for i=1,3,1 do end"],
  ["function-name", "function §42() end", "function answer() return 42 end"],
  ["function-body", "local §function f x end", "local function f(x) end"],
  ["parameters", "function f(x, §1) end", "function f(x, y) end"],
  ["closing-paren", "print§(42", "print(42)"],
  ["index", "local t={1}; return t§[]", "local t={1}; return t[1]"],
  ["closing-bracket", "local t={1}; return t§[1", "local t={1}; return t[1]"],
  ["table-fields", "local t={x=1 §y=2}", "local t={x=1, y=2}"],
  ["table-key-equals", 'local t={§["имя"] 2}', 'local t={["имя"] = 2}'],
  ["member-name", "local t={x=1}; return t§.", "local t={x=1}; return t.x"],
  [
    "method-arguments",
    "local t={}; function t:run() end; t:§run",
    "local t={}; function t:run() end; t:run()",
  ],
  ["local-name", "local §1 = 2", "local count = 2"],
  ["attribute-close", "local n <const §= 2", "local n <const> = 2"],
  ["assignment-value", "local a; a §=", "local a; a = 1"],
  ["operand", "return 2 §+", "return 2 + 3"],
  ["trailing-comma", 'print("чай🌱"§,)', 'print("чай🌱")'],
  ["string", "return §'чай", "return 'чай'"],
  ["comment", "§--[=[ заметка", "--[=[ заметка ]=]"],
  ["number", "return §0x", "return 0x20"],
  ["label", "§goto ", "goto done\n::done::"],
  ["after-return", "return 1\n§print(1)", "print(1)\nreturn 1"],
  [
    "not-equal",
    'if "чай🌱" §!= "" then return 1 end',
    'if "чай🌱" ~= "" then return 1 end',
  ],
];
const inputs = [
  "scripts/diagnostics/check-stylua.ts",
  "src/main/format.ts",
  "src/main/stylua-diagnostics.ts",
  "src/shared/stylua-syntax.ts",
  "src/shared/diagnostic-help.ts",
];
const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
async function hashes() {
  return Object.fromEntries(
    await Promise.all(inputs.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
}
const start = await hashes();
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "stylua-"));
// Import a non-Lua workspace and leave a different, valid file on disk.
await fs.writeFile(path.join(root, "pom.xml"), "<project/>");
const dir = path.join(root, "скрипты"),
  file = path.join(dir, "проверка.lua");
await fs.mkdir(dir);
const disk = 'return "saved"\n';
await fs.writeFile(file, disk);
const workspace = await inspectWorkspace(root);
assert.equal(workspace.buildSystem, "maven");
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const language = new LanguageManager(workspace, tools, () => {});
const formatter = await tools.require("stylua"),
  lua = await tools.require("lua");
const version = (await execute(formatter, ["--version"], root)).stdout.trim();
const runtime = (await execute(lua, ["-v"], root)).stdout.trim();
assert.equal(version, "stylua 2.6.0");
assert.match(runtime, /^Lua 5\.4\.8\b/);
const spec = await fs.readFile(
  path.join(await tools.localDirectory(), "lua-source/doc/manual.html"),
  "utf8",
);
const uri = pathToFileURL(file).href;
async function format(source: string) {
  let items: Diagnostic[] | undefined;
  const output = await formatDocument(
    file,
    source,
    root,
    tools,
    language,
    (result) => {
      items = result;
    },
  );
  assert(items);
  return { output, items };
}
const compile = (s: string) =>
  execute(lua, ["-e", "assert(load(io.read('*a'), 'sreda', 't'))"], root, {
    input: s,
  });
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
try {
  assert.deepEqual(
    cases.map(([id]) => id).sort(),
    styluaRules.map(([id]) => id).sort(),
  );
  for (const [id, marked, correction] of cases) {
    try {
      const source = (s: string) =>
        "-- проверка 🌱\r\n" + s.replaceAll("\n", "\r\n");
      const before = source(marked.replace("§", "")),
        after = source(correction);
      const rejected = await format(before);
      assert.equal(rejected.output, before);
      const issue = rejected.items.find(
        (d) => d.source === "StyLua" && d.path === file && d.code === id,
      );
      assert(issue, JSON.stringify(rejected.items.map((i) => i.message)));
      const prefix = source(marked).split("§")[0].split("\r\n");
      assert.deepEqual(
        [issue.line, issue.column],
        [prefix.length, prefix.at(-1)!.length + 1],
      );
      const ru = diagnosticHelp(issue),
        en = diagnosticHelp(issue, "en");
      assert(
        ru?.matched &&
          en?.matched &&
          ru.explanation !== en.explanation &&
          ru.documentation,
      );
      assert.equal(en.documentation, ru.documentation);
      assert(
        spec.includes('name="' + new URL(ru.documentation).hash.slice(1) + '"'),
      );
      const lines = before.split("\r\n"),
        row = issue.line - 1;
      const action = styluaFix(issue, lines[row], uri);
      if (action) {
        const { range, newText } = action.edit.changes[uri][0];
        assert.equal(range.start.line, row);
        assert.equal(range.end.line, row);
        assert.equal(styluaFix(issue, " " + lines[row], uri), undefined);
        lines[row] =
          lines[row].slice(0, range.start.character) +
          newText +
          lines[row].slice(range.end.character);
        assert.equal(lines.join("\r\n"), after);
      }
      const formatted = await format(after);
      assert.deepEqual(formatted.items, []);
      assert.equal((await format(formatted.output)).output, formatted.output);
      assert.notEqual((await compile(before)).code, 0);
      assert.equal((await compile(formatted.output)).code, 0);
      verified[id] = {
        before: sha(before),
        after: sha(after),
        formatted: sha(formatted.output),
        line: issue.line,
        column: issue.column,
        url: ru.documentation,
        explanation: ru.explanation,
        discussion: ru.discussion,
        fix: !!action,
      };
    } catch (error) {
      skipped[id] = String(error);
    }
  }
  assert.equal(await fs.readFile(file, "utf8"), disk);
  assert.deepEqual(await hashes(), start);
  await fs.writeFile(
    path.join(audit, "stylua.json"),
    JSON.stringify(
      { version, runtime, inputs: start, verified, skipped },
      null,
      2,
    ) + "\n",
  );
  console.log("StyLua:", Object.keys(verified).length, "verified.", skipped);
  assert.deepEqual(skipped, {});
} finally {
  language.close();
}
