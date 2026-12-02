import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { pipManifest } from "../src/main/pip-manifest";
import { pipDiagnostics, pipBuildProblem } from "../src/main/pip-diagnostics";
import { pipFix } from "../src/shared/pip-help";
import { ProjectService } from "../src/main/project";
import { ToolRegistry } from "../src/main/tools";
import { inspectWorkspace } from "../src/main/workspace";
import { execute } from "../src/main/process";
import type { Diagnostic } from "../src/shared/types";

test("pip diagnostics respect file ownership, repeated includes and ambiguous package references", async () => {
  const base = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "sreda-pip-location-"));
  const root = path.join(base, "проект"),
    external = path.join(base, "external");
  await fs.mkdir(root);
  await fs.mkdir(external);
  await fs.writeFile(
    path.join(external, "pyproject.toml"),
    '[build-system]\nrequires = "example"\n',
  );
  const entry = path.join(root, "requirements.txt"),
    child = path.join(root, "другие.in"),
    other = path.join(root, "also.in");
  await fs.writeFile(
    entry,
    "-r другие.in\n-r другие.in\n-c also.in\n-r ../external/unrelated.txt\n",
  );
  const row = "  pkg=<1.0  # 🌱";
  await fs.writeFile(child, row + "\n");
  await fs.writeFile(other, "pkg==99\n");
  const manifest = await pipManifest(root, entry);
  assert.equal(manifest.rows.filter((r) => r.file === child).length, 1);
  assert(manifest.rows.every((r) => !r.file.startsWith(external)));
  const started = Date.now() + 10,
    stderr =
      "ERROR: Invalid requirement: 'pkg=<1.0': Expected semicolon (after name with no version specifier) or end\n    pkg=<1.0\n       ^ (from line 1 of " +
      child +
      ")";
  const [issue] = pipDiagnostics(
    { code: 1, stdout: "", stderr },
    manifest,
    started,
  );
  assert.equal(issue.path, child);
  assert.equal(issue.column, 6);
  const uri = pathToFileURL(child).href,
    stamp = (await fs.stat(child)).mtimeMs;
  assert.equal(
    pipFix(issue, row, stamp, uri)?.sredaPreview,
    "  pkg<=1.0  # 🌱",
  );
  assert.equal(pipFix(issue, row + " ", stamp, uri), undefined);
  const [ambiguous] = pipDiagnostics(
    {
      code: 1,
      stdout: "",
      stderr: "ERROR: No matching distribution found for pkg",
    },
    manifest,
    started,
  );
  assert.equal(ambiguous.path, entry);
  assert.equal(ambiguous.buildSourceStamp, undefined);
  const backend = await pipBuildProblem(
    {
      code: 1,
      stdout: "",
      stderr:
        "error: invalid-pyproject-build-system-requires\n× Can not process " +
        pathToFileURL(external).href +
        "\nIt is not a list of strings.",
    },
    root,
    manifest,
    started,
  );
  assert.equal(backend?.path, entry);
  assert.equal(backend.buildSourceStamp, undefined);
});

test("Python Tests restores changed nested constraints even with an old stamp, and Add Dependency publishes real install failures", async () => {
  const base = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "sreda-pip-project-")),
    root = path.join(base, "project"),
    feed = path.join(base, "packages");
  await fs.mkdir(root);
  const tools = new ToolRegistry(() => ({
    locale: "ru",
    theme: "system",
    tools: {},
    recent: [],
    fontSize: 14,
  }));
  const result = await execute(
    await tools.require("python"),
    [path.resolve("scripts/diagnostics/pip-wheels.py"), feed],
    base,
  );
  assert.equal(result.code, 0, result.stderr);
  const entry = path.join(root, "requirements.txt"),
    limit = path.join(root, "limits.in");
  const text =
    "--no-index\n--find-links " +
    pathToFileURL(feed).href +
    "\nsreda-demo\n-c limits.in\n";
  await fs.writeFile(entry, text);
  await fs.writeFile(limit, "sreda-demo==1.0\n");
  await fs.writeFile(path.join(root, "main.py"), "import sreda_demo\n");
  await fs.writeFile(
    path.join(root, "test_installed.py"),
    "import unittest, sreda_demo\nclass TestLibrary(unittest.TestCase):\n    def test_runtime(self): self.assertEqual(sreda_demo.installed_version(), '1.0')\n",
  );
  let issues: Diagnostic[] = [];
  const open = async () =>
    new ProjectService(await inspectWorkspace(root), tools, (e) => {
      if (e.type === "diagnostics") issues = e.items;
    });
  const old = await open();
  try {
    assert.equal((await old.build()).code, 0);
  } finally {
    await old.stop();
  }
  await fs.writeFile(
    path.join(root, ".sreda", "requirements.hash"),
    createHash("sha256").update(text).digest("hex"),
  );
  await fs.writeFile(limit, "sreda-demo=>1.0\n");
  const svc = await open();
  const previous = process.env.PIP_NO_INDEX;
  try {
    await assert.rejects(svc.test());
    assert.equal(
      issues.find((i) => i.code === "version-operator")?.path,
      limit,
    );
    await fs.writeFile(limit, "sreda-demo==1.0\n");
    assert.equal((await svc.test()).code, 0);
    assert.equal(issues.length, 0);
    process.env.PIP_NO_INDEX = "1";
    await assert.rejects(svc.addDependency("sreda-nonexistent-fixture", "1.0"));
    assert(
      issues.some(
        (i) =>
          i.source === "pip" &&
          i.code === "distribution-missing" &&
          i.path === entry,
      ),
    );
    assert.equal(await fs.readFile(entry, "utf8"), text);
  } finally {
    if (previous === undefined) delete process.env.PIP_NO_INDEX;
    else process.env.PIP_NO_INDEX = previous;
    await svc.stop();
  }
});
