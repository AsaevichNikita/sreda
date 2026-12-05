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
  "x-kubernetes-preserve-unknown-fields"?: boolean;
};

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

function variants(root: Schema, node: Schema, seen = new Set<Schema>()): Schema[] {
  if (!node || typeof node !== "object" || Array.isArray(node) || seen.has(node)) return [];
  seen.add(node);
  const resolved = typeof node.$ref === "string" && dereference(root, node.$ref);
  return [
    node,
    ...(resolved ? variants(root, resolved, seen) : []),
    ...[node.allOf, node.oneOf, node.anyOf].flatMap(branches =>
      Array.isArray(branches) ? branches.flatMap(branch => variants(root, branch, seen)) : [],
    ),
  ];
}

export function schemasAt(root: Schema, schema: Schema, path: (string | number)[]) {
  let definitions = [schema];
  for (const part of path) {
    definitions = [...new Set(definitions.flatMap(definition =>
      variants(root, definition).flatMap(node => {
        if (typeof part === "number") return node.items ? [node.items] : [];
        if (node.properties && Object.hasOwn(node.properties, part)) return [node.properties[part]];
        const patterns = Object.entries(node.patternProperties ?? {})
          .filter(([pattern]) => {
            try { return new RegExp(pattern).test(part); }
            catch { return false; }
          }).map(([, value]) => value);
        if (patterns.length) return patterns;
        return typeof node.additionalProperties === "object" ? [node.additionalProperties] : [];
      }),
    ))];
    if (!definitions.length) break;
  }
  return definitions.flatMap(node => variants(root, node));
}
