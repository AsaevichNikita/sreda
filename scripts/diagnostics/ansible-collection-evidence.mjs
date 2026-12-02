import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";
import catalog from "../../src/shared/ansible-collection-modules.json" with {type:"json"};
import inputs from "./ansible-collection-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const cases=Object.entries(catalog).flatMap(([module,spec])=>spec.rules.map(rule=>({
  ...rule,id:[module,rule.kind,...rule.keys,...(rule.conditionId?[rule.conditionId]:[])].join("/")
})));
const sources={
  "ansible.posix":"00a58c5d804c9adc99c3c3dc1b9f2246f4bb5f7337941440e0956f0e31c3b82b",
  "community.general":"816291784a3369a888119a6a5d00593beec44d919605ac6553b0a54274470beb",
};
export async function ansibleCollectionEvidence(read){
  const [native,...locales]=await Promise.all(["native","ru","en"].map(variant=>read("ansible-collections-"+variant)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
    [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=native?.version==="2.20.0" && native.wheel==="665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6" &&
    isDeepStrictEqual(native.sources,sources) &&
    locales.every((record,index)=>record?.locale===["ru","en"][index] && record.version && record.version===locales[0].version) &&
    [native,...locales].every(record=>inputs.every(file=>record.hashes?.[file]===hashes[file]));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  const checked=locales.map(record=>new Set(record?.checked)),edited=locales.map(record=>new Set(record?.keyboard));
  for(const c of cases){
    const observed=native?.verified?.[c.id],hasFix=c.kind==="choice"||c.kind==="bool";
    if(!ready || !observed?.errors?.length || !isDeepStrictEqual(observed.before,c.before) ||
      !isDeepStrictEqual(observed.after,c.after) || isDeepStrictEqual(c.before,c.after) ||
      !checked.every(set=>set.has(c.id)) || !edited.every(set=>set.has(c.id)===hasFix)){
      missing.push(c.id);continue;
    }
    const id="ansible-collections/"+c.id;
    proofs.add(id);
    if(hasFix)keyboard.add(id);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await ansibleCollectionEvidence(read);
  const prior=proofsBeforeRelease(groups,baseline.proofs,"ansible-collections/");
  console.log(JSON.stringify({modules:Object.keys(catalog).length,examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,prior,proofs).size,keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
