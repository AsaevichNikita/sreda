import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "./elf-script-cases.json" with {type:"json"};
import inputs from "./elf-script-inputs.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import groups from "./stage-causes.json" with {type:"json"};
import {modified} from "./elf-script-fixtures.ts";
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const sha = data=>createHash("sha256").update(data).digest("hex");
const prefix = "elf-script/";
// The existing native-linker/missing-definition suite already covers an unresolved
// symbol. Leave both script forms out of the growth ledger, as in the MSVC audit.
const known = new Set(["elf-symbol","elf-version-export"]);
export async function elfScriptEvidence(receipt,recorded=false) {
  const [native,ru,en] = await Promise.all(["native","ru","en"].map(k=>receipt("elf-script-"+k)));
  const checked = [], missing = [], proofs = new Set(), keyboard = new Set();
  const valid = /^LLD \d+\.\d+/.test(native?.version ?? "") && !!ru?.version && ru.version===en?.version &&
    ru.locale==="ru" && en.locale==="en" && (await Promise.all(inputs.map(async file=>{
      const digest=native.inputs?.[file];
      if (!/^[0-9a-f]{64}$/.test(digest??"") || ru.inputs?.[file]!==digest || en.inputs?.[file]!==digest) return false;
      return recorded && file.startsWith("src/") && !file.includes("elf-linker") || sha(await fs.readFile(file))===digest;
    }))).every(Boolean);
  for (const c of cases) {
    const n=native?.verified?.[c.id], before=sha(modified([c.from,c.bad])), after=sha(modified([c.from,c.good??c.from]));
    if (!valid || before===after || !n?.message?.includes("ld.lld:") || !/^[0-9a-f]{64}$/.test(n.elf) ||
        ![n,ru?.verified?.[c.id],en?.verified?.[c.id]].every(v=>v?.code===c.code && v.before===before && v.after===after &&
          v.line===n.line && v.fix===(c.fix??null)) || ![ru,en].every(r=>r.verified[c.id].exit===0 && r.verified[c.id].output==="elf-42")) missing.push(c.id);
    else checked.push(c);
  }
  for (const c of checked) {
    if (known.has(c.code) || cases.some(sample=>sample.code===c.code && missing.includes(sample.id))) continue;
    const key=prefix+c.code.slice(4);
    proofs.add(key);
    if (c.fix) keyboard.add(key);
  }
  return {version:ru?.version,tool:native?.version,examples:checked.length,rules:new Set(checked.map(c=>c.code)).size,
    edits:checked.filter(c=>c.fix).length,proofs,keyboard,missing};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const read = async name=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
  const {version,tool,examples,rules,edits,proofs,keyboard,missing}=await elfScriptEvidence(read,process.argv.includes("--recorded"));
  const prior=proofsBeforeRelease(groups,baseline.proofs,prefix);
  const registered=new Set(Object.values(groups).flat());
  console.log(JSON.stringify({version,tool,examples,rules,edits,additional:newVerifiedCauses(groups,prior,proofs).size,
    additionalWithKeyboard:newVerifiedCauses(groups,prior,keyboard).size,missing},null,2));
  if (missing.length || [...proofs].some(id=>!registered.has(id))) process.exitCode=1;
}
