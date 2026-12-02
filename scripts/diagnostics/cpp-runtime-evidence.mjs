import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import cases from "../../src/shared/cpp-runtime-examples.json" with {type:"json"};
import inputs from "./cpp-runtime-inputs.json" with {type:"json"};
import reviewed from "./stage-causes.json" with {type:"json"};
import baseline from "./baseline-0.4.18.json" with {type:"json"};
import {newVerifiedCauses,proofsBeforeRelease} from "./stage-progress.mjs";

const hash=text=>createHash("sha256").update(text).digest("hex");
export async function cppRuntimeEvidence(ru,en,recorded=false) {
  const proofs=new Set();
  if (!ru?.version || ru.version!==en?.version || ru.locale!=="ru" || en.locale!=="en") return proofs;
  for (const f of inputs) {
    const digest=ru.files?.[f];
    if (!/^[a-f0-9]{64}$/.test(digest ?? "") || digest!==en.files?.[f]) return proofs;
    if ((!recorded || !f.startsWith("src/") || f.includes("cpp-runtime")) && digest!==hash(await fs.readFile(f))) return proofs;
  }
  for(const c of cases) {
    const program=body=>"#include <"+c.headers+">\n#include <cstdio>\nbool check() {\n"+
      body.split("\n").map(l=>"  "+l).join("\n")+'\n}\nint main(){ if(!check()) return 1; std::puts("ok-'+c.id+'"); }\n';
    if ([ru,en].every(receipt=>{
      const run=receipt.verified?.[c.id];
      if (typeof run?.raw!=="string") return false;
      const fatal=/^libc\+\+abi(?:\.dylib)?: terminating (?:due to|with) uncaught exception of type (std::[\w:]+):\s*(.*)$/.exec(run.raw) ??
        /^terminate called after throwing an instance of '(std::[\w:]+)'\r?\n\s*what\(\):\s*(.*)$/.exec(run.raw);
      const type=fatal?.[1].split("::").at(-1)?.replace(/^__bad_variant_access_with_msg$/,"bad_variant_access");
      return fatal && type===c.type && (!c.detail || new RegExp(c.detail,"i").test(fatal[2])) &&
        run.before===hash(program(c.before)) && run.afterLines===hash(program(c.after).split("\n").map(l=>l.trim()).join("\n")) &&
        /^[a-f0-9]{64}$/.test(run.saved) && run.before!==run.saved &&
        (Number.isInteger(run.failed?.code) && run.failed.code!==0 || run.failed?.signal==="SIGABRT") &&
        run.exit===0 && run.output==="ok-"+c.id;
    })) proofs.add("cpp-runtime/"+c.id);
  }
  return proofs;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [ru,en]=await Promise.all(["ru","en"].map(async l=>JSON.parse(await fs.readFile(".sreda/diagnostic-audit/cpp-runtime-"+l+".json","utf8"))));
  const proofs=await cppRuntimeEvidence(ru,en,process.argv.includes("--recorded"));
  const earlier=proofsBeforeRelease(reviewed,baseline.proofs,"cpp-runtime/");
  const registered=new Set(Object.values(reviewed).flat());
  const missing=cases.map(c=>"cpp-runtime/"+c.id).filter(id=>!proofs.has(id)||!registered.has(id));
  console.log(JSON.stringify({version:ru.version,examples:proofs.size,additional:newVerifiedCauses(reviewed,earlier,proofs).size,missing},null,2));
  if(missing.length) process.exitCode=1;
}
