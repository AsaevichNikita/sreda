import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {parse} from "yaml";
import {lokiFixture} from "./loki-fixtures";
import inputs from "./loki-inputs.json" with {type:"json"};

const version = "3.7.8";
const distribution = path.resolve(".sreda/diagnostic-sources/loki-" + version);
const executable = path.join(distribution, "loki-windows-amd64.exe");
const referencePath = path.join(distribution, "config-reference.md");
const examplePath = path.join(distribution, "loki-local-config.yaml");
const exec = promisify(execFile);
const expected = {
  binary: "db13726d70e1ab7344f420179ebd19a933cf52f9ce58117c3d62d7d0c35d3464",
  reference: "0f4ae72253c6e159bf4bb5b4be6a1c476304a8e3874e2bbe6e6517465b7fe58d",
  example: "b0512247b74062a2df69acdd26f1292fb7750d41330b3ee34d36d7511456ef90",
};

const [binary, reference, example] = await Promise.all(
  [executable, referencePath, examplePath].map(file => fs.readFile(file)),
);
const sha = (content: Buffer | string) => createHash("sha256").update(content).digest("hex");
assert.deepEqual({binary: sha(binary), reference: sha(reference), example: sha(example)}, expected);

type Field = {path: string[]; type: string; section: string; meaning: string};
type Candidate = {
  path: string;
  kind: "boolean" | "number" | "duration";
  good: string;
  bad: string;
  section: string;
  group: string;
};

