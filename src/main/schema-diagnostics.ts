import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { isMap, isScalar, isSeq, parseAllDocuments, type Node } from "yaml";
import { infrastructureProfile } from "../shared/infrastructure";
import {
  schemaDocumentation,
  type DiagnosticReference,
} from "../shared/diagnostic-help";
import { schemaFile } from "./infrastructure";

export type Schema = {
  $ref?: string;
  description?: string;
  markdownDescription?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  patternProperties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  oneOf?: Schema[];
  anyOf?: Schema[];
  allOf?: Schema[];
  const?: unknown;
  enum?: unknown[];
  format?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  title?: string;
  required?: string[];
  default?: unknown;
};
type Field = { schema: Schema; pointer: string; definition?: string };
type PathPart = string | number;
const cache = new Map<string, Schema>();
const escape = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
const own = <T>(
  record: Record<string, T> | undefined,
  key: string,
): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

export function dereference(root: Schema, ref: string): Schema | undefined {
  if (!ref.startsWith("#/")) return;
  let current: any = root;
  for (const encoded of ref.slice(2).split("/")) {
    current = own(current, encoded.replaceAll("~1", "/").replaceAll("~0", "~"));
    if (!current) return;
  }
  return current;
}

export function schemaSnapshot(file: string): Schema {
  let schema = cache.get(file);
  if (!schema) {
    schema = JSON.parse(fs.readFileSync(file, "utf8")) as Schema;
    cache.set(file, schema);
  }
  return schema;
}

function atOffset(
  node: Node | null,
  offset: number,
  parts: PathPart[],
): PathPart[] | undefined {
  if (!node?.range || offset < node.range[0] || offset >= node.range[1]) return;
  if (isMap(node)) {
    for (const pair of node.items) {
      if (!isScalar(pair.key) || typeof pair.key.value !== "string") continue;
      if (
        pair.key.range &&
        offset >= pair.key.range[0] &&
        offset < pair.key.range[1]
      )
        return [...parts, pair.key.value];
      const child = atOffset(pair.value as Node, offset, [
        ...parts,
        pair.key.value,
      ]);
      if (child) return child;
    }
  } else if (isSeq(node)) {
    for (let i = 0; i < node.items.length; i++) {
      const child = atOffset(node.items[i] as Node, offset, [...parts, i]);
      if (child) return child;
    }
  }
  return parts;
}

function fields(
  root: Schema,
  field: Field,
  path: PathPart[],
  depth = 0,
  enumLookup = false,
): Field[] {
  if (depth > 80) return [];
  const { schema, pointer } = field;
  const next = (s: Schema, p: string, parts: PathPart[]) =>
    fields(root, { schema: s, pointer: p }, parts, depth + 1, enumLookup);
  if (schema.$ref) {
    const resolved = dereference(root, schema.$ref);
    if (!resolved) return [];
    // Keep the field-specific description where several fields share a scalar type.
    if (!path.length && (resolved.type || (enumLookup && resolved.enum)))
      return [
        {
          schema: {
            ...resolved,
            description: schema.description ?? resolved.description,
          },
          pointer,
          definition: schema.$ref,
        },
      ];
    return next(resolved, schema.$ref, path);
  }
  const [head, ...tail] = path;
  if (!path.length && (schema.type || (enumLookup && schema.enum)))
    return [field];
  if (typeof head === "number" && schema.items)
    return next(schema.items, pointer + "/items", tail);
  if (typeof head === "string") {
    const property = own(schema.properties, head);
    if (property)
      return next(property, pointer + "/properties/" + escape(head), tail);
    const patterns = Object.entries(schema.patternProperties ?? {}).filter(
      ([regex]) => new RegExp(regex).test(head),
    );
    if (patterns.length)
      return patterns.flatMap(([key, s]) =>
        next(s, pointer + "/patternProperties/" + escape(key), tail),
      );
    if (typeof schema.additionalProperties === "object")
      return next(
        schema.additionalProperties,
        pointer + "/additionalProperties",
        tail,
      );
  }
  return (["allOf", "oneOf", "anyOf"] as const).flatMap((keyword) =>
    (schema[keyword] ?? []).flatMap((s, i) =>
      next(s, pointer + "/" + keyword + "/" + i, path),
    ),
  );
}

