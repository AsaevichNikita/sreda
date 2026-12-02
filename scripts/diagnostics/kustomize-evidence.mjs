import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "./kustomize-cases.json" with {type:"json"};
import {source,proofFiles} from "./kustomize-fixtures.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

export async function kustomizeEvidence(receipt){
  const [ru,en]=await Promise.all(["ru","en"].map(l=>receipt("kustomize-"+l)));
  const valid=ru?.locale==="ru" && en?.locale==="en" && !!ru.version && ru.version===en.version &&
    /Kustomize Version: v\d+\.\d+/.test(ru.tool) && ru.tool===en.tool &&
    (await Promise.all(proofFiles.map(async f=>{
      const digest=createHash("sha256").update(await fs.readFile(f)).digest("hex");
      return ru.hashes?.[f]===digest && en.hashes?.[f]===digest;
    }))).every(Boolean);
  const missing=[],proofs=new Set(),keyboard=new Set(),checked=[];
  for(const c of cases){
    const repaired=!!(c.drop||c.fix);
    if(valid && [ru,en].every(r=>{
      const x=r.verified[c.id];
      return x?.code===c.code && x.before===source(c.from) && x.before!==x.after && x.keyboard===repaired &&
        (repaired?x.after===source(c.to):x.after.trimEnd()===source(c.to).trimEnd()) && x.exit===0 &&
        x.message.includes(c.error) && x.output.includes("name: "+(c.name??"demo")) && (!c.contains || x.output.includes(c.contains));
    }))checked.push(c);else missing.push(c.id);
  }
  for(const c of checked){
    if(cases.some(i=>i.code===c.code && missing.includes(i.id)))continue;
    proofs.add("kustomize/"+c.code);
    if(c.drop||c.fix)keyboard.add("kustomize/"+c.code);
  }
  return {proofs,keyboard,missing,examples:checked.length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {proofs,keyboard,missing,examples}=await kustomizeEvidence(async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8")));
  const prior=proofsBeforeRelease(groups,baseline.proofs,"kustomize/");
  console.log(JSON.stringify({examples,rules:proofs.size,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length || [...proofs].some(id=>!Object.values(groups).flat().includes(id)))process.exitCode=1;
}
