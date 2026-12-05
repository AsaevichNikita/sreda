import { readFileSync } from "node:fs";

const versionPattern = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function completeRelease({ tag_name: tag, assets }) {
  const prefix = "Sreda-" + tag.slice(1);
  const uploaded = new Set((assets ?? [])
    .filter(asset => asset.state === "uploaded" && asset.size > 0)
    .map(asset => asset.name));
  return [
    prefix + "-win-x64.exe",
    prefix + "-linux-x64.AppImage",
    prefix + "-mac-arm64.dmg",
    prefix + "-mac-x64.dmg",
    "SHA256SUMS.txt",
    "RELEASE-NOTES.md",
  ].every(name => uploaded.has(name));
}

export function obsoletePatchReleases(pages, tag) {
  const version = versionPattern.exec(tag);
  if (!version) throw new Error("Expected a stable version tag");
  if (version[3] === "0") return [];

  const series = pages.flat().flatMap(release => {
    const match = versionPattern.exec(release.tag_name);
    if (!match || match[1] !== version[1] || match[2] !== version[2] ||
        release.draft !== false || release.prerelease !== false) return [];
    return [{ release, patch: BigInt(match[3]) }];
  });
  const kept = series.reduce((latest, candidate) =>
    candidate.patch > latest && completeRelease(candidate.release) ? candidate.patch : latest, 0n);
  if (kept < BigInt(version[3]))
    throw new Error("The new release does not have all published installers and checksums");

  return series
    .filter(({ patch }) => patch > 0n && patch < kept)
    .map(({ release }) => ({ id: release.id, tag: release.tag_name }));
}

if (import.meta.main) {
  const pages = JSON.parse(readFileSync(0, "utf8"));
  for (const { id, tag } of obsoletePatchReleases(pages, process.argv[2])) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid GitHub release ID");
    process.stdout.write(`${id}\t${tag}\n`);
  }
}