type Issue = {
  message: string;
  range: {
    start: { line: number; character: number };
    end?: { line: number; character: number };
  };
  data?: { schemaUri?: string[]; values?: unknown[] };
};

type SchemaReference = DiagnosticReference & { scalarReplacement?: string };
const integerSpelling = /^(?:0|-?[1-9]\d*)$/;
const booleanSpelling = /^(?:false|true)$/;

function scalarReplacement(field: Schema, value: unknown, original: string, port: boolean) {
  let replacement: string, converted: string | number | boolean;
  if (field.type === "integer" && typeof value === "string" && integerSpelling.test(value)) {
    converted = Number(value);
    if (!Number.isSafeInteger(converted) || port && (converted < 1 || converted > 65535) ||
        field.format && field.format !== "int32" && field.format !== "int64" ||
        field.format === "int32" && (converted < -2147483648 || converted > 2147483647) ||
        field.minimum !== undefined && (converted < field.minimum || field.exclusiveMinimum === true && converted === field.minimum) ||
        field.maximum !== undefined && (converted > field.maximum || field.exclusiveMaximum === true && converted === field.maximum) ||
        typeof field.exclusiveMinimum === "number" && converted <= field.exclusiveMinimum ||
        typeof field.exclusiveMaximum === "number" && converted >= field.exclusiveMaximum ||
        field.multipleOf !== undefined && converted % field.multipleOf !== 0) return;
    replacement = value;
  } else if (field.type === "boolean" && typeof value === "string" && booleanSpelling.test(value)) {
    converted = value === "true";
    replacement = value;
  } else if (field.type === "string" && !field.format &&
      (typeof value === "boolean" && booleanSpelling.test(original) ||
       typeof value === "number" && Number.isSafeInteger(value) && integerSpelling.test(original))) {
    converted = original;
    if (field.pattern && !new RegExp(field.pattern).test(converted) ||
        field.minLength !== undefined && converted.length < field.minLength ||
        field.maxLength !== undefined && converted.length > field.maxLength) return;
    replacement = JSON.stringify(converted);
  } else return;
  if (field.const !== undefined && field.const !== converted || field.enum && !field.enum.includes(converted)) return;
  return replacement;
}

const supported =
  /^(?:Incorrect type\.|Missing property "[^"]+"\.|Value is not accepted\.)/i;
const displayPath = (parts: PathPart[]) =>
  parts
    .map((part, i) =>
      typeof part === "number" ? "[" + part + "]" : (i ? "." : "") + part,
    )
    .join("");

