import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const graphics = [
  "GPUCache",
  "GrShaderCache",
  "ShaderCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
];
const testRoot = fileURLToPath(new URL("../.sreda", import.meta.url));

async function directory(folder: string) {
  const stat = await fs.lstat(folder).catch(() => undefined);
  return stat?.isDirectory() && !stat.isSymbolicLink();
}

async function clearCache(folder: string) {
  if (!(await directory(folder))) return;
  const files = await fs.readdir(folder, { withFileTypes: true });
  if (
    !files.some((f) => f.name === "index") ||
    files.some(
      (f) => !f.isFile() || !/^(index|data_\d+|f_[a-f0-9]{6})$/.test(f.name),
    )
  )
    return;
  const index = await fs.open(path.join(folder, "index"), "r");
  try {
    const header = Buffer.alloc(4);
    await index.read(header, 0, 4, 0);
    if (header.readUInt32LE() !== 0xc103cac3) return; // Chromium blockfile index
  } finally {
    await index.close();
  }
  // Only unlink the inspected cache entries. Never recurse through test projects.
  for (const file of files) await fs.unlink(path.join(folder, file.name));
  await fs.rmdir(folder);
}

export async function collectTestCaches(root: string) {
  await fs.mkdir(root, { recursive: true });
  if (!(await directory(root))) return;
  const existing = new Set(await fs.readdir(root));
  return async () => {
    if (!(await directory(root))) return;
    for (const name of await fs.readdir(root)) {
      if (
        existing.has(name) ||
        !/^[a-z0-9-]+-(?:[a-zA-Z0-9]{6}|\d{13})$/.test(name)
      )
        continue;
      const base = path.join(root, name);
      if (!(await directory(base))) continue;
      for (const sub of ["profile", "settings", ".settings"]) {
        const profile = path.join(base, sub);
        if (!(await directory(profile))) continue;
        const entries = await fs.readdir(profile, { withFileTypes: true });
        if (
          !["DevToolsActivePort", "Local State"].every((key) =>
            entries.some((e) => e.isFile() && e.name === key),
          )
        )
          continue;
        for (const cache of graphics) {
          try {
            await clearCache(path.join(profile, cache));
          } catch {
            // A locked cache must not invalidate an otherwise successful run.
            console.warn("Skipped busy test cache", name, sub, cache);
          }
        }
      }
    }
  };
}

export default async function setup() {
  return collectTestCaches(testRoot);
}
