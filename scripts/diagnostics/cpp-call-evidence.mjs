import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import catalog from "../../resources/diagnostics/clang.json" with { type: "json" };
import examples from "../../src/shared/cpp-call-examples.json" with { type: "json" };
import cases from "./cpp-call-cases.json" with { type: "json" };
import inputs from "./cpp-call-inputs.json" with { type: "json" };
import { newVerifiedCauses } from "./stage-progress.mjs";

const digest = text => createHash("sha256").update(text).digest("hex");
const callSuite = { prefix: "cpp-call", examples, cases, inputs };
export function cppCallEvidence(native, ui, recorded = false) {
  return nativeExampleEvidence(callSuite,native,ui,recorded);
}

export async function nativeExampleEvidence(suite, native, ui, recorded = false) {
  const { prefix, examples, cases, inputs } = suite;
  const proofs = new Set(), keyboard = new Set();
  if (!ui?.version || native?.revision !== catalog.version || !native?.version?.includes(catalog.version))
    return { proofs, keyboard };
  const matches = await Promise.all(inputs.map(async name => {
    const sha = native.inputs?.[name];
    if (!/^[0-9a-f]{64}$/.test(sha ?? "") || sha !== ui.inputs?.[name]) return false;
    // Historical mode compares the two receipts from that release for shared machinery.
    // Fixtures, examples and the suite-specific runner always have to match their current contents.
    const shared = (name.startsWith("src/") && !name.endsWith(prefix + "-examples.json")) ||
      ["scripts/diagnostics/native-example.ts","scripts/diagnostics/check-native-examples.ts","tests/e2e/native-example-ui.ts"].includes(name);
    if (recorded && shared) return true;
    return sha === digest(await fs.readFile(name));
  }));
  if (!matches.every(Boolean)) return { proofs, keyboard };
  for (const [code, group] of Object.entries(examples)) for (const sample of group) {
    const { id } = sample, fixture = cases[id], verified = native.verified?.[id], result = ui.revisions?.[id];
    if (!fixture || !result || verified?.code !== code || verified.runtime !== 0 ||
        !ui.checked?.includes(id) || !sample.ru || !sample.en ||
        verified.url !== catalog.entries[code]?.url || verified.documentation !== (sample.documentation ?? "https://eel.is/c++draft/" + sample.section)) continue;
    const suffix = "\n" + (fixture.definitions ? fixture.definitions + "\n" : "") + "int main(" + (suite.mainParameters ?? "") + ") { return (" + fixture.check + ") ? 0 : 1; }\n";
    const source = snippet => suite.header ? "#pragma once\n" + snippet + "\n" : (suite.preamble ?? "") + snippet + suffix;
    if (suite.header && (verified.client !== digest('#include "' + suite.header + '"' + suffix) ||
        verified.client !== result.client || !Number.isInteger(result.line) || result.line < 2 ||
        result.line > sample.before.split("\n").length + 1 || result.line !== verified.line)) continue;
    if (verified.before !== digest(source(sample.before)) || verified.after !== digest(source(sample.after)) ||
        result.before !== verified.before || result.after === result.before || !(result.afterSequence > result.beforeSequence)) continue;
    const key = prefix + "/" + id;
    if (fixture.action) {
      if (!ui.keyboard?.includes(id) || !/^[a-f0-9]{64}$/.test(verified.applied ?? "") ||
          result.after !== verified.applied || !(result.afterVersion > result.beforeVersion)) continue;
      keyboard.add(key);
    } else if (result.after !== verified.after) continue;
    proofs.add(key);
  }
  return { proofs, keyboard };
}

export async function nativeClosedHeaderEvidence(suite,native,ui,built,recorded=false) {
  const {prefix,examples,inputs} = suite;
  const evidence = await nativeExampleEvidence(suite,native,ui,recorded);
  const digest = value => createHash("sha256").update(value).digest("hex");
  const sameBuild = ui?.version && ui.version === built?.version && inputs.every(file => built.inputs?.[file] === ui.inputs?.[file]);
  for (const group of Object.values(examples)) for (const sample of group) {
    const proof = built?.verified?.[sample.id], key = prefix+"/"+sample.id;
    if (!sameBuild || proof?.output !== "compiled-"+sample.id ||
        proof.before !== digest("#pragma once\n"+sample.before+"\n") || proof.after !== digest("#pragma once\n"+sample.after+"\n")) {
      evidence.proofs.delete(key);
      evidence.keyboard.delete(key);
    }
  }
  return evidence;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [native, ui, reviewed, baseline] = await Promise.all([
    ".sreda/diagnostic-audit/cpp-calls.json", ".sreda/diagnostic-audit/cpp-calls-ui.json",
    "scripts/diagnostics/stage-causes.json", "scripts/diagnostics/baseline-0.4.18.json",
  ].map(async name => JSON.parse(await fs.readFile(name, "utf8"))));
  const { proofs, keyboard } = await cppCallEvidence(native, ui, process.argv.includes("--recorded"));
  const earlier = Object.values(reviewed).flat().filter(key => !key.startsWith("cpp-call/"));
  const added = newVerifiedCauses(reviewed, [...baseline.proofs, ...earlier], proofs);
  console.log(JSON.stringify({ version: ui.version, examples: proofs.size, keyboard: keyboard.size, added: [...added] }, null, 2));
  if (proofs.size !== Object.keys(cases).length || [...proofs].some(key => !Object.values(reviewed).some(ids => ids.includes(key)))) process.exitCode = 1;
}
