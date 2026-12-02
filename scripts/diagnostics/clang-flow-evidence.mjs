import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import inputs from "./clang-flow-inputs.json" with {type:"json"};
import {flowCases} from "./clang-flow-fixtures.ts";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const sha=v=>createHash("sha256").update(v).digest("hex");
const prefix="clang-flow/";
export async function clangFlowEvidence(receipt, recorded=false) {
  const [native,c,cpp]=await Promise.all(["clang-flow","clang-flow-c-ui","clang-flow-cpp-ui"].map(receipt));
  const proofs=new Set(), keyboard=new Set(), missing=[];
  const hashes=await Promise.all(inputs.map(async f=>[f,sha(await fs.readFile(f))]));
  for(const e of flowCases) {
    const ui=e.language==="c"?c:cpp, n=native?.verified?.[e.code], w=ui?.revisions?.[e.code];
    const same=hashes.every(([f,hash])=>{
      const seen=native?.inputs?.[f];
      return /^[a-f0-9]{64}$/.test(seen??"") && seen===ui?.inputs?.[f] && (seen===hash || recorded && !f.includes("clang-flow"));
    });
    if (!same || !/LLVM version \d+/.test(native?.version??"") || !ui?.version || ui.version!==c?.version || ui.version!==cpp?.version ||
        !n || !w || n.before!==sha(e.bad) || n.example!==sha(e.good) || w.before!==n.before || !/^[a-f0-9]{64}$/.test(n.after) ||
        w.after!==n.after || !e.fix && n.after!==n.example || n.url!==e.documentation || !e.ru || !e.en ||
        n.run!==0 || w.run!==0 || n.line<1 || w.line!==n.line || w.column!==n.column || n.fix!==e.fix || w.keyboard!==e.fix ||
        e.code.startsWith("clang-analyzer-") && !(n.notes>0)) {missing.push(e.code);continue;}
    proofs.add(prefix+e.code);
    if (e.fix) keyboard.add(prefix+e.code);
  }
  return {proofs,keyboard,missing,version:cpp?.version};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result=await clangFlowEvidence(async n=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+n+".json","utf8")),process.argv.includes("--recorded"));
  const additional=newVerifiedCauses(groups,proofsBeforeRelease(groups,baseline.proofs,prefix),result.proofs);
  const known=new Set(Object.values(groups).flat());
  console.log(JSON.stringify({version:result.version,examples:result.proofs.size,keyboard:result.keyboard.size,additional:additional.size,missing:result.missing},null,2));
  if (result.missing.length || [...result.proofs].some(id=>!known.has(id))) process.exitCode=1;
}
