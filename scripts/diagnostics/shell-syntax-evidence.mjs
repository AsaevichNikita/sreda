import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import rules from "../../src/shared/shell-syntax-rules.json" with {type:"json"};
import catalog from "../../resources/diagnostics/shellcheck.json" with {type:"json"};
import { newVerifiedCauses } from "./stage-progress.mjs";

const hash = s=>createHash("sha256").update(s).digest("hex");
export async function shellSyntaxEvidence(native,ui,recorded=false) {
  const proofs=new Set(),keyboard=new Set();
  if(native?.wiki!==catalog.version || ui?.wiki!==catalog.version || !ui?.version ||
      !native.inputs || !ui.inputs)return {proofs,keyboard};
  const required=["scripts/diagnostics/shell-syntax-fixtures.ts","scripts/diagnostics/check-shell-syntax.ts","tests/e2e/shell-syntax.spec.ts",
    "src/main/language.ts","src/main/language-spec.ts","src/shared/shell-syntax.ts","src/shared/shell-syntax-rules.json",
    "src/shared/diagnostic-help.ts","src/renderer/App.tsx","src/renderer/Editor.tsx","src/renderer/quick-fixes.ts"];
  const valid=await Promise.all(required.map(async file=>{
    if(!/^[a-f0-9]{64}$/.test(ui.inputs[file]??""))return false;
    if(!file.startsWith("tests/e2e/") && native.inputs[file]!==ui.inputs[file])return false;
    if(recorded && file.startsWith("src/") && file!=="src/shared/shell-syntax-rules.json")return true;
    return ui.inputs[file]===hash(await fs.readFile(file));
  }));
  if(!valid.every(Boolean))return {proofs,keyboard};
  for (const [cause,rule] of Object.entries(rules)) for (const code of rule.codes) {
    const p=native.verified?.[code], result=ui.checked?.[code];
    if(!p || !result || p.cause!==cause || p.url!==catalog.entries[code]?.url || !rule.ru || !rule.en ||
       !/^[a-f0-9]{64}$/.test(p.bad) || !/^[a-f0-9]{64}$/.test(p.good) || p.bad===p.good || result.bad!==p.bad ||
       !(result.version>=1 && result.afterSequence>result.beforeSequence) || result.after!==(result.keyboard?p.patched:p.good) || !result.after || result.after===p.bad)continue;
    const key="shell-syntax/"+code;
    proofs.add(key);
    if(result.keyboard && p.title && /^[a-f0-9]{64}$/.test(p.patched))keyboard.add(key);
  }
  return {proofs,keyboard};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=async file=>JSON.parse(await fs.readFile(file,"utf8"));
  const [native,ui,groups,base]=await Promise.all([".sreda/diagnostic-audit/shell-syntax-native.json",
    ".sreda/diagnostic-audit/shell-syntax-ui.json","scripts/diagnostics/stage-causes.json","scripts/diagnostics/baseline-0.4.18.json"].map(read));
  const {proofs,keyboard}=await shellSyntaxEvidence(native,ui,process.argv.includes("--recorded"));
  const earlier=Object.values(groups).flat().filter(key=>!key.startsWith("shell-syntax/"));
  const added=newVerifiedCauses(groups,[...base.proofs,...earlier],proofs);
  console.log(JSON.stringify({testedRelease:ui.version,examples:proofs.size,keyboard:keyboard.size,added:[...added],missed:native.missed},null,2));
  if(!proofs.size || proofs.size!==Object.keys(native.verified).length)process.exitCode=1;
}
