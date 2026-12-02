import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import examples from "../../src/shared/tidy-container-examples.json" with {type:"json"};
import fixtures from "./tidy-container-cases.json" with {type:"json"};
import inputs from "./tidy-container-inputs.json" with {type:"json"};
import reviewed from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses, proofsBeforeRelease} from "./stage-progress.mjs";
import {tidyExampleEvidence} from "./tidy-example-evidence.mjs";

const prefix = "tidy-container/";
export async function tidyContainerEvidence(receipt, recorded = false) {
  const family = recorded ? inputs.filter(f=>/tidy-container|tidy-array-owner/.test(f)) : [];
  const digests = await Promise.all(family.map(async f=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")]));
  return tidyExampleEvidence(async name=>{
    const proof = await receipt(name);
    return digests.every(([file,hash])=>proof?.inputs?.[file] === hash) ? proof : undefined;
  },recorded,{examples,fixtures,inputs,prefix});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await tidyContainerEvidence(async name => {
    try { return JSON.parse(await fs.readFile(".sreda/diagnostic-audit/" + name + ".json", "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }, process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(reviewed, baseline.proofs, prefix);
  const registered = new Set(Object.values(reviewed).flat());
  const missing = [...result.missing, ...[...result.proofs].filter(proof => !registered.has(proof))];
  console.log(JSON.stringify({versions: [...result.versions], rules: result.proofs.size, programs: result.programs,
    edits: result.edits, keyboardRules: result.keyboard.size, additional: newVerifiedCauses(reviewed, earlier, result.proofs).size, missing}, null, 2));
  if (missing.length) process.exitCode = 1;
}