export function schemaReferences(
  file: string,
  text: string,
  issues: Issue[],
): Map<Issue, SchemaReference> {
  const found = new Map<Issue, SchemaReference>();
  if (!issues.some((issue) => supported.test(issue.message))) return found;
  const profile = infrastructureProfile(file, text);
  const documentation = profile && schemaDocumentation(profile);
  if (!profile || !documentation) return found;
  const local = schemaFile(profile),
    uri = pathToFileURL(local).href;
  // User-selected schemas can override our bundled profile.
  const relevant = issues.filter(
    (issue) =>
      supported.test(issue.message) && issue.data?.schemaUri?.includes(uri),
  );
  if (!relevant.length) return found;
  const schema = schemaSnapshot(local);
  const docs = parseAllDocuments(text, { logLevel: "silent" }),
    starts = [0];
  for (let i = 0; i < text.length; i++)
    if (text[i] === "\n") starts.push(i + 1);
  for (const issue of relevant) {
    const position = issue.range.start,
      offset = starts[position.line] + position.character;
    const doc = docs.find(
      (d) => d.range && offset >= d.range[0] && offset < d.range[1],
    );
    if (!doc || doc.errors.length || !doc.contents) continue;
    const parts = atOffset(doc.contents, offset, []);
    if (!parts) continue;
    let start: Field = { schema, pointer: "#" };
    if (profile === "kubernetes") {
      const kind = doc.get("kind"),
        version = doc.get("apiVersion");
      const ref = schema.oneOf?.find((variant) => {
        const tags = variant.allOf?.[1]?.properties;
        return (
          tags?.kind?.const === kind && tags?.apiVersion?.const === version
        );
      })?.allOf?.[0]?.$ref;
      const definition = ref && dereference(schema, ref);
      if (!ref || !definition) continue;
      start = { schema: definition, pointer: ref };
    }
    const missing = /^Missing property "([^"]+)"\./i.exec(issue.message)?.[1];
    if (missing) {
      const hits: DiagnosticReference[] = [];
      // The YAML server anchors at the owning key or the first character of the mapping.
      for (const location of [
        parts,
        ...(parts.length ? [parts.slice(0, -1)] : []),
      ]) {
        const map = doc.getIn(location, true);
        if (!isMap(map) || map.has(missing)) continue;
        for (const parent of fields(schema, start, location)) {
          const property = own(parent.schema.properties, missing);
          if (!property || !parent.schema.required?.includes(missing)) continue;
          hits.push({
            provider: profile,
            code:
              (parent.definition ?? parent.pointer) +
              "/required/" +
              escape(missing),
            summary: property.description ?? "",
            url: documentation,
            requiredField: displayPath([...location, missing]),
          });
        }
      }
      if (hits.length === 1) found.set(issue, hits[0]);
      continue;
    }
    const enumLookup = /^Value is not accepted\./i.test(issue.message);
    const matches = fields(schema, start, parts, 0, enumLookup);
    if (enumLookup) {
      const values = issue.data?.values;
      if (
        !values?.length ||
        !values.every(
          (v): v is string | number | boolean | null =>
            v === null ||
            typeof v === "string" ||
            typeof v === "number" ||
            typeof v === "boolean",
        )
      )
        continue;
      const enums = matches.filter(
        (f) =>
          f.schema.enum?.length === values.length &&
          values.every((value) => f.schema.enum!.includes(value)),
      );
      const scalar = doc.getIn(parts, true);
      const end = issue.range.end;
      if (
        enums.length !== 1 ||
        !isScalar(scalar) ||
        !scalar.range ||
        scalar.range[0] !== offset ||
        !end ||
        scalar.range[1] !== starts[end.line] + end.character ||
        values.some((v) => v === scalar.value)
      )
        continue;
      const { schema: field, pointer, definition } = enums[0],
        name = displayPath(parts);
      let url = documentation;
      if (
        profile === "compose" &&
        pointer.endsWith("/container_spec/properties/cgroup")
      )
        url = "https://docs.docker.com/reference/compose-file/services/#cgroup";
      if (
        profile === "gitlab-ci" &&
        (pointer === "#/definitions/when" ||
          definition === "#/definitions/when")
      )
        url = "https://docs.gitlab.com/ci/yaml/#when";
      if (profile === "chart" && pointer === "#/properties/type")
        url = "https://helm.sh/docs/topics/charts/#chart-types";
      if (profile === "chart" && name.startsWith("annotations.artifacthub.io/"))
        url = "https://artifacthub.io/docs/topics/annotations/helm/";
      found.set(issue, {
        provider: profile,
        code: pointer + "/enum",
        summary: field.description ?? "",
        url,
        enumField: { name, values },
      });
      continue;
    }
    if (matches.length !== 1) continue;
    const { schema: field, pointer, definition } = matches[0];
    const types = Array.isArray(field.type)
      ? field.type
      : field.type
        ? [field.type]
        : [];
    const namedType =
      types.length === 1 &&
      types[0] === "object" &&
      [definition?.split("/").pop(), field.title].some(
        (type) => type && issue.message.includes('"' + type + '"'),
      );
    if (
      !namedType &&
      (!types.length ||
        !types.every((type) =>
          new RegExp("\\b" + type + "\\b", "i").test(issue.message),
        ))
    )
      continue;
    const name = displayPath(parts);
    const scalar = doc.getIn(parts, true), end = issue.range.end;
    const scalarEnd = end && starts[end.line] + end.character;
    const plainScalar = isScalar(scalar) && !scalar.anchor && !scalar.tag && scalar.range && end?.line === position.line &&
      scalar.range[0] === offset && scalar.range[1] === scalarEnd;
    const port = profile === "kubernetes" && /(?:^|\.)(?:containerPort|hostPort)$/.test(name);
    const replacement = plainScalar ? scalarReplacement(field, scalar.value, text.slice(offset, scalarEnd), port) : undefined;
    found.set(issue, {
      provider: profile,
      code: pointer + "/type",
      summary: field.description ?? "",
      url: documentation,
      fieldType: { name, types },
      scalarReplacement: replacement,
    });
  }
  return found;
}
