import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {jenkinsDirectiveCases} from "./jenkins-directive-cases.ts";
import inputs from "./jenkins-directive-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const provider="jenkins-directives/";
const revision="6e7193cec599b402ee79ee9afc5b8a417eb43967";
const registered=new Set(Object.values(groups).flat().filter(id=>id.startsWith(provider)));
const digest=value=>createHash("sha256").update(value).digest("hex");

export async function jenkinsDirectiveEvidence(read) {
  const [native,...locales]=await Promise.all(["native","ru","en"].map(part=>read("jenkins-directives-"+part)));
  const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>[file,digest(await fs.readFile(file))])));
  const ready=native?.revision===revision &&
    locales.every((r,i)=>r?.locale===["ru","en"][i] && r.version && r.version===locales[0].version) &&
    [native,...locales].every(r=>inputs.every(file=>r.inputs?.[file]===hashes[file]));
  const checked=locales.map(r=>new Set(r?.checked)),edited=locales.map(r=>new Set(r?.keyboard));
  const proofs=new Set(),keyboard=new Set(),missing=[];
  for(const c of jenkinsDirectiveCases){
    const id=provider+c.code,witness=native?.verified?.[c.code];
    if(!ready || !registered.has(id) || witness?.parserPattern!=="Messages."+c.code.replace(".","_")+"(" ||
      witness.before!==digest(c.before) || witness.after!==digest(c.after) || witness.before===witness.after ||
      !witness.documentation.startsWith("https://www.jenkins.io/doc/book/pipeline/syntax/#") ||
      !checked.every(set=>set.has(c.code)) || !edited.every(set=>set.has(c.code)===!!c.fix)){
      missing.push(c.code);
      continue;
    }
    proofs.add(id);
    if(c.fix)keyboard.add(id);
  }
  return {proofs,keyboard,missing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {proofs,keyboard,missing}=await jenkinsDirectiveEvidence(read);
  const previous=proofsBeforeRelease(groups,baseline.proofs,provider);
  console.log(JSON.stringify({examples:proofs.size,edits:keyboard.size,
    additional:newVerifiedCauses(groups,previous,proofs).size,keyboard:newVerifiedCauses(groups,previous,keyboard).size,missing}));
  if(missing.length)process.exitCode=1;
}
