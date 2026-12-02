import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {cases,source,proofFiles,fixes} from "./actions-fixtures.mjs";
import {callCases} from "./actions-call-fixtures.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

// Leave schema constraints and spelling/uniqueness of identifiers out of this increment.
const semantic=new Set(["needs-ref","needs-cycle","step-repeat","property","context","function","availability","cron-fast","matrix-axis","matrix-value"]);
const crossFile=new Set(["call-input-missing","call-secret-missing","call-input-name","call-secret-name","call-argument","call-file","call-event"]);
// A default of the wrong scalar type already has a rule in the dispatch input schema.
const callSemantics=new Set([...crossFile,"call-ref","call-default-required","dispatch-choice"]);
export async function workflowEvidence(read,calls=false){
  const suite=calls?[...callCases,...callCases.filter(c=>crossFile.has(c.code)).map(c=>({...c,id:"archive-"+c.id}))]:
    cases.map(c=>({...c,before:source(c,true),after:source(c,false),fix:fixes[c.id]}));
  const prefix=calls?"actions-call/":"actions-workflow/";
  const records=await Promise.all(["ru","en"].map(locale=>read("actions-workflow-"+locale)));
  const valid=records.every((r,i)=>r?.locale===["ru","en"][i] && r.version===records[0].version &&
    r.tool===records[0].tool && /^\d+\.\d+\.\d+/.test(r.tool)) &&
    (await Promise.all(proofFiles.map(async f=>{
      const hash=createHash("sha256").update(await fs.readFile(f)).digest("hex");
      return records.every(r=>r.hashes?.[f]===hash);
    }))).every(Boolean);
  const checked=[],missing=[],proofs=new Set(),keyboard=new Set();
  for(const c of suite){
    if(valid && records.every(r=>{
      const v=r.verified?.[c.id],{after,fix}=c;
      return v?.code===c.code && v.before===c.before && typeof v.message==="string" && v.message.length>0 &&
        typeof v.displayed==="string" && v.displayed.length>0 && v.beforeExit===1 &&
        v.exit===0 && v.keyboard===!!fix && (fix?v.after===after:v.after.trimEnd()===after.trimEnd());
    }))checked.push(c);else missing.push(c.id);
  }
  for(const c of checked){
    if(!(calls?callSemantics:semantic).has(c.code) || suite.some(i=>i.code===c.code && missing.includes(i.id)))continue;
    proofs.add(prefix+c.code);if(c.fix)keyboard.add(prefix+c.code);
  }
  return {proofs,keyboard,missing,examples:checked.length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const calls=process.argv.includes("--calls");
  const {proofs,keyboard,missing,examples}=await workflowEvidence(async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8")),calls);
  const prior=proofsBeforeRelease(groups,baseline.proofs,calls?"actions-call/":"actions-workflow/");
  console.log(JSON.stringify({examples,additional:newVerifiedCauses(groups,prior,proofs).size,keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length || [...proofs].some(id=>!Object.values(groups).flat().includes(id)))process.exitCode=1;
}
