import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {cases,proofFiles,expectedLayer} from "./monitor-fixtures.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

// Existing schema constraints, generic syntax and spelling errors receive explanations
// and UI tests but do not increase the number of new causes.
const eligible=new Set(Object.values(groups).flat().filter(p=>p.startsWith("prometheus-monitor/")));
export async function monitorEvidence(read){
  const records=await Promise.all(["ru","en"].map(locale=>read("prometheus-monitors-"+locale)));
  const valid=records.every((r,i)=>r?.locale===["ru","en"][i] && !!r.version && r.version===records[0].version &&
    /^promtool, version \d+\.\d+\.\d+/.test(r.tool) && r.tool===records[0].tool) &&
    (await Promise.all(proofFiles.map(async f=>{
      const hash=createHash("sha256").update(await fs.readFile(f)).digest("hex");
      return records.every(r=>r.hashes?.[f]===hash);
    }))).every(Boolean);
  const verified=[],missing=[],proofs=new Set(),keyboard=new Set();
  for(const c of cases){
    if(valid && records.every(r=>{
      const v=r.verified?.[c.id];
      return v?.code===c.code && v.before===c.before && v.after===c.after && c.before!==c.after &&
        v.layer===expectedLayer(c.code) && !!v.beforeDetail && v.afterLayer==="clean" && v.output==="crd + rendered references + promtool" &&
        typeof v.message==="string" && v.message.length>0 && typeof v.title==="string" && v.title.length>0 && v.keyboard===!!c.fix;
    }))verified.push(c);else missing.push(c.id);
  }
  for(const c of verified){
    const id="prometheus-monitor/"+c.code;
    if(!eligible.has(id) || cases.some(other=>other.code===c.code && missing.includes(other.id)))continue;
    proofs.add(id);if(c.fix)keyboard.add(id);
  }
  return {proofs,keyboard,missing,examples:verified.length,edits:verified.filter(c=>c.fix).length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8"));
  const {proofs,keyboard,missing,examples,edits}=await monitorEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"prometheus-monitor/");
  console.log(JSON.stringify({examples,edits,additional:newVerifiedCauses(groups,prior,proofs).size,keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length || [...eligible].some(id=>!proofs.has(id)))process.exitCode=1;
}
