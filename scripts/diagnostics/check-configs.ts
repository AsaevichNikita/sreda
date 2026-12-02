import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { yamlProbe } from "./yaml-probe";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { infrastructureProfile } from "../../src/shared/infrastructure";
import { stringify } from "yaml";

import { profiles } from "./config-profiles";
const root = path.resolve(".sreda/diagnostic-audit");
const probe = await yamlProbe(root);
type Part = string | number;
const escape = (s: string) => s.replaceAll("~", "~0").replaceAll("/", "~1");
const output: Record<string, unknown> = {};
const required = process.argv.includes("--required");
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const fixtureSha = hash(
  await fs.readFile("scripts/diagnostics/check-configs.ts"),
);
const resolverSha = hash(await fs.readFile("src/main/schema-diagnostics.ts"));
const profilesSha = hash(
  await fs.readFile("scripts/diagnostics/config-profiles.ts"),
);
const probeSha = hash(await fs.readFile("scripts/diagnostics/yaml-probe.ts"));
async function checkProfile(
  scope: string,
  profile: string,
  file: string,
  seed: any,
) {
  const bytes = await fs.readFile("resources/schemas/" + profile + ".json"),
    schema = JSON.parse(bytes.toString());
  const visited = new Set<string>(),
    signatures = new Set<string>(),
    verified = new Map<string, string>();
  const pairs: Record<string, { before: string; after: string; url: string }> =
    {};
  const queue = [{ node: schema, pointer: "#", parts: [] as Part[] }];
  const batches: {
    parts: Part[];
    fields: {
      name: string;
      good: unknown;
      types: string[];
      signature: string;
      code: string;
    }[];
  }[] = [];
  for (let n = 0; n < queue.length; n++) {
    const { node, pointer, parts } = queue[n];
    if (!node || typeof node !== "object" || visited.has(pointer)) continue;
    visited.add(pointer);
    if (node.$ref?.startsWith("#/")) {
      const resolved = node.$ref
        .slice(2)
        .split("/")
        .reduce(
          (s: any, k: string) =>
            s?.[k.replaceAll("~1", "/").replaceAll("~0", "~")],
          schema,
        );
      if (resolved) queue.push({ node: resolved, pointer: node.$ref, parts });
    }
    const fields = [];
    for (const [name, child] of Object.entries<any>(node.properties ?? {})) {
      const code = pointer + "/properties/" + escape(name);
      queue.push({ node: child, pointer: code, parts: [...parts, name] });
      if (["apiVersion", "kind"].includes(name) && scope === "Argo CD")
        continue;
      const types = [child.type].flat().filter(Boolean);
      if (!types.length) continue;
      if (required && !node.required?.includes(name)) continue;
      const type = types.find((t) => t !== "null") ?? "null";
      const good =
        child.const ??
        child.enum?.[0] ??
        child.default ??
        (
          {
            boolean: true,
            string: "example",
            number: 1,
            integer: 1,
            array: [],
            object: {},
            null: null,
          } as Record<string, unknown>
        )[type];
      const signature = JSON.stringify([
        ...(required ? ["required"] : []),
        name,
        types,
        child.description ?? child.markdownDescription ?? "",
      ]);
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      fields.push({
        name,
        good,
        types,
        signature,
        code: required ? pointer + "/required/" + escape(name) : code + "/type",
      });
    }
    if (fields.length) batches.push({ parts, fields });
    if (node.items && !Array.isArray(node.items))
      queue.push({
        node: node.items,
        pointer: pointer + "/items",
        parts: [...parts, 0],
      });
    for (const key of ["allOf", "anyOf", "oneOf"])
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
      const name = ["web", "build", "sample", "x-sample", "TEST"].find(
        (s) =>
          new RegExp(pattern).test(s) &&
          !Object.hasOwn(node.properties ?? {}, s),
      );
      if (name)
        queue.push({
          node: child,
          pointer: pointer + "/patternProperties/" + escape(pattern),
          parts: [...parts, name],
        });
    }
    if (typeof node.additionalProperties === "object")
      queue.push({
        node: node.additionalProperties,
        pointer: pointer + "/additionalProperties",
        parts: [...parts, "sample"],
      });
  }
  const check = async ({ parts, fields }: (typeof batches)[number]) => {
    function make(bad: boolean) {
      const doc = structuredClone(seed);
      let parent = doc;
      parts.forEach((key, i) => {
        if (!parent[key] || typeof parent[key] !== "object")
          parent[key] = typeof parts[i + 1] === "number" ? [] : {};
        parent = parent[key];
      });
      for (const { name, types, good } of fields) {
        if (required) {
          if (bad) delete parent[name];
          else parent[name] = good;
          continue;
        }
        const choices: [string, unknown][] = [
          ["boolean", false],
          ["array", []],
          ["object", {}],
          ["string", "wrong"],
          ["null", null],
        ];
        const wrong = choices.find(([type]) => !types.includes(type));
        if (wrong) parent[name] = bad ? wrong[1] : good;
      }
      return doc;
    }
    const rejected = make(true),
      corrected = make(false);
    if (
      required &&
      [rejected, corrected].some(
        (doc) => infrastructureProfile(file, stringify(doc)) !== profile,
      )
    )
      return;
    const [before, after] = await Promise.all([
      probe.validate(rejected, file),
      probe.validate(corrected, file),
    ]);
    const good = new Set(after.map((d) => d.reference?.code));
    for (const issue of before) {
      const ref = issue.reference;
      const field =
        ref?.provider === profile && fields.find((f) => f.code === ref.code);
      if (field && !good.has(ref.code) && diagnosticHelp(issue)?.matched) {
        verified.set(ref.code, field.signature);
        if (required && ref.requiredField)
          pairs[ref.code] = {
            before: hash(stringify(rejected)),
            after: hash(stringify(corrected)),
            url: ref.url,
          };
      }
    }
  };
  for (let i = 0; i < batches.length; i += 3)
    await Promise.all(batches.slice(i, i + 3).map(check));
  output[profile] = {
    scope,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    candidates: signatures.size,
    verified: Object.fromEntries(verified),
    ...(required && { fixtureSha, resolverSha, profilesSha, probeSha, pairs }),
  };
  console.log(
    profile,
    verified.size,
    "of",
    signatures.size,
    "field constraints confirmed",
  );
}
try {
  for (const [scope, profile, file, seed] of profiles)
    await checkProfile(scope, profile, file, seed);
  await fs.writeFile(
    path.join(root, required ? "configs-required.json" : "configs.json"),
    JSON.stringify(output, null, 2) + "\n",
  );
} finally {
  probe.close();
}
