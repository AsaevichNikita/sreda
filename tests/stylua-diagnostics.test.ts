import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { formatDocument } from "../src/main/format";
import { inspectWorkspace } from "../src/main/workspace";
import { ToolRegistry } from "../src/main/tools";
import { LanguageManager } from "../src/main/language";
import { styluaProblems } from "../src/main/stylua-diagnostics";
import { styluaFix } from "../src/shared/stylua-syntax";
import { diagnosticHelp } from "../src/shared/diagnostic-help";

test("StyLua locations respect UTF-16 and line endings and reject invalid byte spans", () => {
  const content = "--🌱\r--я\r\nif !f then\nend";
  const file = "one.lua";
  const start = Buffer.byteLength(content.split("!")[0]);
  const record = {
    filename: "stdin",
    type: "parse_error",
    message: "unexpected character !",
    location: { start, end: start + 1 },
  };
  const entries = [
    { ...record, filename: "another.lua" },
    { ...record, location: { start: 3, end: 6 } }, // Inside the UTF-8 encoding of 🌱.
    { ...record, location: { start, end: 999 } },
    { ...record, location: { start, end: start - 1 } },
    record,
  ];
  const { items } = styluaProblems(JSON.stringify(entries), file, content);
  assert.equal(items.length, 1);
  const [issue] = items;
  assert.deepEqual(
    [issue.line, issue.column, issue.endLine, issue.endColumn],
    [3, 4, 3, 5],
  );
  assert.equal(issue.code, undefined);
  assert.equal(diagnosticHelp(issue)?.matched, false);
  assert.equal(styluaFix(issue, "if !f then", "file:///one.lua"), undefined);
});

test("StyLua returns an actionable config error and keeps valid and empty unsaved files usable", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-stylua-"));
  const dir = path.join(root, "scripts");
  await fs.mkdir(dir);
  const file = path.join(dir, "sample.lua");
  const saved = "return 10\n";
  await fs.writeFile(file, saved);
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "ru",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  const manager = new LanguageManager(
    await inspectWorkspace(root),
    tools,
    () => {},
  );
  const source = "local x= 1\nreturn x";
  try {
    const config = path.join(root, "stylua.toml");
    await fs.writeFile(config, 'indent_type = "missing-option"\n');
    let reports = 0;
    const format = (s: string) =>
      formatDocument(file, s, root, tools, manager, (items) => {
        reports++;
        assert.deepEqual(items, []);
      });
    await assert.rejects(
      format(source),
      /Config file.*format.*missing-option/is,
    );
    assert.equal(reports, 0);
    await fs.writeFile(config, 'indent_type = "Spaces"\n');
    assert.equal(
      (await format(source)).replaceAll("\r\n", "\n"),
      "local x = 1\nreturn x\n",
    );
    assert.equal((await format("")).trim(), "");
    assert.equal(reports, 2);
    assert.equal(await fs.readFile(file, "utf8"), saved);
  } finally {
    manager.close();
  }
});
