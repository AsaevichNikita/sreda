import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { execute } from "../../src/main/process";
import {
  diagnosticHelp,
  documentationUrls,
} from "../../src/shared/diagnostic-help";
import {
  goModuleEdit,
  goModuleRules,
  goReplaceDiscussion,
} from "../../src/shared/go-module-help";
import { manifestFix } from "../../src/shared/manifest-edit";
import type { Diagnostic } from "../../src/shared/types";

const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "go-modules-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
Object.assign(process.env, {
  GOPROXY: "off",
  GOSUMDB: "off",
  GOTOOLCHAIN: "local",
  GOWORK: "auto",
});
const version = (
  await execute(await tools.require("go"), ["version"], base)
).stdout.trim();
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const inputs = [
  "scripts/diagnostics/check-go-modules.ts",
  "src/main/go-module-diagnostics.ts",
  "src/main/managed-project.ts",
  "src/main/project.ts",
  "src/main/workspace.ts",
  "src/shared/go-module-help.ts",
  "src/shared/manifest-edit.ts",
  "src/shared/diagnostic-help.ts",
  "src/renderer/quick-fixes.ts",
  "src/renderer/Editor.tsx",
];
const fingerprint = async () =>
  Object.fromEntries(
    await Promise.all(
      inputs.map(async (name) => [name, sha(await fs.readFile(name))]),
    ),
  );
