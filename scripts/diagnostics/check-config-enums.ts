import fs from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
import { createHash } from "node:crypto";
import { parseDocument, stringify } from "yaml";
import { profiles } from "./config-profiles";
import { yamlProbe } from "./yaml-probe";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { infrastructureProfile } from "../../src/shared/infrastructure";

type Part = string | number;
type Value = string | number | boolean | null;
type Candidate = { parts: Part[]; values: Value[]; signature: string };
const root = path.resolve(".sreda/diagnostic-audit"),
  probe = await yamlProbe(root);
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const files = [
  "scripts/diagnostics/check-config-enums.ts",
  "scripts/diagnostics/config-profiles.ts",
  "scripts/diagnostics/yaml-probe.ts",
  "src/main/schema-diagnostics.ts",
  "src/main/yaml-enum-actions.ts",
  "src/main/language.ts",
  "src/shared/diagnostic-help.ts",
];
async function fingerprints() {
  return Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, hash(await fs.readFile(f))])),
  );
}
const inputs = await fingerprints();
const output: Record<string, unknown> = {};

// The frozen 0.4.18 GitLab receipt labeled a successful "delayedx" -> "delayed"
// edit with the singleton enum from a different schema branch. Prove that exact
// edit against its real six-value rule and validate the whole delayed job.
async function verifyDelayedJob() {
  const file = ".gitlab-ci.yml";
  const before = "build:\n  script: echo ready\n  when: delayedx\n  start_in: 1 minute\n";
  const after = before.replace("when: delayedx", "when: delayed");
  let values: unknown[] = [], code = "";
  await probe.validateText(before, file, async (issues, uri, actions) => {
    const issue = issues.find(d => d.reference?.provider === "gitlab-ci" && d.reference?.enumField?.name === "build.when");
    assert.ok(issue);
    code = issue.reference.code;
    values = issue.reference.enumField.values;
    assert.deepEqual(values, ["on_success","on_failure","always","never","manual","delayed"]);
    assert.ok(diagnosticHelp(issue,"ru")?.matched && diagnosticHelp(issue,"en")?.matched);
    const fix = (await actions(issue)).find(a => a.sredaTitle?.ru && a.sredaPreview &&
      parseDocument(a.sredaPreview).toJS() === "delayed");
    const edits = fix?.edit?.changes?.[uri];
    assert.equal(edits?.length,1);
    const [{range,newText}] = edits;
    assert.equal(range.start.line,2);
    assert.equal(range.end.line,2);
    const lines = before.split("\n");
    lines[2] = lines[2].slice(0,range.start.character) + newText + lines[2].slice(range.end.character);
    assert.equal(lines.join("\n"),after);
  });
  assert.deepEqual(await probe.validateText(after,file), []);
  return { code, values, before:hash(before), after:hash(after) };
}

function candidates(schema: any) {
  const seen = new Set<string>(),
    visited = new Set<string>();
  const choices: Candidate[] = [];
  const queue: { node: any; pointer: string; parts: Part[] }[] = [
    { node: schema, pointer: "#", parts: [] },
  ];
  for (let n = 0; n < queue.length; n++) {
    const { node, pointer, parts } = queue[n];
    if (!node || typeof node !== "object" || visited.has(pointer)) continue;
    visited.add(pointer);
    if (node.$ref?.startsWith("#/")) {
      const resolved = node.$ref
        .slice(2)
        .split("/")
        .reduce(
          (v: any, k: string) =>
            v?.[k.replaceAll("~1", "/").replaceAll("~0", "~")],
          schema,
        );
      queue.push({ node: resolved, pointer: node.$ref, parts });
    }
    if (
      parts.length &&
      node.enum?.length &&
      node.enum.every(
        (v: any) =>
          v === null || ["string", "boolean", "number"].includes(typeof v),
      )
    ) {
      const field = parts.filter((k) => typeof k === "string").at(-1);
      const signature = JSON.stringify([
        "enum",
        field,
        node.enum,
        node.description ?? node.markdownDescription ?? "",
      ]);
      if (!seen.has(signature)) {
        choices.push({ parts, values: node.enum, signature });
        seen.add(signature);
      }
    }
    for (const [key, v] of Object.entries(node.properties ?? {}))
      queue.push({
        node: v,
        pointer:
          pointer +
          "/properties/" +
          key.replaceAll("~", "~0").replaceAll("/", "~1"),
        parts: [...parts, key],
      });
    if (node.items && !Array.isArray(node.items))
      queue.push({
        node: node.items,
        pointer: pointer + "/items",
        parts: [...parts, 0],
      });
    for (const key of ["oneOf", "anyOf", "allOf"])
      (node[key] ?? []).forEach((child: any, i: number) =>
        queue.push({
          node: child,
          pointer: pointer + "/" + key + "/" + i,
          parts,
        }),
      );
    for (const [pattern, child] of Object.entries(
      node.patternProperties ?? {},
    )) {
      const key = ["build", "web", "sample", "x-demo", "TEST"].find(
        (k) =>
          new RegExp(pattern).test(k) &&
          !Object.hasOwn(node.properties ?? {}, k),
      );
      if (key)
        queue.push({
          node: child,
          pointer: pointer + "/patternProperties/" + pattern,
          parts: [...parts, key],
        });
    }
    if (typeof node.additionalProperties === "object")
      queue.push({
        node: node.additionalProperties,
        pointer: pointer + "/additionalProperties",
        parts: [...parts, "sample"],
      });
  }
  return choices;
}

