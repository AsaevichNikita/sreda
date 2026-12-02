import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {codes,shellCommandCases,proofFiles,wikiVersion} from "./shell-command-fixtures.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

const digest=data=>createHash("sha256").update(data).digest("hex");
export async function shellCommandEvidence(read){
  const records=await Promise.all(["ru","en"].map(locale=>read("shell-commands-"+locale)));
  const proofs=new Set(),keyboard=new Set();
  const versionsMatch=records.every((r,i)=>r?.locale===["ru","en"][i] && r.wiki===wikiVersion &&
    r.version && r.version===records[0].version && /^\d+\.\d+\.\d+/.test(r.tool) && r.tool===records[0].tool);
  if(!versionsMatch)return {proofs,keyboard,missing:codes};
  for(const file of proofFiles){
    const hash=digest(await fs.readFile(file));
    if(!records.every(r=>r.hashes?.[file]===hash))return {proofs,keyboard,missing:codes};
  }
  const missing=[];
  for(const c of await shellCommandCases()){
    const ok=records.every(r=>{
      const v=r.verified?.[c.code];
      return v?.before===digest(c.before) && v.after===digest(c.after) && c.before!==c.after &&
        v.line>=1 && v.initialVersion>=1 && v.finalVersion>v.initialVersion &&
        v.explanation===c[r.locale] && Array.isArray(v.nativeAfter) && !v.nativeAfter.includes(c.code) && v.keyboard===!!c.fix;
    });
    if(!ok){missing.push(c.code);continue;}
    proofs.add("shell-command/"+c.code);
    if(c.fix)keyboard.add("shell-command/"+c.code);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8"));
  const {proofs,keyboard,missing}=await shellCommandEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"shell-command/");
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
