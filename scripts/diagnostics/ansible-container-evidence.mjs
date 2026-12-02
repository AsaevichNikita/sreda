import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {pathToFileURL} from "node:url";
import catalog from "../../src/shared/ansible-container-cases.json" with {type:"json"};
import inputs from "./ansible-container-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const provider="ansible-container/";
const collection="098e671822180a4170af061eca281df431e0747c7d66450bc75e9adb727abe19";
const wheel="665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6";
const registered=new Set(Object.values(groups).flat().filter(id=>id.startsWith(provider)));

export async function ansibleContainerEvidence(read){
  const [native,...locales]=await Promise.all(["native","ru","en"].map(kind=>read("ansible-container-"+kind)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
    [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=native?.validator==="docker_container preprocess" && native.collection===collection && native.wheel===wheel &&
    locales.every((record,i)=>record?.locale===["ru","en"][i] && record.version && record.version===locales[0].version) &&
    [native,...locales].every(record=>inputs.every(file=>record.hashes?.[file]===hashes[file]));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  const checked=locales.map(record=>new Set(record?.checked)),edited=locales.map(record=>new Set(record?.keyboard));
  for(const [rule,example] of Object.entries(catalog.cases)){
    const id=provider+rule,witness=native?.verified?.[rule];
    if(!ready || !registered.has(id) || !witness?.error || witness.warning!==(rule==="log-option-string") ||
      !isDeepStrictEqual(witness.before,example.before) || !isDeepStrictEqual(witness.after,example.after) ||
      isDeepStrictEqual(witness.before,witness.after) || !checked.every(set=>set.has(rule)) ||
      !edited.every(set=>set.has(rule)===example.keyboard)){
      missing.push(id);
      continue;
    }
    proofs.add(id);
    if(example.keyboard)keyboard.add(id);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await ansibleContainerEvidence(read);
  const previous=proofsBeforeRelease(groups,baseline.proofs,provider);
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,previous,proofs).size,keyboard:newVerifiedCauses(groups,previous,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
