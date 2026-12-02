import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import rules from "../../src/shared/cmake-import-rules.json" with { type: "json" };
import cases from "./cmake-import-cases.json" with { type: "json" };
import inputs from "./cmake-import-inputs.json" with { type: "json" };
import probeRules from "../../src/shared/cmake-probe-rules.json" with { type: "json" };
import probeCases from "./cmake-probe-cases.json" with { type: "json" };
import probeInputs from "./cmake-probe-inputs.json" with { type: "json" };
import genexRules from "../../src/shared/cmake-genex-rules.json" with {type:"json"};
import targetRules from "../../src/shared/cmake-configure-rules.json" with {type:"json"};
import genexCases from "./cmake-genex-cases.json" with {type:"json"};
import genexInputs from "./cmake-genex-inputs.json" with {type:"json"};
import installCases from "./cmake-install-cases.json" with {type:"json"};
import installInputs from "./cmake-install-inputs.json" with {type:"json"};
import installRules from "../../src/shared/cmake-install-rules.json" with {type:"json"};
import reviewed from "./stage-causes.json" with { type: "json" };
import baseline from "./baseline-0.4.18.json" with { type: "json" };
import { prefix } from "./cmake-configure-fixtures.ts";
import { newVerifiedCauses, proofsBeforeRelease } from "./stage-progress.mjs";

const sha = value => createHash("sha256").update(value).digest("hex");
const importSuite = {rules,cases,inputs,provider:"cmake-import/",receipt:"cmake-imports"};
export const installSuite = {rules:{...installRules,"install-unknown-type":rules["install-unknown-type"]},
  cases:installCases,inputs:installInputs,provider:"cmake-install/",receipt:"cmake-install"};
export const probeSuite = {rules:probeRules,cases:probeCases,inputs:probeInputs,provider:"cmake-probe/",receipt:"cmake-probes"};
export const genexSuite={rules:{...genexRules,"unknown-generator-expression":targetRules["unknown-generator-expression"],
  "generator-expression-needs-three-arguments":targetRules["generator-expression-needs-three-arguments"]},
  cases:genexCases,inputs:genexInputs,provider:"cmake-genex/",receipt:"cmake-genex"};

export async function cmakeImportEvidence(native, ui, recorded = false, suite = importSuite) {
  const {rules,cases,inputs,provider} = suite;
  const proofs = new Set(), keyboard = new Set(), missing = [];
  let examples = 0, edits = 0;
  const matchingInputs = native?.version === "cmake version 4.5.1" && ui?.version &&
    (await Promise.all(inputs.map(async file => {
      const hash = native.inputs?.[file];
      if (!/^[a-f0-9]{64}$/.test(hash ?? "") || hash !== ui.inputs?.[file]) return false;
      if (recorded && !["rules","cases","inputs"].some(kind => file.endsWith("/" + provider.slice(0,-1) + "-" + kind + ".json"))) return true;
      return hash === sha(await fs.readFile(file));
    }))).every(Boolean);
  const failedCodes = new Set();
  for (const [id, fixture] of Object.entries(cases)) {
    const proof = native?.verified?.[id], saved = ui?.revisions?.[id], rule = rules[fixture.code];
    const before = sha(prefix + fixture.before + "\n"), after = sha(prefix + fixture.after + "\n");
    const action = Object.hasOwn(fixture, "replacement");
    if (!matchingInputs || !rule?.ru || !rule.en || rule.ru === rule.en || !rule.url.startsWith("https://cmake.org/") ||
        !proof || proof.code !== fixture.code || proof.documentation !== rule.url ||
        (fixture.artifact && (proof.artifact?.path !== fixture.artifact || !/^[a-f0-9]{64}$/.test(proof.artifact?.sha256 ?? ""))) ||
        (fixture.consumer && proof.consumer !== "42") ||
        before === after || proof.before !== before || proof.after !== after ||
        proof.location !== "CMakeLists.txt:" + fixture.line || proof.runtime !== "target-42" ||
        !ui.checked?.includes(id) || saved?.before !== before || saved.after !== after ||
        saved.line !== fixture.line || saved.runtime !== proof.runtime ||
        (action && (proof.applied !== after || !ui.keyboard?.includes(id)))) {
      failedCodes.add(fixture.code);
      missing.push(id);
      continue;
    }
    examples++;
    const key = provider + fixture.code;
    proofs.add(key);
    if (action) {
      keyboard.add(key);
      edits++;
    }
  }
  for (const code of failedCodes) {
    proofs.delete(provider + code);
    keyboard.delete(provider + code);
  }
  return { proofs, keyboard, missing, examples, edits };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const suite = process.argv.includes("--install") ? installSuite : process.argv.includes("--genex") ? genexSuite : process.argv.includes("--probes") ? probeSuite : importSuite;
  const [native, ui] = await Promise.all([suite.receipt, suite.receipt + "-ui"].map(async name =>
    JSON.parse(await fs.readFile(".sreda/diagnostic-audit/" + name + ".json", "utf8"))));
  const evidence = await cmakeImportEvidence(native, ui, process.argv.includes("--recorded"), suite);
  const aliases = Object.values(reviewed).flat();
  const earlier = proofsBeforeRelease(reviewed,baseline.proofs,suite.provider);
  const added = newVerifiedCauses(reviewed, earlier, evidence.proofs);
  console.log(JSON.stringify({ version: ui.version, examples: evidence.examples, edits: evidence.edits,
    rules: evidence.proofs.size, keyboardRules: evidence.keyboard.size, additional: added.size, missing: evidence.missing }, null, 2));
  if (evidence.missing.length || evidence.proofs.size !== Object.keys(suite.rules).length ||
      [...evidence.proofs].some(key => !aliases.includes(key))) process.exitCode = 1;
}
