import assert from "node:assert/strict";
import test from "node:test";
import { obsoletePatchReleases } from "../scripts/release-retention.mjs";

function release(id, tag, overrides = {}) {
  const prefix = "Sreda-" + tag.slice(1);
  return {
    id,
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [
      prefix + "-win-x64.exe",
      prefix + "-linux-x64.AppImage",
      prefix + "-mac-arm64.dmg",
      prefix + "-mac-x64.dmg",
      "SHA256SUMS.txt",
      "RELEASE-NOTES.md",
    ].map(name => ({ name, state: "uploaded", size: 1 })),
    ...overrides,
  };
}

test("keeps major and minor releases, other series, drafts, and prereleases", () => {
  const pages = [[
    release(1, "v0.5.10"), release(2, "v0.5.9"),
    release(3, "v0.5.8", { draft: true }),
    release(4, "v0.5.7", { prerelease: true }),
  ], [
    release(5, "v0.5.6"),
    release(6, "v0.5.0"), release(7, "v1.0.0"), release(8, "v0.4.20"),
    release(9, "v0.6.1"), release(10, "v0.5.5-rc.2"),
  ]];
  assert.deepEqual(obsoletePatchReleases(pages, "v0.5.10"), [
    { id: 2, tag: "v0.5.9" }, { id: 5, tag: "v0.5.6" },
  ]);
  assert.deepEqual(obsoletePatchReleases(pages, "v0.5.0"), []);
});

test("fails before deleting any old patches if the publication is incomplete", () => {
  const previous = release(1, "v0.5.27");
  const next = release(2, "v0.5.28");
  next.assets[0].state = "new";
  assert.throws(() => obsoletePatchReleases([[previous, next]], next.tag_name), /all published installers/);
  assert.throws(() => obsoletePatchReleases([[previous]], next.tag_name), /all published installers/);
});

test("keeps the highest complete patch when runs finish out of order", () => {
  const older = release(1, "v0.5.28");
  const newer = release(2, "v0.5.29");
  const incomplete = release(3, "v0.5.30", { assets: [] });
  assert.deepEqual(obsoletePatchReleases([[older, incomplete, newer]], older.tag_name), [
    { id: 1, tag: "v0.5.28" },
  ]);
  assert.deepEqual(obsoletePatchReleases([[incomplete, newer]], older.tag_name), []);
});
