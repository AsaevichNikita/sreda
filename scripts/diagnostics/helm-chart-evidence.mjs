import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {cases,document,proofFiles} from "./helm-chart-fixtures.mjs";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};

// The existing Chart.yaml schema already validates these metadata fields.
// Generic call signatures and basic indexing/variable errors also have earlier proofs.
const known=new Set(["api","type","string","maintainer","email","url","arity","argument","index","variable","nil","paren"]);
export async function helmChartEvidence(read){
  const [ru,en]=await Promise.all(["ru","en"].map(l=>read("helm-chart-"+l)));
  const valid=ru?.locale==="ru" && en?.locale==="en" && !!ru.version && ru.version===en.version &&
    /^v\d+\.\d+\.\d+/.test(ru.tool) && ru.tool===en.tool && (await Promise.all(proofFiles.map(async f=>{
      const sha=createHash("sha256").update(await fs.readFile(f)).digest("hex");
      return ru.hashes?.[f]===sha && en.hashes?.[f]===sha;
    }))).every(Boolean);
  const checked=[],missing=[],proofs=new Set(),keyboard=new Set();
  for(const c of cases){
    if(valid && [ru,en].every(r=>{
      const x=r.verified[c.id];
      return x?.code===c.code && x.before===document(c,false) && x.before!==x.after && x.keyboard===!!c.fix &&
        (c.fix?x.after===document(c,true):x.after.trimEnd()===document(c,true).trimEnd()) &&
        x.message.includes(c.message) && x.lint===0 && x.render===0 && x.rendered.includes("kind: ConfigMap") && x.rendered.includes("name: demo");
    }))checked.push(c);else missing.push(c.id);
  }
  for(const c of checked){
    if(known.has(c.code) || cases.some(i=>i.code===c.code && missing.includes(i.id)))continue;
    proofs.add("helm-chart/"+c.code);if(c.fix)keyboard.add("helm-chart/"+c.code);
  }
  return {proofs,keyboard,missing,examples:checked.length,rules:new Set(checked.map(c=>c.code)).size,edits:checked.filter(c=>c.fix).length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {proofs,keyboard,missing,examples,rules,edits}=await helmChartEvidence(async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8")));
  const prior=proofsBeforeRelease(groups,baseline.proofs,"helm-chart/");
  console.log(JSON.stringify({examples,rules,edits,additional:newVerifiedCauses(groups,prior,proofs).size,
    keyboard:newVerifiedCauses(groups,prior,keyboard).size,missing}));
  if(missing.length || [...proofs].some(id=>!Object.values(groups).flat().includes(id)))process.exitCode=1;
}
