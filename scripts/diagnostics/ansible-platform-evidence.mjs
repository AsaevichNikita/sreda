import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";
import catalog from "../../src/shared/ansible-platform-modules.json" with {type:"json"};
import inputs from "./ansible-platform-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const cases=Object.entries(catalog).flatMap(([module,spec])=>spec.rules.map(rule=>({
  ...rule,windows:module.startsWith("ansible.windows."),
  id:[module,rule.kind,...rule.keys,...(rule.conditionId?[rule.conditionId]:[])].join("/")
})));
const sources={
  "community.docker":"098e671822180a4170af061eca281df431e0747c7d66450bc75e9adb727abe19",
  "kubernetes.core":"46915a47dc933469dcd44cbb4e722203876ff7777d2a9b3e81c93060c662ce49",
};
const windowsSources={"ansible.windows":"d1452eb1fa6b55ec75a81be32daa08e9ab0d5086dc3ad5ec8687e3a80b366422"};
const wheel="665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6";
export async function ansiblePlatformEvidence(read){
  const [python,windows,...locales]=await Promise.all(["python","windows","ru","en"].map(variant=>read("ansible-platform-"+variant)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
    [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=python?.mode==="ArgumentSpecValidator" && python.version==="2.20.0" && python.wheel===wheel &&
    windows?.mode==="Ansible.Basic" && windows.version===python.version && isDeepStrictEqual(python.sources,sources) &&
    isDeepStrictEqual(windows.sources,windowsSources) &&
    locales.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===locales[0].version) &&
    [python,windows,...locales].every(r=>inputs.every(file=>r.hashes?.[file]===hashes[file]));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  const checked=locales.map(r=>new Set(r?.checked)),edited=locales.map(r=>new Set(r?.keyboard));
  for(const c of cases){
    const result=(c.windows?windows:python)?.verified?.[c.id];
    const hasFix=["choice","list-choice","bool"].includes(c.kind);
    if(!ready || !result?.errors?.length || !isDeepStrictEqual(result.before,c.before) ||
      !isDeepStrictEqual(result.after,c.after) || isDeepStrictEqual(c.before,c.after) ||
      !checked.every(set=>set.has(c.id)) || !edited.every(set=>set.has(c.id)===hasFix)){
      missing.push(c.id);continue;
    }
    const id="ansible-platform/"+c.id;
    proofs.add(id);
    if(hasFix)keyboard.add(id);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await ansiblePlatformEvidence(read);
  const previous=proofsBeforeRelease(groups,baseline.proofs,"ansible-platform/");
  console.log(JSON.stringify({modules:Object.keys(catalog).length,examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,previous,proofs).size,keyboard:newVerifiedCauses(groups,previous,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
