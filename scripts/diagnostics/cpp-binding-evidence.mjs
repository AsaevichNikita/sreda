import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/cpp-binding-examples.json" with {type:"json"};
import cases from "./cpp-binding-cases.json" with {type:"json"};
import inputs from "./cpp-binding-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { nativeExampleEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

export function cppBindingEvidence(native,ui,recorded = false) {
  return nativeExampleEvidence({prefix:"cpp-binding",examples,cases,inputs},native,ui,recorded);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ui] = await Promise.all(["cpp-bindings","cpp-bindings-ui"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"))));
  const result = await cppBindingEvidence(native,ui,process.argv.includes("--recorded"));
  const registry = Object.values(groups).flat();
  const earlier = proofsBeforeRelease(groups,baseline.proofs,"cpp-binding/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  console.log(JSON.stringify({version:ui.version,examples:result.proofs.size,edits:result.keyboard.size,additional:added.size,
    missing:Object.keys(cases).filter(id=>!result.proofs.has("cpp-binding/"+id))},null,2));
  if (result.proofs.size !== Object.keys(cases).length || [...result.proofs].some(key=>!registry.includes(key))) process.exitCode = 1;
}
