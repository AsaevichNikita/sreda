import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import examples from "./shell-portability-examples.json" with {type:"json"};
import rules from "../../src/shared/shell-portability-rules.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

export const cases=Object.entries(rules).map(([code,rule])=>{
  const example=examples[code],header="#!/bin/"+(example.shell??"sh")+"\n";
  return {code,...rule,before:header+example.before+"\n",after:header+example.after+"\n",fix:!!example.fix};
});
export const digest=text=>createHash("sha256").update(text).digest("hex");
const files=["src/shared/shell-portability.ts","src/shared/shell-portability-rules.json",
  "scripts/diagnostics/shell-portability-examples.json","tests/e2e/shell-portability.spec.ts"];
export async function sourceHashes(){
  return Object.fromEntries(await Promise.all(files.map(async file=>[file,digest(await fs.readFile(file))])));
}
export async function shellPortabilityEvidence(read){
  const records=await Promise.all(["ru","en"].map(locale=>read("shell-portability-"+locale)));
  const hashes=await sourceHashes(), proofs=new Set(),keyboard=new Set(),missing=[];
  const ready=records.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===records[0].version &&
    /^\d+\.\d+\.\d+/.test(r.tool) && r.tool===records[0].tool && r.bashControl &&
    Object.entries(hashes).every(([file,hash])=>r.hashes?.[file]===hash));
  for(const c of cases){
    if(!ready || !records.every(r=>{
      const v=r.verified?.[c.code];
      return v?.before===digest(c.before) && v.after===digest(c.after) && c.before!==c.after &&
        v.guide===c[r.locale] && v.line>=2 && v.finalVersion>v.initialVersion && v.initialVersion>=1 &&
        Array.isArray(v.afterCodes) && !v.afterCodes.includes(c.code) && v.keyboard===c.fix;
    })){missing.push(c.code);continue;}
    proofs.add("shell-portability/"+c.code);
    if(c.fix)keyboard.add("shell-portability/"+c.code);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8"));
  const {proofs,keyboard,missing}=await shellPortabilityEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"shell-portability/");
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
