import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectTestCaches } from "./desktop-test-caches";

test("desktop teardown only removes new Chromium caches in temporary profiles", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-cache-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  async function fixture(name: string) {
    const profile = path.join(root, name, "settings");
    const cache = path.join(profile, "GPUCache");
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(
      path.join(cache, "index"),
      Buffer.from("c3ca03c1", "hex"),
    );
    await fs.writeFile(path.join(cache, "data_0"), "");
    for (const file of ["DevToolsActivePort", "Local State", "settings.json"])
      await fs.writeFile(path.join(profile, file), "{}");
    return cache;
  }
  const old = await fixture("spring-ui-X4ay57");
  const teardown = await collectTestCaches(root);
  assert.ok(teardown);
  const fresh = await fixture("assistant-1797269805816");
  const extra = await fixture("other-ui-ABC123");
  await fs.writeFile(path.join(extra, "local.yaml"), "");
  const wrong = await fixture("other-ui-DEF123");
  await fs.writeFile(path.join(wrong, "index"), "private");
  const unrelated = await fixture("project");
  await t.test("skips linked profiles and cache folders", async (sub) => {
    const linked = await fixture("alias-ui-GHI123");
    const type = process.platform === "win32" ? "junction" : "dir";
    try {
      await fs.symlink(
        path.dirname(old),
        path.join(root, "alias-ui-GHI123", "profile"),
        type,
      );
      await fs.symlink(
        old,
        path.join(path.dirname(linked), "ShaderCache"),
        type,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      sub.skip("This environment restricts creating directory links");
      return;
    }
    await teardown();
    await fs.access(path.join(old, "data_0"));
  });
  await teardown();
  await assert.rejects(fs.stat(fresh), { code: "ENOENT" });
  await fs.access(path.join(path.dirname(fresh), "settings.json"));
  for (const untouched of [old, extra, wrong, unrelated])
    await fs.access(path.join(untouched, "data_0"));
});
