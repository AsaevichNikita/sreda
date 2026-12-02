import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "./alloy-cases.json" with {type:"json"};
import inputs from "./alloy-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses, proofsBeforeRelease} from "./stage-progress.mjs";

const provider = "alloy-config/";
const chunks = 10, batchSize = 54;
const binary = "49df57cc97dfc31e17ea4f38d7ff5f3bdbc9699eb47d609fb5574d59769ad557";
const digest = value => createHash("sha256").update(value).digest("hex");

export async function alloyEvidence(read) {
  const [native, ru, en, hashes] = await Promise.all([
    read("alloy-native"),
    Promise.all(Array.from({length:chunks}, (_, i) => read("alloy-ru-" + i))),
    Promise.all(Array.from({length:chunks}, (_, i) => read("alloy-en-" + i))),
    Promise.all(inputs.map(async path => [path, digest(await fs.readFile(path))])),
  ]);
  const current = record => hashes.every(([path, hash]) => record?.hashes?.[path] === hash);
  const nativeCurrent = native?.version === "1.22.0" && native.distribution === binary && current(native);
  const ids = new Set(Object.values(groups).flat().filter(id => id.startsWith(provider)));
  const proofs = new Set(), keyboard = new Set(), missing = [];
  const equal = (actual, expected) => Array.isArray(actual) &&
    actual.length === expected.length && expected.every((id, i) => id === actual[i]);
  for (let part = 0; part < chunks; part++) {
    const chunk = cases.filter((_, i) => i % chunks === part);
    const checked = chunk.map(test => test.code);
    const edits = [];
    for (let cursor = 0; cursor < chunk.length; cursor += batchSize) {
      const first = chunk.slice(cursor, cursor + batchSize).find(test => test.replacement);
      if (first) edits.push(first.code);
    }
    const edited = new Set(edits);
    const ui = [ru[part], en[part]].every((record, i) => record?.part === part && record.locale === ["ru","en"][i] &&
      record.version && record.version === ru[0]?.version && current(record) &&
      equal(record.checked, checked) && equal(record.keyboard, edits));
    for (const test of chunk) {
      const id = provider + test.code, evidence = native?.checked?.[test.code];
      if (!ui || !nativeCurrent || !ids.has(id) || !evidence?.message ||
          evidence.before !== digest(test.before) || evidence.after !== digest(test.after)) {
        missing.push(test.code);
        continue;
      }
      proofs.add(id);
      if (edited.has(test.code)) keyboard.add(id);
    }
  }
  return {proofs, keyboard, missing};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = name => fs.readFile(".sreda/diagnostic-audit/" + name + ".json", "utf8")
    .then(JSON.parse, error => {if (error.code !== "ENOENT") throw error;});
  const {proofs, keyboard, missing} = await alloyEvidence(read);
  const previous = proofsBeforeRelease(groups, baseline.proofs, provider);
  console.log(JSON.stringify({examples:proofs.size, edits:keyboard.size,
    additional:newVerifiedCauses(groups, previous, proofs).size,
    keyboard:newVerifiedCauses(groups, previous, keyboard).size, missing:missing.length,
    firstMissing:missing.slice(0, 12)}));
  if (missing.length) process.exitCode = 1;
}
