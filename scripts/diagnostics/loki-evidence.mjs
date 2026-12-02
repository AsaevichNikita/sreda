import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import inventory from "../../src/shared/loki-options.json" with {type:"json"};
import inputs from "./loki-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses, proofsBeforeRelease} from "./stage-progress.mjs";

const provider = "loki-config/";
const parts = 6;
const distribution = "db13726d70e1ab7344f420179ebd19a933cf52f9ce58117c3d62d7d0c35d3464";

export async function lokiEvidence(read) {
  const hashes = Object.fromEntries(await Promise.all(inputs.map(async file =>
    [file, createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const [native, ru, en] = await Promise.all([
    read("loki-native"),
    Promise.all(Array.from({length:parts}, (_, i) => read("loki-ru-" + i))),
    Promise.all(Array.from({length:parts}, (_, i) => read("loki-en-" + i))),
  ]);
  const current = r => inputs.every(file => r?.hashes?.[file] === hashes[file]);
  const allNative = native?.version === "3.7.8" && native.distribution === distribution && current(native);
  function languages(records, locale) {
    return records.map((record, i) => {
      const expected = inventory.filter((_, index) => index % parts === i).map(field => field.path);
      return record?.part === i && record.locale === locale && record.version && record.version === ru[0]?.version && current(record) &&
        [record.checked, record.keyboard].every(values => Array.isArray(values) &&
          values.length === expected.length && expected.every((value, index) => values[index] === value));
    });
  }
  const localRu = languages(ru, "ru"), localEn = languages(en, "en");
  const countable = new Set(Object.values(groups).flat().filter(id => id.startsWith(provider)));
  const proofs = new Set(), keyboard = new Set(), missing = [];
  for (const [index, field] of inventory.entries()) {
    const code = provider + field.path, nativeResult = native?.checked?.[field.path];
    if (!allNative || !localRu[index % parts] || !localEn[index % parts] || !countable.has(code) ||
        nativeResult?.bad !== field.bad || nativeResult.good !== field.good || !nativeResult.message) {
      missing.push(field.path);
      continue;
    }
    proofs.add(code);
    keyboard.add(code);
  }
  return {proofs, keyboard, missing};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = name => fs.readFile(".sreda/diagnostic-audit/" + name + ".json", "utf8")
    .then(JSON.parse, error => {if (error.code !== "ENOENT") throw error;});
  const {proofs, keyboard, missing} = await lokiEvidence(read);
  const previous = proofsBeforeRelease(groups, baseline.proofs, provider);
  console.log(JSON.stringify({examples:proofs.size, edits:keyboard.size,
    additional:newVerifiedCauses(groups, previous, proofs).size,
    keyboard:newVerifiedCauses(groups, previous, keyboard).size, missing:missing.length, firstMissing:missing.slice(0, 10)}));
  if (missing.length) process.exitCode = 1;
}
