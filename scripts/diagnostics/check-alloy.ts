import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {alloyDocumentation, type Block, type Component} from "./alloy-docs";
import inputs from "./alloy-inputs.json" with {type:"json"};

const version = "1.22.0";
const directory = path.resolve(".sreda/diagnostic-sources/alloy-" + version);
const executable = path.join(directory, "alloy-windows-amd64.exe");
const source = path.join(directory, "alloy-" + version, "docs", "sources");
const hashes = {
  executable:"49df57cc97dfc31e17ea4f38d7ff5f3bdbc9699eb47d609fb5574d59769ad557",
  archive:"26c103c3ab10ee3b67d3e9a6245b1bed29f48bc846eb6a1e7ccda393e4568fdd",
};
const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
assert.equal(sha(await fs.readFile(executable)), hashes.executable);
assert.equal(sha(await fs.readFile(path.join(directory, "source.tar.gz"))), hashes.archive);

export type AlloyCase = {
  code: string;
  group: string;
  component: string;
  before: string;
  after: string;
  line: number;
  spelling?: string;
  replacement?: string;
};

function spelling(correct: string, accepted: string[]) {
  for (let i = correct.length - 2; i >= 0; i--) {
    if (!/[a-z]{2}/.test(correct.slice(i, i+2)) || correct[i] === correct[i+1]) continue;
    const typo = correct.slice(0, i) + correct[i+1] + correct[i] + correct.slice(i+2);
    if (!accepted.includes(typo)) return typo;
  }
  return correct + "_x";
}

const siteName = (section: Block) => section.path.join("/");
const parentName = (section: Block) => section.path.slice(0, -1).join("/");
const fullCode = (kind: string, component: Component, section: Block, field: string) =>
  [kind, component.name, ...section.path, field].join("/");
const cause = (kind: string, name: string, description: string) =>
  sha(kind + "\n" + name + "\n" + description.toLowerCase().replace(/\s+/g, " ").trim()).slice(0, 16);

type Change = {kind: "argument" | "missing" | "block"; owner: Block; name: string; spelling?: string};
function render(component: Component, scenario: Change, label: string, broken: boolean) {
  const lines: string[] = [];
  let marked = 1;
  const target = siteName(scenario.owner);
  const byPath = new Map(component.blocks.map(section => [siteName(section), section]));
  function block(section: Block, indent: string) {
    const site = siteName(section), root = !site;
    const changed = broken && scenario.kind === "block" && site === target;
    if (site === target && scenario.kind !== "argument") marked = lines.length+1;
    const header = root ? component.name + " " + JSON.stringify(label) : changed ? scenario.spelling : section.path.at(-1);
    lines.push(indent + header + " {");
    const next = indent + "  ";
    for (const arg of section.arguments) {
      const selected = site === target && scenario.name === arg.name;
      if (broken && selected && scenario.kind === "missing") continue;
      if (!arg.required && !(selected && scenario.kind === "argument")) continue;
      if (!arg.example) throw new Error("No documented sample for " + arg.name);
      if (selected && scenario.kind === "argument") marked = lines.length+1;
      lines.push(next + (broken && selected && scenario.kind === "argument" ? scenario.spelling : arg.name) + " = " + arg.example);
    }
    for (const child of component.blocks) {
      const childSite = siteName(child);
      if (childSite && parentName(child) === site && (child.required || childSite === target || target.startsWith(childSite + "/")))
        block(byPath.get(childSite)!, next);
    }
    lines.push(indent + "}");
  }
  block(component.blocks[0], "");
  return {text:lines.join("\n") + "\n", line:marked};
}

const documentation = await alloyDocumentation(source);
const pending: AlloyCase[] = [];
for (const component of documentation) {
  const sites = new Set(component.blocks.map(siteName));
  for (const owner of component.blocks) {
    if (owner.path.some((_, i) => !sites.has(owner.path.slice(0, i).join("/")))) continue;
    const scenarios: {change: Change; description: string}[] = owner.arguments.flatMap(arg => [
      {change:{kind:"argument", owner, name:arg.name, spelling:spelling(arg.name, owner.arguments.map(arg => arg.name))},
        description:arg.description},
      ...(arg.required ? [{change:{kind:"missing" as const, owner, name:arg.name}, description:arg.description}] : []),
    ]);
    if (owner.path.length) {
      const name = owner.path.at(-1)!;
      const siblings = component.blocks.filter(s => parentName(s) === parentName(owner)).map(s => s.path.at(-1)!);
      scenarios.push({change:{kind:"block", owner, name, spelling:spelling(name, siblings)}, description:owner.anchor});
    }
    for (const {change, description} of scenarios) {
      try {
        const label = "fixture_" + pending.length;
        const before = render(component, change, label, true);
        const after = render(component, change, label, false);
        const section = change.kind === "block"
          ? component.blocks.find(block => siteName(block) === parentName(change.owner))! : change.owner;
        pending.push({code:fullCode(change.kind, component, section, change.name),
          group:cause(change.kind, change.name, description || component.name + "/" + siteName(owner)),
          component:component.name, line:before.line, before:before.text, after:after.text,
          spelling:change.spelling, replacement:change.spelling ? change.name : undefined});
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith("No documented sample")) throw error;
      }
    }
  }
}

