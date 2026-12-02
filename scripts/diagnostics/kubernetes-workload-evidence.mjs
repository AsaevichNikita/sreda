import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "./kubernetes-workload-cases.json" with {type:"json"};
import inputs from "./kubernetes-workload-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import guide from "../../src/shared/kubernetes-workload-help.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const sha = data => createHash("sha256").update(data).digest("hex");
async function localeEvidence(receipt,recorded) {
  const proofs = new Set(), missing = [];
  const hashes = receipt?.inputs ?? {};
  const valid = !!receipt?.version && (await Promise.all(inputs.map(async f=>
    /^[a-f\d]{64}$/.test(hashes[f] ?? "") && (recorded && !f.endsWith(".json") || hashes[f] === sha(await fs.readFile(f)))))).every(Boolean);
  for (const item of cases) {
    const run = receipt?.verified?.[item.id];
    if (!valid || !run || run.before !== sha(item.before) || run.after !== sha(item.after) || run.before === run.after ||
        run.rule !== item.code || run.choice !== item.choice || run.line < 1 || run.column < 1 ||
        !item.before.split(/\r?\n/)[run.line-1]?.slice(run.column-1).trim() || run.remaining !== 0)
      missing.push(item.id);
  }
  for (const [code,help] of Object.entries(guide)) {
    const examples = cases.filter(c=>c.code === code);
    if (examples.length && examples.every(c=>!missing.includes(c.id)) && [help.ru,help.en].every(pair=>pair.length===2 && pair.every(Boolean)))
      proofs.add("kube-workload/"+code);
  }
  return {proofs,missing,examples:cases.length-missing.length};
}
export async function workloadEvidence(receipt,recorded=false) {
  const locales = ["ru","en"];
  const reports = await Promise.all(locales.map(lang=>receipt("kubernetes-workload-"+lang)));
  const runs = await Promise.all(reports.map((r,i)=>localeEvidence(r?.locale===locales[i]?r:undefined,recorded)));
  const missing = [...new Set(runs.flatMap(r=>r.missing))];
  const proofs = new Set([...runs[0].proofs].filter(key=>runs[1].proofs.has(key)));
  return {version:reports[0]?.version,proofs,missing,examples:cases.length-missing.length};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const receipt = async name => JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {version,proofs,missing,examples} = await workloadEvidence(receipt,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,"kube-workload/");
  const additional = newVerifiedCauses(groups,earlier,proofs).size;
  console.log(JSON.stringify({version,locales:["ru","en"],examples,keyboard:examples,rules:proofs.size,additional,missing},null,2));
  if (missing.length || proofs.size !== Object.keys(guide).length || [...proofs].some(key=>!Object.values(groups).flat().includes(key))) process.exitCode=1;
}
