import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import examples from "../../src/shared/cpp-header-examples.json" with { type: "json" };
import cases from "./cpp-header-cases.json" with { type: "json" };
import inputs from "./cpp-header-inputs.json" with { type: "json" };
import reviewed from "./stage-causes.json" with { type: "json" };
import baseline from "./baseline-0.4.18.json" with { type: "json" };
import { nativeExampleEvidence } from "./cpp-call-evidence.mjs";
import { newVerifiedCauses } from "./stage-progress.mjs";

const suite = { prefix: "cpp-header", header: "api.hpp", examples, cases, inputs };
export function cppHeaderEvidence(native, ui, recorded = false) {
  return nativeExampleEvidence(suite, native, ui, recorded);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native,ui] = await Promise.all(["cpp-headers","cpp-headers-ui"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/" + name + ".json", "utf8"))));
  const { proofs, keyboard } = await cppHeaderEvidence(native,ui,process.argv.includes("--recorded"));
  const aliases = Object.values(reviewed).flat();
  const earlier = [...baseline.proofs, ...aliases.filter(key => !key.startsWith("cpp-header/"))];
  const added = newVerifiedCauses(reviewed,earlier,proofs);
  console.log(JSON.stringify({version:ui.version, examples:proofs.size, keyboard:keyboard.size, added:[...added]},null,2));
  if (proofs.size !== Object.keys(cases).length || [...proofs].some(key => !aliases.includes(key))) process.exitCode = 1;
}
