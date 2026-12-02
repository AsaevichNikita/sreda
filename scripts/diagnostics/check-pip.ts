import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ProjectService } from "../../src/main/project";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { pipFix, pipRules, pipBuildRules } from "../../src/shared/pip-help";
import type { Diagnostic } from "../../src/shared/types";

const sha = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const inputs = [
  "scripts/diagnostics/check-pip.ts",
  "scripts/diagnostics/pip-wheels.py",
  "src/main/pip-manifest.ts",
  "src/main/pip-diagnostics.ts",
  "src/main/managed-project.ts",
  "src/main/project.ts",
  "src/shared/pip-help.ts",
  "src/shared/manifest-edit.ts",
  "src/shared/diagnostic-help.ts",
  "src/renderer/quick-fixes.ts",
  "src/renderer/Editor.tsx",
];
const fingerprint = async () =>
  Object.fromEntries(
    await Promise.all(
      inputs.map(async (file) => [file, sha(await fs.readFile(file))]),
    ),
  );
const beforeInputs = await fingerprint();
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "pip-"));
const tools = new ToolRegistry(() => ({
  locale: "ru",
  theme: "system",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const python = await tools.require("python"),
  wheelhouse = path.join(base, "wheel house");
const packed = await execute(
  python,
  [path.resolve("scripts/diagnostics/pip-wheels.py"), wheelhouse],
  base,
);
assert.equal(packed.code, 0, packed.stderr);
const wheel = path.join(wheelhouse, "sreda_demo-1.0-py3-none-any.whl");
const digest = sha(await fs.readFile(wheel));
const pin = "sreda-demo==1.0",
  hashed = pin + " --hash=sha256:" + digest;
type Sample = {
  id: string;
  bad: string;
  good: string;
  version: string;
  fix: boolean;
  warning: boolean;
  constraint: boolean;
};
const examples: Sample[] = [];
function add(
  id: string,
  bad: string,
  good = pin,
  version = "1.0",
  fix = false,
  warning = false,
  constraint = false,
) {
  examples.push({ id, bad, good, version, fix, warning, constraint });
}
add("version-operator", "sreda-demo=>1.0", "sreda-demo>=1.0", "2.0", true);
add("requirement-name", "==1.0");
add(
  "specifier-separator",
  "sreda-demo>=1.0 <2.0",
  "sreda-demo>=1.0, <2.0",
  "1.0",
  true,
);
add(
  "extras-separator",
  "sreda-demo[cli web]==1.0",
  "sreda-demo[cli, web]==1.0",
  "1.0",
  true,
);
add("extra-name", "sreda-demo[cli,]==1.0", "sreda-demo[cli]==1.0", "1.0", true);
add("extras-bracket", "sreda-demo[cli", "sreda-demo[cli]", "2.0", true);
add(
  "version-parenthesis",
  "sreda-demo(>=1.0",
  "sreda-demo(>=1.0)",
  "2.0",
  true,
);
add("wildcard-comparison", "sreda-demo>=1.*", "sreda-demo==1.*");
add("local-version", "sreda-demo>=1.0+lab", "sreda-demo>=1.0", "2.0");
add("direct-url", "sreda-demo @", "sreda-demo @ " + pathToFileURL(wheel).href);
add(
  "url-marker",
  "sreda-demo @ " + pathToFileURL(wheel).href + " something",
  "sreda-demo @ " + pathToFileURL(wheel).href,
);
add(
  "marker-operand",
  pin + '; wrong_variable == "CPython"',
  pin + '; platform_python_implementation == "CPython"',
);
add(
  "marker-operator",
  pin + '; platform_python_implementation = "CPython"',
  pin + '; platform_python_implementation == "CPython"',
  "1.0",
  true,
);
add(
  "marker-not-in",
  pin + '; python_version not "0"',
  pin + '; python_version not in "0"',
);
add(
  "marker-parenthesis",
  pin + '; (python_version >= "3"',
  pin + '; (python_version >= "3")',
);
add(
  "marker-end",
  pin + '; python_version >= "3" trailing',
  pin + '; python_version >= "3"',
);
add("include-missing", "-r absent.in", "-r included.in");
add("include-cycle", "-r deps.in", "-r included.in");
add("unknown-option", "--find-linkk cache\n" + pin, pin);
add("option-argument", "--find-links\n" + pin, pin);
add("option-quotes", '--find-links "unterminated\n' + pin, pin);
add("hash-format", pin + " --hash=oops", hashed);
add("hash-algorithm", pin + " --hash=md5:0000", hashed);
add("hash-mismatch", pin + " --hash=sha256:" + "0".repeat(64), hashed);
add("hash-missing", "--require-hashes\n" + pin, "--require-hashes\n" + hashed);
add(
  "hash-unpinned",
  "--require-hashes\nsreda-demo>=1.0",
  "--require-hashes\n" + hashed,
);
add("constraint-extra", "sreda-demo[cli]==1.0", pin, "1.0", false, false, true);
add("constraint-editable", "-e .", pin, "1.0", false, false, true);
add(
  "resolution-conflict",
  "sreda-parent==1.0\n" + pin,
  "sreda-parent==1.0\nsreda-demo==2.0",
  "2.0",
);
add("distribution-missing", "sreda-demo==99");
add("python-version", "sreda-future==1.0\n" + pin, pin);
add(
  "unknown-extra",
  "sreda-demo[wrong]==1.0",
  "sreda-demo[cli]==1.0",
  "1.0",
  false,
  true,
);
add("editable-target", "-e unknown-editable\n" + pin, pin);
add("project-metadata", "-e .\n" + pin, pin);
add("wheel-filename", "bad.whl", pathToFileURL(wheel).href);
add(
  "unsupported-wheel",
  "sreda_demo-1.0-cp29-cp29-zos.whl",
  pathToFileURL(wheel).href,
);
add("invalid-wheel", "bad_zip-1-py3-none-any.whl", pathToFileURL(wheel).href);
const project =
  '[build-system]\nrequires = []\nbuild-backend = "builder"\nbackend-path = ["."]';
add("build-requires-missing", project.replace("requires = []\n", ""), project);
add(
  "build-requires-type",
  project.replace("[]", '"sreda-demo==1.0"'),
  project.replace("[]", '["sreda-demo==1.0"]'),
  "1.0",
  true,
);
add(
  "build-requires-specifier",
  project.replace("[]", '["sreda-demo=>1.0"]'),
  project.replace("[]", '["sreda-demo>=1.0"]'),
);
add("build-toml", project.replace("[]", "[,]"), project);
add(
  "backend-unavailable",
  project.replace('"builder"', '"missing_backend"'),
  project,
);
add(
  "build-dependency-install",
  project.replace("[]", '["sreda-demo==99"]'),
  project.replace("[]", '["sreda-demo==1.0"]'),
);
const allRules = [...pipRules, ...pipBuildRules];
assert.deepEqual(
  examples.map((x) => x.id).sort(),
  allRules.map((x) => x.id).sort(),
);
const verified: Record<string, object> = {},
  skipped: Record<string, string> = {};
let pipVersion = "";
async function check(s: Sample) {
  const root = path.join(base, s.id),
    dir = path.join(root, "зависимости проекта");
  await fs.mkdir(dir, { recursive: true });
  const req = path.join(root, "requirements.txt");
  let child = path.join(dir, "deps.in");
  const comment = "# проверка 🌱\n",
    contents = (value: string) => comment + value + "\n";
  await fs.writeFile(
    req,
    "--no-index\n--find-links " +
      pathToFileURL(wheelhouse).href +
      "\n" +
      (s.constraint
        ? pin + '\n-c "зависимости проекта/deps.in"\n'
        : '-r "зависимости проекта/deps.in"\n'),
  );
  if (s.id.startsWith("include-"))
    await fs.writeFile(path.join(dir, "included.in"), pin + "\n");
  if (s.id === "invalid-wheel" || s.id === "wheel-filename")
    await fs.writeFile(path.join(root, s.bad), "invalid");
  if (s.id === "unsupported-wheel")
    await fs.copyFile(wheel, path.join(root, s.bad));
  if (pipBuildRules.some((r) => r.id === s.id)) {
    await fs.writeFile(child, "./компонент\n");
    const local = path.join(root, "компонент");
    await fs.mkdir(local);
    await fs.copyFile(wheel, path.join(local, path.basename(wheel)));
    await fs.writeFile(
      path.join(local, "builder.py"),
      "from pathlib import Path\nimport shutil\ndef build_wheel(wheel_directory,config_settings=None,metadata_directory=None):\n" +
        "    source = next(Path(__file__).parent.glob('*.whl'))\n    shutil.copyfile(source,Path(wheel_directory) / source.name)\n    return source.name\n",
    );
    child = path.join(local, "pyproject.toml");
  }
  await fs.writeFile(child, contents(s.bad));
  await fs.writeFile(
    path.join(root, "main.py"),
    "import sreda_demo\nprint('installed-' + sreda_demo.installed_version())\n",
  );
  let issues: Diagnostic[] = [];
  let revealed = false;
  const svc = new ProjectService(await inspectWorkspace(root), tools, (e) => {
    if (e.type === "diagnostics") {
      issues = e.items;
      if (e.reveal) revealed = true;
    }
  });
  try {
    const bad = await svc.build().catch((error) => {
      if (!issues.length) throw error;
      return { code: 1 };
    });
    const d = issues.find((i) => i.source === "pip" && i.code === s.id);
    assert(d, JSON.stringify(issues).slice(0, 720));
    assert.equal(issues.filter((i) => i.code === s.id).length, 1);
    assert.equal(d.severity, s.warning ? "warning" : "error");
    assert.equal(bad.code === 0, s.warning);
    assert.equal(revealed, !s.warning);
    assert.equal(
      path.relative(child, d.path),
      "",
      "Expected the included manifest, got " + d.path,
    );
    assert(d.line >= 2 && d.line <= s.bad.split("\n").length + 1);
    const ru = diagnosticHelp(d),
      en = diagnosticHelp(d, "en");
    assert(
      ru?.matched &&
        en?.matched &&
        ru.explanation !== en.explanation &&
        ru.documentation === en.documentation,
    );
    assert.equal(ru.documentation, allRules.find((r) => r.id === s.id)!.url);
    if (s.id === "resolution-conflict")
      assert(
        d.relatedNotes?.some((note) =>
          note.includes("depends on sreda-demo==2.0"),
        ),
      );
    let after = contents(s.good);
    if (s.fix) {
      const lines = contents(s.bad).split("\n"),
        uri = pathToFileURL(child).href,
        stamp = (await fs.stat(child)).mtimeMs;
      const fix = pipFix(d, lines[d.line - 1], stamp, uri);
      assert(fix, JSON.stringify(d));
      assert.equal(pipFix(d, lines[d.line - 1], stamp + 1, uri), undefined);
      assert.equal(pipFix(d, lines[d.line - 1] + " ", stamp, uri), undefined);
      const edit = fix.edit.changes[uri][0],
        pos = edit.range.start,
        row = lines[pos.line];
      lines[pos.line] =
        row.slice(0, pos.character) +
        edit.newText +
        row.slice(edit.range.end.character);
      assert.equal(lines.join("\n"), after);
      after = lines.join("\n");
    }
    await fs.writeFile(child, after);
    const good = await svc.build();
    assert.equal(good.code, 0, JSON.stringify(issues));
    assert(!issues.some((i) => i.code === s.id || i.severity === "error"));
    const exe = path.join(
      root,
      ".venv",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    );
    const run = await execute(exe, ["main.py"], root);
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.stdout.trim(), "installed-" + s.version);
    const version = (
      await execute(exe, ["-c", "import pip; print(pip.__version__)"], root)
    ).stdout.trim();
    assert.equal(version, "26.1.2");
    pipVersion = version;
    verified[s.id] = {
      before: sha(contents(s.bad)),
      after: sha(after),
      runtime: run.stdout.trim(),
      severity: d.severity,
      file: path.relative(root, d.path),
      line: d.line,
      column: d.column,
      url: ru.documentation,
      fix: s.fix,
    };
  } finally {
    await svc.stop();
  }
}
const only = process.argv.slice(2),
  queue = examples.filter((s) => !only.length || only.includes(s.id));
assert(queue.length);
let cursor = 0;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (cursor < queue.length) {
      const s = queue[cursor++];
      try {
        await check(s);
      } catch (e) {
        skipped[s.id] = String(e).slice(0, 1050);
      }
      console.log(s.id, skipped[s.id] ?? "verified");
    }
  }),
);
assert.deepEqual(await fingerprint(), beforeInputs);
if (!only.length)
  await fs.writeFile(
    path.join(audit, "pip.json"),
    JSON.stringify(
      { version: pipVersion, inputs: beforeInputs, verified, skipped },
      null,
      2,
    ) + "\n",
  );
console.log(
  Object.keys(verified).length,
  "verified,",
  Object.keys(skipped).length,
  "unconfirmed",
);
if (Object.keys(skipped).length) process.exitCode = 1;
