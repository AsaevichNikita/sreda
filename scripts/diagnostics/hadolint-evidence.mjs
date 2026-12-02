import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import examples from "./hadolint-examples.json" with {type:"json"};
import descriptions from "../../src/shared/hadolint-rules.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

export const cases=Object.entries(examples).map(([code,example])=>({code,...example,fix:!!example.fix,guide:descriptions[code]}));
export const digest=text=>createHash("sha256").update(text).digest("hex");
const files=["src/main/hadolint.ts","src/shared/hadolint-help.ts","src/shared/hadolint-rules.json",
  "scripts/diagnostics/hadolint-examples.json","tests/e2e/hadolint.spec.ts"];
export async function sourceHashes(){
  return Object.fromEntries(await Promise.all(files.map(async file=>[file,digest(await fs.readFile(file))])));
}
export async function hadolintEvidence(read){
  const records=await Promise.all(["ru","en"].map(locale=>read("hadolint-"+locale)));
  const hashes=await sourceHashes(),proofs=new Set(),keyboard=new Set(),missing=[];
  const valid=records.every((r,i)=>r?.locale===["ru","en"][i] && !!r.version && r.version===records[0].version &&
    /^Haskell Dockerfile Linter \d+\.\d+\.\d+/.test(r.tool) && r.tool===records[0].tool && r.complexCommandControl &&
    Object.entries(hashes).every(([file,hash])=>r.hashes?.[file]===hash));
  for(const c of cases){
    if(!valid || !records.every(r=>{
      const v=r.verified?.[c.code];
      return v?.before===digest(c.before) && v.after===digest(c.after) && c.before!==c.after && v.line>=1 &&
        Array.isArray(v.nativeAfter) && !v.nativeAfter.includes(c.code) && v.keyboard===c.fix;
    })){missing.push(c.code);continue;}
    proofs.add("hadolint/"+c.code);
    if(c.fix)keyboard.add("hadolint/"+c.code);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await hadolintEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"hadolint/");
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
