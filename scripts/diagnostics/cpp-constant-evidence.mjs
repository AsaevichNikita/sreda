import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/cpp-constant-examples.json" with {type:"json"};
import cases from "./cpp-constant-cases.json" with {type:"json"};
import inputs from "./cpp-constant-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { nativeExampleEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const prefix = "cpp-constant";
export function cppConstantEvidence(native,ui,recorded=false) {
  return nativeExampleEvidence({prefix,examples,cases,inputs},native,ui,recorded);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ui] = await Promise.all(["cpp-constants","cpp-constants-ui"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"))));
  const result = await cppConstantEvidence(native,ui,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,prefix+"/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  const registered = new Set(Object.values(groups).flat());
  const missing = Object.keys(cases).filter(id=>!result.proofs.has(prefix+"/"+id) || !registered.has(prefix+"/"+id));
  console.log(JSON.stringify({version:ui.version,examples:result.proofs.size,edits:result.keyboard.size,additional:added.size,missing},null,2));
  if (missing.length) process.exitCode = 1;
}
