import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import cases from "./cmake-find-cases.json" with {type:"json"};
import inputs from "./cmake-find-inputs.json" with {type:"json"};
import rules from "../../src/shared/cmake-find-rules.json" with {type:"json"};
import previous from "../../src/shared/cmake-import-rules.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const hash = text => createHash("sha256").update(text).digest("hex");
const guides = {...previous,...rules};
export async function cmakeFindEvidence(ru,en,recorded = false) {
  const proofs = new Set(), keyboard = new Set(), missing = [], failed = new Set();
  const revisions = [ru,en];
  const consistent = ru?.version && ru.version === en?.version && ru.locale === "ru" && en.locale === "en" &&
    (await Promise.all(inputs.map(async f => {
      const digest = ru.inputs?.[f];
      if (!/^[a-f0-9]{64}$/.test(digest ?? "") || digest !== en.inputs?.[f]) return false;
      return (recorded && !/cmake-find-(rules|cases)\.json$/.test(f)) || digest === hash(await fs.readFile(f));
    }))).every(Boolean);
  let examples = 0, edits = 0;
  for (const [id,fixture] of Object.entries(cases)) {
    const guide = guides[fixture.code];
    const prefix = Object.hasOwn(rules,fixture.code) ? "cmake-find/" : "cmake-import/";
    const key = prefix + fixture.code, hasEdit = Object.hasOwn(fixture,"replacement");
    if (!consistent || !guide?.ru || !guide.en || guide.ru === guide.en || !guide.url.startsWith("https://cmake.org/") ||
        fixture.before === fixture.after || !revisions.every(receipt => {
          const p = receipt.revisions?.[id];
          return p && p.code === fixture.code && p.location === fixture.editFile + ":" + fixture.line &&
            p.runtime === "target-42" && p.keyboard === hasEdit && p.before === hash(fixture.before) &&
            p.after === hash(fixture.after) && p.support === hash(fixture.support) && p.explanation === hash(guide[receipt.locale]);
        })) {
      failed.add(key);
      missing.push(id);
      continue;
    }
    proofs.add(key);
    examples++;
    if (hasEdit) { keyboard.add(key); edits++; }
  }
  for (const key of failed) { proofs.delete(key); keyboard.delete(key); }
  return {proofs,keyboard,examples,edits,missing};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ru,en] = await Promise.all(["ru","en"].map(async locale =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/cmake-find-" + locale + ".json","utf8"))));
  const result = await cmakeFindEvidence(ru,en,process.argv.includes("--recorded"));
  const aliases = Object.values(groups).flat();
  const earlier = proofsBeforeRelease(groups,baseline.proofs,"cmake-find/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  console.log(JSON.stringify({version:ru.version,examples:result.examples,edits:result.edits,
    rules:result.proofs.size,verifiedIn:["ru","en"],additional:added.size,missing:result.missing},null,2));
  if (result.missing.length || [...result.proofs].some(key=>!aliases.includes(key)) ||
      Object.keys(rules).some(code=>!result.proofs.has("cmake-find/" + code))) process.exitCode = 1;
}
