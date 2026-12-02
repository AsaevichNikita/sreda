import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {cases,controls} from "./gitlab-pipeline-cases.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

const files=["src/main/gitlab-pipeline.ts","src/shared/gitlab-pipeline-help.ts",
  "scripts/diagnostics/gitlab-pipeline-cases.mjs","tests/e2e/gitlab-pipeline.spec.ts"];
export async function gitLabPipelineEvidence(read){
  const records=await Promise.all(["ru","en"].map(locale=>read("gitlab-pipeline-"+locale)));
  const hashes=Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=records.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===records[0].version &&
    r.controls===controls.length && files.every(f=>r.hashes?.[f]===hashes[f]));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  let edits=0;
  for(const c of cases){
    const valid=ready && records.every(r=>{
      const v=r.verified?.[c.id];
      return v?.code===c.code && v.saved===(c.afterFile??c.after) && v.keyboard===!!c.fix &&
        v.source===(c.source??".gitlab-ci.yml") && v.related===(c.related??null);
    });
    if(!valid){missing.push(c.id);continue;}
    proofs.add("gitlab-pipeline/"+c.code);
    if(c.fix){keyboard.add("gitlab-pipeline/"+c.code);edits++;}
  }
  return {proofs,keyboard,missing,edits};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8"));
  const {proofs,keyboard,missing,edits}=await gitLabPipelineEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"gitlab-pipeline/");
  console.log(JSON.stringify({examples:cases.length-missing.length,edits,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
