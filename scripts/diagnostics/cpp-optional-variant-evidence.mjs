import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/cpp-optional-variant-examples.json" with {type:"json"};
import cases from "./cpp-optional-variant-cases.json" with {type:"json"};
import inputs from "./cpp-optional-variant-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { nativeClosedHeaderEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const prefix = "cpp-optional-variant";
export async function cppOptionalVariantEvidence(native,ui,built,recorded=false) {
  const result=await nativeClosedHeaderEvidence({prefix,examples,cases,inputs},native,ui,built,recorded);
  for (const [id,item] of Object.entries(cases)) {
    if (item.action && !built?.verified?.[id]?.keyboard) {
      result.proofs.delete(prefix+"/"+id);
      result.keyboard.delete(prefix+"/"+id);
    }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ui,built] = await Promise.all(["cpp-optional-variant","cpp-optional-variant-ui","cpp-optional-variant-build"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"))));
  const result = await cppOptionalVariantEvidence(native,ui,built,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,prefix+"/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  const registered = new Set(Object.values(groups).flat());
  const missing = Object.keys(cases).filter(id=>!result.proofs.has(prefix+"/"+id) || !registered.has(prefix+"/"+id));
  console.log(JSON.stringify({version:ui.version,examples:result.proofs.size,edits:result.keyboard.size,additional:added.size,missing},null,2));
  if (missing.length) process.exitCode = 1;
}