async function check(scope: string, profile: string, file: string, seed: any) {
  const bytes = await fs.readFile("resources/schemas/" + profile + ".json");
  const cases = candidates(JSON.parse(bytes.toString()));
  const verified: Record<
    string,
    { before: string; after: string; url: string; signature: string }
  > = {};
  async function tryField({ parts, values, signature }: Candidate) {
    const allowed = values.find((v) => typeof v === "string") ?? values[0];
    let bad: Value = "SredaInvalidChoice";
    if (typeof allowed === "string") {
      bad = allowed + "x";
      while (values.includes(bad)) bad += "x";
    }
    if (typeof allowed === "number") {
      bad = 0;
      while (values.includes(bad)) bad++;
    }
    if (typeof allowed === "boolean") {
      bad = !allowed;
      if (values.includes(bad)) return;
    }
    const doc = structuredClone(seed);
    let parent = doc;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      if (!parent[key] || typeof parent[key] !== "object")
        parent[key] = typeof parts[i + 1] === "number" ? [] : {};
      parent = parent[key];
    }
    parent[parts.at(-1)!] = bad;
    const before = stringify(doc);
    if (infrastructureProfile(file, before) !== profile) return;
    let result: { code: string; url: string; after: string } | undefined;
    await probe.validateText(before, file, async (issues, uri, actions) => {
      for (const issue of issues) {
        const ref = issue.reference;
        if (
          ref?.provider !== profile ||
          !ref.enumField ||
          JSON.stringify(ref.enumField.values) !== JSON.stringify(values) ||
          !ref.enumField.values.includes(allowed)
        )
          continue;
        const ru = diagnosticHelp(issue, "ru"),
          en = diagnosticHelp(issue, "en");
        if (
          !ru?.matched ||
          !en?.matched ||
          ru.title !== ref.enumField.name ||
          ru.documentation !== ref.url
        )
          continue;
        const fix = (await actions(issue)).find(
          (a) =>
            a.sredaTitle?.ru &&
            a.sredaPreview &&
            parseDocument(a.sredaPreview).toJS() === allowed,
        );
        const edit = fix?.edit?.changes?.[uri]?.[0];
        if (!edit || edit.range.start.line !== edit.range.end.line) continue;
        const lines = before.split("\n"),
          row = edit.range.start.line,
          line = lines[row];
        lines[row] =
          line.slice(0, edit.range.start.character) +
          edit.newText +
          line.slice(edit.range.end.character);
        const after = lines.join("\n"),
          parsed = parseDocument(after);
        if (
          parsed.errors.length ||
          parsed.getIn(parts) !== allowed ||
          infrastructureProfile(file, after) !== profile
        )
          continue;
        result = { code: ref.code, url: ref.url, after };
        break;
      }
    });
    if (!result) return;
    const { code, url, after } = result;
    const remaining = await probe.validateText(after, file);
    if (!remaining.some((d) => d.reference?.code === code))
      verified[code] = {
        before: hash(before),
        after: hash(after),
        url,
        signature,
      };
  }
  for (let i = 0; i < cases.length; i += 4)
    await Promise.all(cases.slice(i, i + 4).map(tryField));
  output[profile] = {
    scope,
    schemaSha: hash(bytes),
    candidates: cases.length,
    verified,
    ...(profile === "gitlab-ci" && { delayedJob:await verifyDelayedJob() }),
  };
  console.log(profile, Object.keys(verified).length, "of", cases.length);
}
try {
  for (const args of profiles) await check(...args);
  if (JSON.stringify(inputs) !== JSON.stringify(await fingerprints()))
    throw new Error("Inputs changed during enum check");
  await fs.writeFile(
    path.join(root, "configs-enums.json"),
    JSON.stringify({ inputs, profiles: output }, null, 2) + "\n",
  );
} finally {
  probe.close();
}
