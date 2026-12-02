import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/stdio-examples.json" with {type:"json"};
import cases from "./stdio-cases.json" with {type:"json"};
import inputs from "./stdio-inputs.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import { nativeExampleEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

export async function stdioEvidence(receipt,recorded=false) {
  const verified = [];
  for (const language of ["c","cpp"]) {
    const name = "stdio-"+language, [native,ui] = await Promise.all([receipt(name),receipt(name+"-ui")]);
    const result = await nativeExampleEvidence({prefix:"stdio",examples,cases,inputs,mainParameters:"void"},native,ui,recorded);
    for (const id of Object.keys(cases)) {
      const proof = native?.verified?.[id], revision = ui?.revisions?.[id];
      if (proof?.compilerBefore !== 0 || !Number.isInteger(proof.line) || proof.line !== revision?.line) {
        result.proofs.delete("stdio/"+id);
        result.keyboard.delete("stdio/"+id);
      }
    }
    verified.push({...result,version:ui?.version});
  }
  const [c,cpp] = verified;
  const common = field => new Set([...c[field]].filter(key=>c.version === cpp.version && cpp[field].has(key)));
  return {proofs:common("proofs"),keyboard:common("keyboard"),version:c.version};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await stdioEvidence(async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8")),process.argv.includes("--recorded"));
  const earlier = proofsBeforeRelease(groups,baseline.proofs,"stdio/");
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  const registered = new Set(Object.values(groups).flat());
  const missing = Object.keys(cases).filter(id=>!result.proofs.has("stdio/"+id) || !registered.has("stdio/"+id));
  console.log(JSON.stringify({version:result.version,perLanguage:result.proofs.size,keyboardPerLanguage:result.keyboard.size,additional:added.size,missing},null,2));
  if (missing.length) process.exitCode = 1;
}
