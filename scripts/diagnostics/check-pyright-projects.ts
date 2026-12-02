import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { ToolRegistry } from "../../src/main/tools";
import { projectPython } from "../../src/main/managed-project";
import { execute } from "../../src/main/process";
import { documentLanguage } from "../../src/shared/languages";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { diagnosticExample } from "../../src/shared/diagnostic-example";
import examples from "../../src/shared/pyright-project-examples.json";
import catalog from "../../resources/diagnostics/pyright.json";
import { editorProbe } from "./editor-probe";

type Rule = keyof typeof examples;
const version = createRequire(import.meta.url)("pyright/package.json").version;
assert.equal(version, "1.1.414");
const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
const files = [
  "scripts/diagnostics/check-pyright-projects.ts",
  "scripts/diagnostics/editor-probe.ts",
  "src/main/managed-project.ts",
  "src/main/language.ts",
  "src/main/language-spec.ts",
  "src/main/diagnostic-catalog.ts",
  "src/shared/languages.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/diagnostic-example.ts",
  "src/shared/pyright-project-examples.json",
  "src/renderer/DiagnosticExplanation.tsx",
  "src/renderer/App.tsx",
  "resources/diagnostics/pyright.json",
];
const fingerprint = async () =>
  Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, sha(await fs.readFile(f))])),
  );