const sections = new Map<string, string>();
for (const section of reference.toString().replaceAll("\r\n", "\n").split(/^### /m)) {
  const title = section.split("\n", 1)[0];
  const name = title.startsWith("Supported contents") ? "root" : title;
  const schema = section.match(/^```yaml\n([\s\S]*?)^```$/m)?.[1];
  if (/^[a-z_]+$/.test(name) && schema) sections.set(name, schema);
}

function readFields(section: string, prefix: string[], parents: string[] = []): Field[] {
  if (parents.includes(section)) return [];
  const schema = sections.get(section);
  if (!schema) return [];
  const fields: Field[] = [];
  const levels: {indent: number; key: string}[] = [];
  let description: string[] = [];
  for (const line of schema.split("\n")) {
    const comment = /^\s*#\s?(.*)$/.exec(line);
    if (comment) {
      if (!/^CLI (?:flag|flags)/i.test(comment[1])) description.push(comment[1]);
      continue;
    }
    const inline = /^(\s*)\[<([a-z0-9_]+)>\]\s*$/.exec(line);
    const entry = /^(\s*)\[?([a-z0-9_-]+):(?:\s*<([^>]+)>.*)?$/i.exec(line);
    const meaning = description.join(" ").trim();
    description = [];
    if (!inline && !entry) continue;
    const indent = (inline ?? entry)![1].length;
    while (levels.length && indent <= levels.at(-1)!.indent) levels.pop();
    const base = [...prefix, ...levels.map(level => level.key)];
    if (inline) {
      fields.push(...readFields(inline[2], base, [...parents, section]));
      continue;
    }
    const [, , key, type] = entry!;
    const site = [...base, key];
    if (!type) levels.push({indent, key});
    else if (sections.has(type)) fields.push(...readFields(type, site, [...parents, section]));
    else fields.push({path: site, type, section, meaning});
  }
  return fields;
}

const scratch = await fs.mkdtemp(path.resolve(".sreda/loki-native-"));
const run = (file: string, extra: string[] = []) =>
  exec(executable, ["-config.file=" + file, "-verify-config=true", ...extra],
    {cwd: scratch, env: {...process.env, GOMAXPROCS: "2"}, timeout: 20000, windowsHide: true});
const dump = await run(examplePath, ["-print-config-stderr=true"]);
const defaults = parse(dump.stderr.split(/(?:\r?\n){2}level=/, 1)[0]);
const explicit = parse(example.toString());
const candidates = new Map<string, Candidate>();
for (const field of readFields("root", [])) {
  const {path: parts, type, section, meaning} = field;
  if (!meaning || /^deprecated\b/i.test(meaning)) continue;
  const value = parts.reduce((node, key) => node?.[key], explicit) ??
    parts.reduce((node, key) => node?.[key], defaults);
  const fieldPath = parts.join(".");
  const kind = type === "boolean" ? "boolean" : type === "duration" ? "duration" :
    ["float", "int"].includes(type) ? "number" : undefined;
  if (!kind) continue;
  let good: string, bad: string;
  if (kind === "boolean" && typeof value === "boolean") {
    good = String(value);
    bad = value ? "ture" : "flase";
  } else if (kind === "number" && typeof value === "number" && Number.isFinite(value)) {
    good = String(value);
    bad = JSON.stringify(good);
  } else if (kind === "duration" && typeof value === "string") {
    const units: Record<string, string> = {h:"hr", m:"min", s:"sec", d:"days", w:"weeks", y:"yrs", ms:"msec"};
    const unit = /([A-Za-z]+)$/.exec(value)?.[1];
    if (!unit || !units[unit] || !/^[+-]?(?:\d+(?:\.\d+)?(?:ns|us|ms|s|m|h|d|w|y))+$/.test(value)) continue;
    good = value;
    bad = value.slice(0, -unit.length) + units[unit];
  } else continue;
  // Share a cause for the same setting documented in equivalent component blocks.
  const group = sha(kind + "\n" + parts.at(-1) + "\n" + meaning.replace(/\s+/g, " ").toLowerCase()).slice(0, 16);
  candidates.set(fieldPath, {path: fieldPath, kind, good, bad, section, group});
}

function sample(field: Candidate, bad: boolean) {
  return lokiFixture(example.toString(), [field], new Set(bad ? [field.path] : []));
}

const plan = [...candidates.values()].sort((a, b) => a.path.localeCompare(b.path, "en"));
assert(plan.length >= 300, "Documentation parser must find the supported scalar options");
const passed: Candidate[] = [], excluded: Record<string, string> = {};
const messages: Record<string, string> = {};
const resume = process.argv.find(argument => argument.startsWith("--resume="))?.slice("--resume=".length);
if (resume) {
  const previous = JSON.parse(await fs.readFile(resume, "utf8")) as {
    source: typeof expected;
    pairs: Record<string, {before: string; after: string; message: string; field: Candidate}>;
  };
  assert.deepEqual(previous.source, expected);
  for (const field of plan) {
    const prior = previous.pairs[field.path];
    if (prior?.before !== sha(sample(field, true)) || prior.after !== sha(sample(field, false)) ||
        prior.field.kind !== field.kind || !prior.message) continue;
    messages[field.path] = prior.message;
    passed.push(field);
  }
}
const alreadyChecked = new Set(passed.map(field => field.path));
const remaining = plan.filter(field => !alreadyChecked.has(field.path));
const files = Array.from({length: 8}, (_, i) => path.join(scratch, "probe-" + i + ".yaml"));
let cursor = 0;
console.log(remaining.length, "documented Loki settings to check;", passed.length, "matching verified pairs");
await Promise.all(files.map(async file => {
  while (cursor < remaining.length) {
    const field = remaining[cursor++];
    try {
      await fs.writeFile(file, sample(field, false));
      await run(file);
    } catch (err) {
      if ((err as {code?: unknown}).code !== 1) throw err;
      excluded[field.path] = "corrected setting did not satisfy native validation";
      continue;
    }
    await fs.writeFile(file, sample(field, true));
    try {
      await run(file);
      excluded[field.path] = "native validation accepts this spelling";
    } catch (err) {
      const {code, stderr} = err as {code?: number; stderr?: string};
      if (code !== 1) throw err;
      const reason = stderr?.split(/\r?\n/).find(line => /\b(?:unknown unit|invalid duration|cannot unmarshal)\b/i.test(line));
      if (!reason || !/\bline \d+\b/.test(reason) && field.kind !== "duration") {
        excluded[field.path] = "no confirmed decoder rejection for the tested field";
        continue;
      }
      messages[field.path] = reason.trim();
      passed.push(field);
    }
  }
}));
const verified = passed.sort((a, b) => a.path.localeCompare(b.path, "en"));
const output = JSON.stringify(verified, null, 2) + "\n";
const pairs = Object.fromEntries(verified.map(field => [field.path, {
  before: sha(sample(field, true)), after: sha(sample(field, false)), message: messages[field.path], field,
}]));
await fs.writeFile(path.join(scratch, "checkpoint.json"), JSON.stringify({source:expected, pairs}, null, 2));
const inventory = "src/shared/loki-options.json";
if (process.argv.includes("--generate")) {
  await fs.writeFile(inventory, output);
  const registry = "scripts/diagnostics/stage-causes.json";
  const groups = JSON.parse(await fs.readFile(registry, "utf8")) as Record<string, string[]>;
  for (const key of Object.keys(groups)) if (key.startsWith("loki-config-")) delete groups[key];
  for (const field of verified)
    (groups["loki-config-" + field.group] ??= []).push("loki-config/" + field.path);
  await fs.writeFile(registry, JSON.stringify(groups, null, 2) + "\n");
} else assert.equal(await fs.readFile(inventory, "utf8"), output, "Reproduce the checked Loki catalog");
await fs.writeFile(path.join(scratch, "results.json"), JSON.stringify({messages, excluded}, null, 2));
const receipt = path.join(scratch, "evidence.json");
const hashes = Object.fromEntries(await Promise.all(inputs.map(async file => [file, sha(await fs.readFile(file))])));
const checked = Object.fromEntries(verified.map(({path, good, bad}) => [path, {good, bad, message:messages[path]}]));
await fs.writeFile(receipt, JSON.stringify({version, distribution:expected.binary, hashes, checked}, null, 2));
await fs.mkdir(".sreda/diagnostic-audit", {recursive:true});
await fs.rename(receipt, ".sreda/diagnostic-audit/loki-native.json");
console.log(verified.length, "native pairs,", new Set(verified.map(field => field.group)).size, "distinct settings");
