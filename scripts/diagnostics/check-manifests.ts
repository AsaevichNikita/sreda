// Exercise the same language manager and YAML server used by the editor.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { yamlProbe } from "./yaml-probe";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";

const schemaBytes = await fs.readFile("resources/schemas/kubernetes.json");
const schema = JSON.parse(schemaBytes.toString());
const definitions = schema.definitions;
const root = path.resolve(".sreda/diagnostic-audit");
type Parent = {
  definition: string;
  apiVersion: string;
  kind: string;
  path: (string | number)[];
};
const parents: Parent[] = [],
  seen = new Set<string>();
for (const variant of schema.oneOf) {
  const { apiVersion, kind } = variant.allOf[1].properties;
  parents.push({
    definition: variant.allOf[0].$ref.split("/").pop(),
    apiVersion: apiVersion.const,
    kind: kind.const,
    path: [],
  });
}
// A referenced definition gets one reachable witness regardless of how many resources reuse it.
const witnesses: Parent[] = [];
for (let i = 0; i < parents.length; i++) {
  const parent = parents[i];
  if (seen.has(parent.definition)) continue;
  seen.add(parent.definition);
  witnesses.push(parent);
  for (const [key, field] of Object.entries<any>(
    definitions[parent.definition].properties ?? {},
  )) {
    const ref = field.$ref ?? field.items?.$ref;
    if (ref?.startsWith("#/definitions/"))
      parents.push({
        ...parent,
        definition: ref.slice(14),
        path: [...parent.path, key, ...(field.$ref ? [] : [0])],
      });
  }
}

const { validate, close } = await yamlProbe(root);
function sample(field: any): unknown {
  const real = field.$ref ? definitions[field.$ref.slice(14)] : field;
  const type = [real?.type].flat()[0];
  if (!type) return undefined;
  if (real.enum?.length) return real.enum[0];
  if (type === "object") return {};
  if (type === "array") return [];
  if (type === "integer" || type === "number") return real.minimum ?? 1;
  if (type === "boolean") return true;
  return real.format === "date-time" ? "2020-01-01T00:00:00Z" : "example";
}
const passed = new Map<string, string>(),
  failures = new Map<string, string[]>();
async function check(parent: Parent) {
  const invalid: any = { apiVersion: parent.apiVersion, kind: parent.kind },
    corrected = structuredClone(invalid),
    missing = structuredClone(invalid);
  const locate = (doc: any) => {
    let target = doc;
    parent.path.forEach((key, i) => {
      target[key] ??= typeof parent.path[i + 1] === "number" ? [] : {};
      target = target[key];
    });
    return target;
  };
  const a = locate(invalid),
    b = locate(corrected);
  locate(missing);
  const candidates: { code: string; canonical: string; wording: string }[] = [];
  for (const [name, f] of Object.entries<any>(
    definitions[parent.definition].properties ?? {},
  )) {
    if (["apiVersion", "kind", "metadata"].includes(name)) continue;
    const value = sample(f);
    if (value === undefined || !f.description) continue;
    const types = [f.type ?? definitions[f.$ref?.slice(14)]?.type].flat();
    const wrong = types.includes("boolean")
      ? types.includes("array")
        ? null
        : []
      : false;
    a[name] = wrong;
    b[name] = value;
    candidates.push({
      code:
        "#/definitions/" + parent.definition + "/properties/" + name + "/type",
      canonical:
        parent.definition.replace(/\.v\d+(?:alpha\d+|beta\d+)?\./, ".") +
        "." +
        name,
      wording: JSON.stringify([name, types, f.description.trim()]),
    });
    if (definitions[parent.definition].required?.includes(name))
      candidates.push({
        code: "#/definitions/" + parent.definition + "/required/" + name,
        canonical:
          parent.definition.replace(/\.v\d+(?:alpha\d+|beta\d+)?\./, ".") +
          "." +
          name +
          "/required",
        wording: JSON.stringify(["required", name, f.description.trim()]),
      });
  }
  if (!candidates.length) return;
  const [before, after, omitted] = await Promise.all([
    validate(invalid),
    validate(corrected),
    candidates.some((c) => c.code.includes("/required/"))
      ? validate(missing)
      : Promise.resolve([]),
  ]);
  const explained = new Map(
    [...before, ...omitted]
      .filter(
        (d) =>
          d.reference?.provider === "kubernetes" &&
          diagnosticHelp(d, "ru")?.matched,
      )
      .map((d) => [d.reference.code, d.reference]),
  );
  const remaining = new Set(after.map((d) => d.reference?.code));
  for (const { code, canonical, wording } of candidates) {
    if (!explained.has(code) || remaining.has(code)) {
      failures.set(code, [parent.apiVersion, parent.kind]);
      continue;
    }
    if (!passed.has(canonical)) passed.set(canonical, wording);
  }
}
try {
  // Keep one language server warm while limiting in-flight documents.
  for (let i = 0; i < witnesses.length; i += 4) {
    await Promise.all(witnesses.slice(i, i + 4).map(check));
    if ((i + 4) % 80 === 0) console.log(i + 4, "definitions checked");
  }
  const codes = new Set(passed.values());
  const evidence = {
    scope: "Kubernetes",
    schemaSha256: createHash("sha256").update(schemaBytes).digest("hex"),
    distinctChecks: codes.size,
    matchedFields: passed.size,
    skippedFields: failures.size,
    verified: [...passed].sort(([a], [b]) => a.localeCompare(b)),
    skipped: Object.fromEntries(failures),
  };
  await fs.writeFile(
    path.join(root, "kubernetes.json"),
    JSON.stringify(evidence, null, 2) + "\n",
  );
  console.log(
    "Kubernetes:",
    codes.size,
    "distinct field constraints verified;",
    failures.size,
    "not verified",
  );
} finally {
  close();
}
