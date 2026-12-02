import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import catalog from "../../resources/diagnostics/clang-tidy.json" with { type:"json" };
import examples from "../../src/shared/tidy-examples.json" with { type:"json" };
import fixtures from "./tidy-example-cases.json" with { type:"json" };
import inputs from "./tidy-example-inputs.json" with { type:"json" };
import groups from "./stage-causes.json" with { type:"json" };
import baseline from "./baseline-0.4.18.json" with { type:"json" };
import { newVerifiedCauses } from "./stage-progress.mjs";

const sha = value => createHash("sha256").update(value).digest("hex");
export async function tidyExampleEvidence(receipt,recorded = false,pack = {}) {
  const activeInputs = pack.inputs ?? inputs;
  const hashes = Object.fromEntries(await Promise.all(activeInputs.map(async f => [f,sha(await fs.readFile(f))])));
  const proofs = new Set(), keyboard = new Set(), missing = [], versions = new Set();
  let programs = 0, edits = 0;
  for (const [code,example] of Object.entries(pack.examples ?? examples)) {
    const fixture = (pack.fixtures ?? fixtures)[code], languages = example.c ? ["cpp","c"] : ["cpp"];
    let clean = true;
    for (const language of languages) {
      const name = "tidy-" + language + "-" + code;
      const [native,ui] = await Promise.all([receipt(name),receipt(name+"-ui")]);
      const snippet = language === "c" ? example.c : example;
      const check = language === "c" ? fixture.cCheck ?? fixture.check : fixture.check;
      const suffix = "\nint main(" + (language === "c" ? "void" : "") + ") { return (" + check + ") ? 0 : 1; }\n";
      const verified = native?.verified?.[code], saved = ui?.revisions?.[code];
      const consistent = activeInputs.every(f => {
        const historical = recorded && !/tidy-example|tidy-library|tidy-config/.test(f);
        const digest = native?.inputs?.[f];
        return /^[a-f0-9]{64}$/.test(digest ?? "") && digest === ui?.inputs?.[f] && (historical || digest === hashes[f]);
      });
      if (!consistent || native?.revision !== catalog.version || !native.version.includes(catalog.version) ||
          !ui?.version || !ui.checked?.includes(code) || verified?.code !== code || verified.runtime !== 0 ||
          (verified.compilerBefore !== 0 && (code !== "bugprone-chained-comparison" || verified.compilerBefore !== 1)) ||
          verified.url !== catalog.entries[code]?.url || verified.documentation !== example.documentation ||
          !example.ru || !example.en || verified.before !== sha(snippet.before+suffix) || verified.after !== sha(snippet.after+suffix) ||
          !saved || verified.before !== saved.before || !Number.isInteger(saved.line) || verified.line !== saved.line ||
          saved.line < 1 || saved.line > snippet.before.split("\n").length || !(saved.afterSequence > saved.beforeSequence) ||
          (fixture.action ? !ui.keyboard.includes(code) || !/^[a-f0-9]{64}$/.test(verified.applied ?? "") ||
            saved.after !== verified.applied || !(saved.afterVersion > saved.beforeVersion) : verified.after !== saved.after)) {
        clean = false;
        missing.push(name);
        continue;
      }
      programs++;
      if (fixture.action) edits++;
      versions.add(ui.version);
    }
    if (clean) {
      proofs.add((pack.prefix ?? "clang-tidy/")+code);
      if (fixture.action) keyboard.add((pack.prefix ?? "clang-tidy/")+code);
    }
  }
  return {proofs,keyboard,programs,edits,missing,versions};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const receipt = async name => {
    try { return JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  };
  const result = await tidyExampleEvidence(receipt,process.argv.includes("--recorded"));
  const registry = Object.values(groups).flat(), keys = new Set(Object.keys(examples).map(id=>"clang-tidy/"+id));
  const earlier = [...baseline.proofs,...registry.filter(key=>!keys.has(key))];
  const added = newVerifiedCauses(groups,earlier,result.proofs);
  console.log(JSON.stringify({versions:[...result.versions],programs:result.programs,edits:result.edits,
    rules:result.proofs.size,keyboardRules:result.keyboard.size,additional:added.size,missing:result.missing},null,2));
  if (result.missing.length || [...result.proofs].some(key=>!registry.includes(key))) process.exitCode = 1;
}
