import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import cases from "./ninja-cases.json" with {type:"json"};
import rules from "../../src/shared/ninja-rules.json" with {type:"json"};
import { newVerifiedCauses } from "./stage-progress.mjs";

const digest = value => createHash("sha256").update(value).digest("hex");
export async function ninjaEvidence(native, ui, recorded = false) {
  const proofs = new Set(), keyboard = new Set();
  if (native?.version !== "1.13.2" || !ui?.version || !native.inputs || !isDeepStrictEqual(native.inputs,ui.inputs))
    return {proofs,keyboard};
  const required = ["scripts/diagnostics/ninja-cases.json","scripts/diagnostics/ninja-fixtures.ts","scripts/diagnostics/check-ninja.ts",
    "src/shared/ninja-rules.json","src/main/ninja-diagnostics.ts","src/shared/ninja-diagnostics.ts","src/main/project.ts",
    "src/main/workspace.ts","src/renderer/Editor.tsx","src/renderer/quick-fixes.ts","src/renderer/monaco.ts",
    "src/shared/diagnostic-help.ts","tests/e2e/ninja.spec.ts"];
  const current = await Promise.all(required.map(async file => {
    if (!/^[0-9a-f]{64}$/.test(native.inputs[file] ?? "")) return false;
    if (recorded && file.startsWith("src/") && file!=="src/shared/ninja-rules.json") return true;
    return native.inputs[file] === digest(await fs.readFile(file));
  }));
  if (!current.every(Boolean)) return {proofs,keyboard};
  for (const [id,f] of Object.entries(cases)) {
    const p=native.verified?.[id], seen=ui.checked?.[id];
    if (!p || !seen || !rules[f.code]?.ru || !rules[f.code]?.en || !p.message ||
        p.code!==f.code || !Number.isInteger(p.broken) || p.broken===0 || p.fixed!==0 ||
        p.before!==digest(f.before) || p.after!==digest(f.after) || p.before===p.after ||
        seen.before!==p.before || seen.after!==p.after || seen.line!==f.line ||
        p.file!==(f.line===null ? null : f.file ?? "rules/targets.ninja") || (f.line!==null && f.line!==p.line) ||
        p.documentation!=="https://ninja-build.org/manual.html") continue;
    proofs.add("ninja/"+id);
    if (f.keyboard && seen.keyboard) keyboard.add("ninja/"+id);
  }
  return {proofs,keyboard};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = async file => JSON.parse(await fs.readFile(file,"utf8"));
  const [native,ui,groups,baseline] = await Promise.all([".sreda/diagnostic-audit/ninja-build.json",".sreda/diagnostic-audit/ninja-ui.json",
    "scripts/diagnostics/stage-causes.json","scripts/diagnostics/baseline-0.4.18.json"].map(read));
  const {proofs,keyboard} = await ninjaEvidence(native,ui,process.argv.includes("--recorded"));
  const earlier = Object.values(groups).flat().filter(key=>!key.startsWith("ninja/"));
  const increment = newVerifiedCauses(groups,[...baseline.proofs,...earlier],proofs);
  console.log(JSON.stringify({testedRelease:ui.version,examples:proofs.size,keyboard:keyboard.size,added:[...increment]},null,2));
  if (proofs.size!==Object.keys(cases).length) process.exitCode=1;
}
