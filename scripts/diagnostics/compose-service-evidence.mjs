import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "./compose-service-cases.json" with {type:"json"};
import files from "./compose-service-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const sha = value => createHash("sha256").update(value).digest("hex");
const document = body => "services:\n  worker:\n    image: busybox:latest\n"+body+"\n";
export async function composeServiceEvidence(receipt,recorded=false) {
  const proofs = new Set(), missing = [];
  const hashes = receipt?.inputs ?? {};
  const valid = receipt?.version && /^v?\d+\.\d+\.\d+/.test(receipt.compose) &&
    (await Promise.all(files.map(async file => /^[0-9a-f]{64}$/.test(hashes[file] ?? "") &&
      (recorded && !file.endsWith(".json") || hashes[file] === sha(await fs.readFile(file)))))).every(Boolean);
  for (const item of cases) {
    const checked = receipt?.verified?.[item.id];
    if (!valid || !checked || checked.before !== sha(document(item.before)) || checked.after !== sha(document(item.after)) ||
        checked.before === checked.after || !checked.error.includes(item.error) || checked.choice !== item.choice || checked.accepted !== true) {
      missing.push(item.id);
    }
  }
  for (const item of cases) {
    if (!cases.some(c=>c.code===item.code && missing.includes(c.id))) proofs.add("compose-service/"+item.code);
  }
  return {proofs,missing,examples:cases.length-missing.length};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const receipt = JSON.parse(await fs.readFile(".sreda/diagnostic-audit/compose-service-ui.json","utf8"));
  const {proofs,missing,examples} = await composeServiceEvidence(receipt,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,"compose-service/");
  const additional = newVerifiedCauses(groups,earlier,proofs).size;
  console.log(JSON.stringify({version:receipt.version,compose:receipt.compose,examples,keyboard:examples,rules:proofs.size,additional,missing},null,2));
  if (missing.length || [...proofs].some(key=>!Object.values(groups).flat().includes(key))) process.exitCode = 1;
}