const exec = promisify(execFile);
const scratch = await fs.mkdtemp(path.resolve(".sreda/alloy-native-"));
async function validate(file: string, configuration: string) {
  await fs.writeFile(file, configuration);
  try {
    await exec(executable, ["validate", "--stability.level=experimental", file],
      {cwd:scratch, env:{...process.env, GOMAXPROCS:"2"}, timeout:30000, maxBuffer:12*1024*1024, windowsHide:true});
    return {valid:true, errors:[]};
  } catch (error) {
    const {code, stderr} = error as {code?: number; stderr?: string};
    if (code !== 1 || !stderr) throw error;
    return {valid:false, errors:Array.from(stderr.matchAll(/^Error: [^\n]+?:(\d+):(\d+): ([^\r\n]+)/gm), match =>
      ({line:Number(match[1]), message:match[3]}))};
  }
}

function batchConfig(cases: AlloyCase[], key: "before" | "after") {
  let line = 1;
  const sites = cases.map(test => {
    const first = line;
    line += test[key].split("\n").length-1;
    return {test, first, last:line-1};
  });
  return {text:cases.map(test => test[key]).join(""), sites};
}

const verified: AlloyCase[] = [];
const evidence: Record<string, string> = {};
const excluded: Record<string, string> = {};
const size = 36;
let cursor = 0;
console.log(documentation.length, "component references;", pending.length, "fixture pairs");
await Promise.all(Array.from({length:6}, async (_, worker) => {
  const file = path.join(scratch, "probe-" + worker + ".alloy");
  while (cursor < pending.length) {
    let cases = pending.slice(cursor, cursor += size);
    while (cases.length) {
      const fixed = batchConfig(cases, "after");
      const result = await validate(file, fixed.text);
      if (result.valid) break;
      if (!result.errors.length) throw new Error("Native validation failed without a source position");
      const valid = fixed.sites.filter(({test, first, last}) => {
        const issue = result.errors.find(error => error.line >= first && error.line <= last);
        if (issue) excluded[test.code] = issue.message;
        return !issue;
      }).map(site => site.test);
      if (valid.length === cases.length) throw new Error("Could not locate native rejection inside the generated configuration");
      cases = valid;
    }
    if (!cases.length) continue;
    const invalid = batchConfig(cases, "before");
    const {errors} = await validate(file, invalid.text);
    for (const {test, first, last} of invalid.sites) {
      const kind = test.code.split("/", 1)[0], name = test.code.split("/").at(-1)!;
      const expected = kind === "argument" ? 'unrecognized attribute name "' + test.spelling + '"' :
        kind === "block" ? 'unrecognized block name "' + test.spelling + '"' :
          'missing required attribute "' + name + '"';
      const issue = errors.find(error => error.line >= first && error.line <= last && error.message.includes(expected));
      if (!issue) {
        excluded[test.code] = "The changed configuration did not produce the expected diagnostic";
        continue;
      }
      assert.equal(Object.hasOwn(evidence, test.code), false, test.code);
      evidence[test.code] = issue.message;
      verified.push(test);
    }
  }
}));

verified.sort((a, b) => a.code.localeCompare(b.code, "en"));
await fs.writeFile(path.join(scratch, "results.json"), JSON.stringify({evidence, excluded}, null, 2));
console.log(verified.length, "verified examples;", new Set(verified.map(test => test.group)).size, "unique causes");
const componentByName = new Map(documentation.map(component => [component.name, component]));
type Options = {known: string[]; arguments: Record<string, string>; blocks: Record<string, string>; required: string[]; anchor: string};
const catalog: Record<string, {url: string; sites: Record<string, Options>}> = {};
for (const test of verified) {
  const [kind, name, ...parts] = test.code.split("/");
  const field = parts.pop()!;
  const component = componentByName.get(name)!;
  const site = parts.join("/");
  const info = component.blocks.find(block => siteName(block) === site)!;
  const entry = catalog[name] ??= {url:component.url, sites:{}};
  const options = entry.sites[site] ??= {known:info.arguments.map(arg => arg.name),
    arguments:{}, blocks:{}, required:[], anchor:info.anchor};
  if (kind === "missing") options.required.push(field);
  else (kind === "argument" ? options.arguments : options.blocks)[test.spelling!] = field;
}
for (const [file, data] of [
  ["src/shared/alloy-catalog.json", catalog],
  ["scripts/diagnostics/alloy-cases.json", verified],
] as const) {
  const json = JSON.stringify(data, null, 2) + "\n";
  if (process.argv.includes("--generate")) await fs.writeFile(file, json);
  else assert.equal(await fs.readFile(file, "utf8"), json, file);
}
const registry = "scripts/diagnostics/stage-causes.json";
const groups = JSON.parse(await fs.readFile(registry, "utf8")) as Record<string, string[]>;
for (const name of Object.keys(groups)) if (name.startsWith("alloy-config-")) delete groups[name];
for (const item of verified)
  (groups["alloy-config-" + item.group] ??= []).push("alloy-config/" + item.code);
const expectedGroups = JSON.stringify(groups, null, 2) + "\n";
if (process.argv.includes("--generate")) await fs.writeFile(registry, expectedGroups);
else assert.equal(await fs.readFile(registry, "utf8"), expectedGroups, registry);
const current = Object.fromEntries(await Promise.all(inputs.map(async input => [input, sha(await fs.readFile(input))])));
const checked = Object.fromEntries(verified.map(item => [item.code, {
  before:sha(item.before), after:sha(item.after), message:evidence[item.code],
}]));
const receipt = path.join(scratch, "receipt.json");
await fs.writeFile(receipt, JSON.stringify({version, distribution:hashes.executable, hashes:current, checked}, null, 2));
await fs.mkdir(".sreda/diagnostic-audit", {recursive:true});
await fs.rename(receipt, ".sreda/diagnostic-audit/alloy-native.json");
