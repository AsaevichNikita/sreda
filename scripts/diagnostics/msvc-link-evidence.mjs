import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import cases from "./msvc-link-cases.json" with { type: "json" };
import inputs from "./msvc-link-inputs.json" with { type: "json" };
import groups from "./stage-causes.json" with { type: "json" };
import baseline from "./baseline-0.4.18.json" with { type: "json" };
import { msvcLinkerRules } from "../../src/shared/msvc-linker-rules.ts";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const family = "msvc-link/";
// The earlier native-linker/missing-definition fixture already exercised both missing definitions.
// It was outside the stage's growth ledger. Preserve that exclusion for the Microsoft linker.
const known = new Set(["unlinked-function","export-unknown-symbol"]);
const fingerprint = /^[0-9a-f]{64}$/;

export async function msvcLinkerEvidence(native, ru, en, recorded = false) {
  const proofs = new Set(), keyboard = new Set(), checked = new Set(), codes = new Set();
  const result = { proofs, keyboard, checked, codes };
  if (!native?.version || !ru?.version || ru.version !== en?.version || ru.locale !== "ru" || en.locale !== "en" ||
      ru.toolVersion !== native.version || en.toolVersion !== native.version) return result;
  const hashes = await Promise.all(inputs.map(async file => {
    const value = native.inputs?.[file];
    if (!fingerprint.test(value) || value !== ru.inputs?.[file] || value !== en.inputs?.[file]) return false;
    if (recorded && file.startsWith("src/") && !file.includes("msvc-") && !file.includes("windows-build-output")) return true;
    return value === createHash("sha256").update(await fs.readFile(file)).digest("hex");
  }));
  if (!hashes.every(Boolean)) return result;
  for (const [id, fixture] of Object.entries(cases)) {
    const proof = native.verified?.[id], rule = msvcLinkerRules[fixture.code], key = family + id;
    if (!rule || !proof || proof.documentation !== rule.url || proof.severity !== (fixture.warning ? "warning" : "error") ||
        !fingerprint.test(proof.before) || !fingerprint.test(proof.after) || proof.before === proof.after ||
        proof.code !== fixture.code || proof.runtime !== "msvc-42-"+id) continue;
    if (![proof,ru.revisions?.[id],en.revisions?.[id]].every(item =>
      item && ["code","before","after","runtime"].every(field => item[field] === proof[field]) &&
      ["action","summary","line"].every(field => item[field] === fixture[field]))) continue;
    checked.add(id);
    codes.add(proof.code);
    if (!known.has(id)) proofs.add(key);
    if (fixture.action) keyboard.add(key);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ru,en] = await Promise.all(["msvc-link","msvc-link-ru","msvc-link-en"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"))));
  const evidence = await msvcLinkerEvidence(native,ru,en,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,family);
  const added = newVerifiedCauses(groups,earlier,evidence.proofs);
  const registered = new Set(Object.values(groups).flat());
  const missing = Object.keys(cases).filter(id=>!evidence.checked.has(id) || !known.has(id) && !registered.has(family+id));
  console.log(JSON.stringify({version:ru.version,tool:native.version,examples:evidence.checked.size,
    primaryCodes:evidence.codes.size,keyboard:evidence.keyboard.size,additional:added.size,missing},null,2));
  if (missing.length) process.exitCode = 1;
}
