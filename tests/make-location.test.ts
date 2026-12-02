import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { collectMakeDiagnostics } from "../src/main/make-diagnostics";

test("an ambiguous prerequisite stays in Problems without jumping to a different included file", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-make-"));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  await fs.writeFile(path.join(root, "Makefile"), "include tasks.mk\nall: missing\nall: missing\n");
  await fs.writeFile(path.join(root, "tasks.mk"), "all: missing\n");
  const output = "make: *** No rule to make target 'missing', needed by 'all'.  Stop.";
  const { issues } = await collectMakeDiagnostics(output, "", root, Date.now() + 1000);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].path, "");
  assert.equal(issues[0].makeEdit, undefined);
});
