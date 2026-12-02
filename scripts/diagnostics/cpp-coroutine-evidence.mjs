import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/cpp-coroutine-examples.json" with {type:"json"};
import cases from "./cpp-coroutine-cases.json" with {type:"json"};
import inputs from "./cpp-coroutine-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { nativeExampleEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const prefix = "cpp-coroutine";
export async function cppCoroutineEvidence(native,ui,recorded=false) {
  const preamble = (await fs.readFile(new URL("./coroutine-runtime.cpp.inc",import.meta.url),"utf8")) + "\n";
  return nativeExampleEvidence({prefix,examples,cases,inputs,preamble},native,ui,recorded);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ui] = await Promise.all(["cpp-coroutines","cpp-coroutines-ui"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"))));
  const result = await cppCoroutineEvidence(native,ui,process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,prefix+"/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  const registered = new Set(Object.values(groups).flat());
  const missing = Object.keys(cases).filter(id=>!result.proofs.has(prefix+"/"+id) || !registered.has(prefix+"/"+id));
  console.log(JSON.stringify({version:ui.version,examples:result.proofs.size,edits:result.keyboard.size,additional:added.size,missing},null,2));
  if (missing.length) process.exitCode = 1;
}
