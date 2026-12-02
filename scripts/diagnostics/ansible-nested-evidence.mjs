import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";
import catalog from "../../src/shared/ansible-nested-modules.json" with {type:"json"};
import inputs from "./ansible-nested-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const provider="ansible-nested/";
const reviewedProofs=new Set(Object.values(groups).flat().filter(id=>id.startsWith(provider)));
const cases=Object.entries(catalog).flatMap(([module,spec])=>spec.rules.map(rule=>({
  ...rule,id:[module,rule.kind,...(rule.scope??[]),...rule.keys,...(rule.conditionId?[rule.conditionId]:[])].join("/")
})));
const sources={
  "community.docker":"098e671822180a4170af061eca281df431e0747c7d66450bc75e9adb727abe19",
  "kubernetes.core":"46915a47dc933469dcd44cbb4e722203876ff7777d2a9b3e81c93060c662ce49",
};
const wheel="665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6";

export async function ansibleNestedEvidence(read){
  const [native,...locales]=await Promise.all(["python","ru","en"].map(variant=>read("ansible-nested-"+variant)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
    [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=native?.mode==="ArgumentSpecValidator" && native.version==="2.20.0" && native.wheel===wheel &&
    isDeepStrictEqual(native.sources,sources) &&
    locales.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===locales[0].version) &&
    [native,...locales].every(r=>inputs.every(file=>r.hashes?.[file]===hashes[file]));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  const checked=locales.map(record=>new Set(record?.checked)),edited=locales.map(record=>new Set(record?.keyboard));
  for(const c of cases){
    const id=provider+c.id;
    const result=native?.verified?.[c.id], hasFix=["choice","bool","list-choice"].includes(c.kind);
    if(!ready || !reviewedProofs.has(id) || !result?.errors?.length || !isDeepStrictEqual(result.before,c.before) ||
      !isDeepStrictEqual(result.after,c.after) || isDeepStrictEqual(c.before,c.after) ||
      !checked.every(set=>set.has(c.id)) || !edited.every(set=>set.has(c.id)===hasFix)){
      missing.push(c.id);
      continue;
    }
    proofs.add(id);
    if(hasFix)keyboard.add(id);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await ansibleNestedEvidence(read);
  const previous=proofsBeforeRelease(groups,baseline.proofs,provider);
  console.log(JSON.stringify({modules:Object.keys(catalog).length,examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,previous,proofs).size,keyboard:newVerifiedCauses(groups,previous,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