const inputs = await fingerprint();
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  tools: {},
  fontSize: 14,
  recent: [],
}));
const python = await tools.require("python");
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "pyright-projects-"));
const interpreter = (await execute(python, ["--version"], base)).stdout.trim();
const utf8 = { ...process.env, PYTHONIOENCODING: "utf-8" };
async function write(root: string, relative: string, text: string) {
  const file = path.join(root, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}
const checks: Record<Rule, string> = {
  reportIncompleteStub: "import inventory; assert inventory.size == 3",
  reportInvalidStubStatement: "import inventory; assert inventory.size == 3",
  reportUntypedBaseClass:
    "from models import Base, derived; assert issubclass(derived(), Base)",
  reportUntypedClassDecorator:
    "from models import configure; assert configure(lambda c: c).__name__ == 'Item'",
  reportUntypedFunctionDecorator:
    "from handlers import configure; assert configure(lambda f: f)() == 3",
  reportPrivateImportUsage: "from main import value; assert value == 3",
  reportImportCycles:
    "import aa_cycle, zz_peer; assert aa_cycle.value == zz_peer.count == 3",
  reportMissingModuleSource: "from main import value; assert value == 3",
  reportMissingTypeStubs: "from main import value; assert value == 3",
};
async function check(rule: Rule) {
  const sample = examples[rule];
  const root = path.join(base, rule);
  await write(
    root,
    "pom.xml",
    "<project><modelVersion>4.0.0</modelVersion><groupId>local</groupId><artifactId>mixed</artifactId><version>1</version></project>",
  );
  const isCycle = rule === "reportImportCycles",
    stub = sample.file.endsWith(".pyi");
  const file = path.join(root, sample.file);
  await write(root, sample.file, sample.before + "\n");
  if (stub) {
    await write(root, "inventory.py", "size = 3\n");
    await write(
      root,
      "client.py",
      "from inventory import size\nvalue: int = size\n",
    );
  }
  if (isCycle) {
    await write(
      root,
      "zz_peer.py",
      "from aa_cycle import value\nfrom shared import count as count\n",
    );
    await write(root, "shared.py", "count = 3\n");
  }
  let runtime = python,
    site: string | undefined;
  if (
    [
      "reportMissingModuleSource",
      "reportMissingTypeStubs",
      "reportPrivateImportUsage",
    ].includes(rule)
  ) {
    const env = await execute(
      python,
      ["-m", "venv", "--without-pip", path.join(root, ".venv")],
      root,
    );
    assert.equal(env.code, 0, env.stderr);
    runtime = await projectPython(root, tools);
    assert.notEqual(runtime, python);
    const location = await execute(
      runtime,
      [
        "-I",
        "-X",
        "utf8",
        "-c",
        "import sysconfig; print(sysconfig.get_path('purelib'))",
      ],
      root,
      { env: utf8 },
    );
    assert.equal(location.code, 0, location.stderr);
    site = location.stdout.trim();
    assert.ok(
      !path.isAbsolute(path.relative(root, site)) &&
        !path.relative(root, site).startsWith(".."),
    );
    if (rule === "reportMissingModuleSource")
      await write(site, "onlystub-stubs/__init__.pyi", "count: int\n");
    if (rule === "reportMissingTypeStubs")
      await write(
        site,
        "plainhelpers/__init__.py",
        "def echo(value): return value\n",
      );
    if (rule === "reportPrivateImportUsage") {
      await write(site, "typedhelpers/py.typed", "");
      await write(site, "typedhelpers/__init__.py", "from .impl import echo\n");
      await write(
        site,
        "typedhelpers/impl.py",
        "def echo(value: int) -> int: return value\n",
      );
    }
  }
  const lang = documentLanguage(file, sample.before);
  assert.equal(lang, "python");
  let probe = await editorProbe(root, tools, "Pyright"),
    mode = "basic",
    prefix = "";
  const publish = (s: string) => probe.publish(file, lang!, s + "\n");
  const target = (d: any) =>
    d.source?.toLowerCase() === "pyright" && d.code === rule;
  const restart = async () => {
    probe.close();
    probe = await editorProbe(root, tools, "Pyright");
  };
  try {
    let items = await publish(sample.before);
    if (!items.some(target)) {
      if (isCycle) {
        mode = "project";
        await write(
          root,
          "pyrightconfig.json",
          JSON.stringify({
            typeCheckingMode: "basic",
            reportImportCycles: "warning",
          }),
        );
        await restart();
        const peer = path.join(root, "zz_peer.py");
        await probe.publish(peer, "python", await fs.readFile(peer, "utf8"));
      } else {
        prefix = "# pyright: " + rule + "=warning\n";
        mode = "file";
      }
      items = await publish(prefix + sample.before);
    }
    const issue = items.find(target);
    assert.ok(issue, JSON.stringify(items.map((d) => [d.code, d.message])));
    assert.equal(issue.reference?.url, catalog.entries[rule].url);
    const context = {
      ...issue,
      path: file,
      content: prefix + sample.before,
      line: issue.range.start.line + 1,
    };
    for (const locale of ["ru", "en"] as const) {
      const help = diagnosticHelp(context, locale),
        example = diagnosticExample(context, locale);
      assert.ok(help?.matched && help.documentation);
      assert.equal(example?.explanation, sample[locale]);
      assert.equal(example?.before, sample.before);
      assert.equal(example?.after, sample.after);
      assert.equal(example?.file, sample.file);
    }
    const command =
      "import sys; sys.path.insert(0,sys.argv[1]); " +
      checks[rule] +
      "; print('verified')";
    async function run() {
      return execute(runtime, ["-I", "-c", command, root], root, { env: utf8 });
    }
    const afterFile = "afterFile" in sample ? sample.afterFile : sample.file;
    if (afterFile !== sample.file) {
      if (rule === "reportMissingModuleSource") {
        const missing = await run();
        assert.ok(
          missing.code !== 0 &&
            missing.stderr.includes(
              "ModuleNotFoundError: No module named 'onlystub'",
            ),
          missing.stderr,
        );
      }
      if (rule === "reportMissingTypeStubs")
        assert.equal((await run()).code, 0);
      await write(
        rule === "reportMissingModuleSource" ? site! : root,
        afterFile,
        sample.after + "\n",
      );
      await restart(); // Reopen the project after installing a package or adding a stub.
    }
    const corrected =
      prefix + (sample.file === afterFile ? sample.after : sample.before);
    const clean = await publish(corrected);
    assert.deepEqual(
      clean
        .filter(
          (d) =>
            target(d) ||
            (d.source?.toLowerCase() === "pyright" && d.severity === 1),
        )
        .map((d) => [d.code, d.message]),
      [],
    );
    await fs.writeFile(file, corrected + "\n");
    if (stub) {
      const client = path.join(root, "client.py");
      const consumer = await probe.publish(
        client,
        "python",
        await fs.readFile(client, "utf8"),
      );
      assert.deepEqual(
        consumer.filter(
          (d) => d.source?.toLowerCase() === "pyright" && d.severity === 1,
        ),
        [],
      );
      const parsed = await execute(
        runtime,
        [
          "-I",
          "-c",
          "import ast,pathlib,sys; ast.parse(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'))",
          file,
        ],
        root,
      );
      assert.equal(parsed.code, 0, parsed.stderr);
    }
    const result = await run();
    assert.ok(
      result.code === 0 && result.stdout.trim().endsWith("verified"),
      result.stderr || result.stdout,
    );
    return {
      before: sha(sample.before),
      after: sha(sample.after),
      file: sample.file,
      afterFile,
      url: issue.reference.url,
      mode,
      line: issue.range.start.line + 1,
      column: issue.range.start.character + 1,
      localized: true,
      runtime: sha(checks[rule]),
      correction: null,
    };
  } finally {
    probe.close();
  }
}
const only = process.argv.slice(2),
  verified: Record<string, unknown> = {},
  skipped: Record<string, string> = {};
for (const id of Object.keys(examples) as Rule[]) {
  if (only.length && !only.includes(id)) continue;
  try {
    verified[id] = await check(id);
    console.log(id, "verified");
  } catch (error) {
    skipped[id] = String(error);
    console.log(id, skipped[id]);
  }
}
assert.deepEqual(await fingerprint(), inputs);
if (!only.length)
  await fs.writeFile(
    path.join(audit, "pyright-projects.json"),
    JSON.stringify(
      { version, interpreter, inputs, verified, skipped },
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
