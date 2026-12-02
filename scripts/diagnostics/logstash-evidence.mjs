import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import inputs from "./logstash-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const provider="logstash-pipeline/";
const codes=Object.values(groups).flat().filter(id=>id.startsWith(provider)).map(id=>id.slice(provider.length));
const pinned="24f07647b3e5901fc1c7eddff82cb89d2791a30278af34cbecf6c23dcf8ac379";
export async function logstashEvidence(read){
  const [native,...locales]=await Promise.all(["native","ru","en"].map(part=>read("logstash-"+part)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
    [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
  const ready=native?.version==="9.5.7" && native.distribution===pinned &&
    Array.isArray(native.keyboard) && Object.keys(native.checked??{}).length===codes.length &&
    locales.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===locales[0].version) &&
    [native,...locales].every(r=>inputs.every(file=>r.hashes?.[file]===hashes[file]));
  const checked=locales.map(r=>new Set(r?.checked)), edited=locales.map(r=>new Set(r?.keyboard));
  const expected=new Set(native?.keyboard),proofs=new Set(),keyboard=new Set(),missing=[];
  for(const code of codes){
    const pair=native?.checked[code];
    if(!ready || !pair?.native || !pair.before || !pair.after || pair.before===pair.after ||
      !checked.every(set=>set.has(code)) || !edited.every(set=>set.has(code)===expected.has(code))){
      missing.push(code);
      continue;
    }
    proofs.add(provider+code);
    if(expected.has(code))keyboard.add(provider+code);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await logstashEvidence(read);
  const previous=proofsBeforeRelease(groups,baseline.proofs,provider);
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,previous,proofs).size,keyboard:newVerifiedCauses(groups,previous,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