const initial = await fingerprint();
const header = "module example.test/app\n\ngo 1.24.0\n\n";
const requirement = "require example.test/lib v1.0.0";
const replacement = "replace example.test/lib => ./lib";
const mod = header + requirement + "\n" + replacement + "\n";
const work = "go 1.24.0\nuse .\n";
type Case = {
  id: string;
  bad: string;
  good: string;
  row: number;
  file: "go.mod" | "go.work";
  fix: boolean;
};
const cases: Case[] = [];
function add(
  id: string,
  bad: string,
  good: string,
  row: number,
  fix = false,
  file: Case["file"] = "go.mod",
) {
  cases.push({ id, bad, good, row, file, fix });
}
add("major-version", mod.replace(" v1.0.0", " v2.0.0"), mod, 5);
add(
  "local-version",
  mod.replace("./lib", "./lib v1.0.0  // локальная 🌱"),
  mod.replace("./lib", "./lib  // локальная 🌱"),
  6,
  true,
);
add("replace-path", mod.replace("./lib", "lib"), mod, 6);
add("replace-syntax", mod.replace("=>", "->"), mod, 6, true);
add("replace-manifest", mod.replace("./lib", "./empty"), mod, 6);
add("replace-conflict", mod + "replace example.test/lib => ./empty\n", mod, 1);
add("duplicate-directive", mod + "module example.test/wrong\n", mod, 7);
add("unknown-directive", mod.replace("require ", "requires "), mod, 5, true);
add("go-version", mod.replace("go 1.24.0", "go one"), mod, 3);
add("module-missing", mod.replace("module example.test/app", ""), mod, 1);
add(
  "module-arguments",
  mod.replace("example.test/app", "example.test/app extra"),
  mod,
  1,
);
add(
  "dependency-arguments",
  mod.replace(requirement, "require example.test/lib"),
  mod,
  5,
);
add(
  "open-block",
  mod + "exclude (\nexample.test/lib v1.2.0\n",
  mod + "exclude (\nexample.test/lib v1.2.0\n)\n",
  7,
);
add(
  "block-trailing",
  mod +
    "exclude (\nexample.test/lib v1.2.0\n) exclude example.test/lib v1.3.0\n",
  mod +
    "exclude (\nexample.test/lib v1.2.0\n)\nexclude example.test/lib v1.3.0\n",
  9,
);
add(
  "unclosed-string",
  mod.replace("module example.test/app", 'module "example.test/app'),
  mod,
  1,
);
add("block-comment", mod + "/* заметка */\n", mod + "// заметка \n", 7, true);
add(
  "retract-interval",
  mod + "retract [v1.2.0,]\n",
  mod + "retract [v1.2.0, v1.2.2]\n",
  7,
);
add(
  "godebug-syntax",
  mod + "godebug panicnil\n",
  mod + "godebug panicnil=0\n",
  7,
);
add(
  "godebug-unknown",
  mod + "godebug unknownsetting=1\n",
  mod + "godebug panicnil=1\n",
  7,
);
add(
  "toolchain-name",
  mod + "toolchain invalidname\n",
  mod + "toolchain default\n",
  7,
);
add("tool-arguments", mod + "tool ./tools/a ./tools/b\n", mod, 7);
add("toolchain-minimum", mod.replace("1.24.0", "1.99.0"), mod, 3);
add("work-missing", work + "use ./absent\n", work, 3, false, "go.work");
add("work-duplicate-path", work + "use .\n", work, 3, false, "go.work");
add("work-version", work.replace("1.24.0", "1.20"), work, 1, false, "go.work");
add(
  "work-duplicate-module",
  work + "use ./lib\nuse ./copy\n",
  work + "use ./lib\n",
  1,
  false,
  "go.work",
);
add(
  "work-unlisted",
  work.replace("use .", "use ./lib"),
  work,
  1,
  false,
  "go.work",
);
add(
  "work-use",
  work.replace("use .", "use . ./lib"),
  work,
  2,
  false,
  "go.work",
);
add(
  "work-replace",
  work + "use ./lib\nreplace example.test/lib => ./copy\n",
  work + "use ./lib\n",
  4,
  false,
  "go.work",
);
assert.deepEqual(
  new Set(cases.map((c) => c.id)),
  new Set(goModuleRules.map((r) => r.id)),
);
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
async function check(c: Case) {
  const root = await fs.mkdtemp(path.join(base, c.id + "-"));
  for (const dir of ["lib", "copy"]) {
    await fs.mkdir(path.join(root, dir));
    await fs.writeFile(
      path.join(root, dir, "go.mod"),
      "module example.test/lib\n\ngo 1.24.0\n",
    );
    await fs.writeFile(
      path.join(root, dir, "lib.go"),
      'package lib\nfunc Value() string { return "module-ok" }\n',
    );
  }
  await fs.mkdir(path.join(root, "empty"));
  await fs.writeFile(
    path.join(root, "main.go"),
    'package main\nimport ("fmt"; "example.test/lib")\nfunc main() { fmt.Println(lib.Value()) }\n',
  );
  await fs.writeFile(path.join(root, "go.mod"), mod);
  const file = path.join(root, c.file);
  await fs.writeFile(file, c.bad);
  let items: Diagnostic[] = [],
    revealed = false;
  const svc = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (event) => {
      if (event.type === "diagnostics") {
        items = event.items;
        revealed ||= !!event.reveal;
      }
    },
  );
  try {
    await assert.rejects(() => svc.build());
    const found = items.filter(
      (d) => d.source === "Go modules" && d.code === c.id,
    );
    assert.equal(found.length, 1, JSON.stringify(items));
    const issue = found[0];
    assert(revealed);
    assert.equal(path.relative(root, issue.path), c.file);
    assert.equal(issue.line, c.row);
    assert.equal(issue.severity, "error");
    const ru = diagnosticHelp(issue),
      en = diagnosticHelp(issue, "en");
    assert(
      ru?.matched &&
        en?.matched &&
        ru.explanation !== en.explanation &&
        documentationUrls.has(ru.documentation),
    );
    if (c.id === "replace-path")
      assert.equal(ru.discussion, goReplaceDiscussion);
    if (c.id === "replace-conflict")
      assert.deepEqual(issue.relatedNotes, ["./lib", "./empty"]);
    const stamp = (await fs.stat(file)).mtimeMs,
      lines = c.bad.split("\n"),
      row = lines[c.row - 1];
    const edit = goModuleEdit(issue, row, stamp);
    assert.equal(!!edit, c.fix);
    let after = c.good;
    if (edit) {
      const action = manifestFix(edit, row, c.row, pathToFileURL(file).href);
      assert(action);
      const [change] = Object.values(action.edit.changes)[0];
      lines[c.row - 1] =
        row.slice(0, change.range.start.character) +
        change.newText +
        row.slice(change.range.end.character);
      after = lines.join("\n");
      assert.equal(after, c.good);
      assert.equal(goModuleEdit(issue, row + " ", stamp), undefined);
      assert.equal(goModuleEdit(issue, row, stamp + 1), undefined);
    }
    await fs.writeFile(file, after);
    assert.equal((await svc.build()).code, 0);
    assert(!items.some((d) => d.severity === "error"));
    const launch = await svc.launchSpec(svc.workspace.targets[0]?.name, []);
    const result = await execute(launch.command, launch.args, root);
    assert.equal(result.code, 0);
    assert.equal(result.stdout.trim(), "module-ok");
    verified[c.id] = {
      before: sha(c.bad),
      after: sha(after),
      runtime: "module-ok",
      file: c.file,
      line: c.row,
      column: issue.column,
      fix: c.fix,
      url: ru.documentation,
    };
  } finally {
    await svc.stop();
  }
}
const only = process.argv.slice(2),
  queue = cases.filter((c) => !only.length || only.includes(c.id));
assert(queue.length);
let cursor = 0;
await Promise.all(
  Array.from({ length: 2 }, async () => {
    while (cursor < queue.length) {
      const c = queue[cursor++];
      try {
        await check(c);
      } catch (e) {
        skipped[c.id] = String(e).slice(0, 1250);
      }
      console.log(c.id, skipped[c.id] ?? "verified");
    }
  }),
);
assert.deepEqual(await fingerprint(), initial);
if (!only.length)
  await fs.writeFile(
    path.join(audit, "go-modules.json"),
    JSON.stringify({ version, inputs: initial, verified, skipped }, null, 2) +
      "\n",
  );
console.log(
  Object.keys(verified).length,
  "verified,",
  Object.keys(skipped).length,
  "unconfirmed",
);
if (Object.keys(skipped).length) process.exitCode = 1;
