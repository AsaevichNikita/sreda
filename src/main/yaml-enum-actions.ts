import { fileURLToPath } from "node:url";
import { isScalar, parseDocument } from "yaml";
import { schemaReferences } from "./schema-diagnostics";

type ScalarValue = string | number | boolean | null;
type Position = { line: number; character: number };
const point = (p: Position) => p.line + ":" + p.character;

export function yamlValue(value: ScalarValue, original: string) {
  if (typeof value !== "string") return JSON.stringify(value);
  if (original.startsWith("'")) return "'" + value.replaceAll("'", "''") + "'";
  // Quoting also preserves string types with YAML 1.1 readers such as CI tooling.
  if (
    !original.startsWith('"') &&
    /^[a-z_][\w./-]*$/i.test(value) &&
    !/^(?:false|true|null|yes|no|on|off|y|n)$/i.test(value)
  )
    return value;
  return JSON.stringify(value);
}

export function nearest(text: string, values: ScalarValue[]) {
  const typo = text.toLowerCase();
  if (!typo || typo.length > 48 || values.length > 128) return;
  let distance = Infinity,
    candidate: string | undefined;
  for (const value of values) {
    if (typeof value !== "string" || value.length > 48) continue;
    let row = Array.from({ length: typo.length + 1 }, (_, i) => i);
    for (const c of value.toLowerCase()) {
      const next = [row[0] + 1];
      for (let j = 1; j < row.length; j++)
        next.push(
          Math.min(
            row[j] + 1,
            next[j - 1] + 1,
            row[j - 1] + Number(c !== typo[j - 1]),
          ),
        );
      row = next;
    }
    const cost = row[typo.length];
    if (cost < distance) {
      distance = cost;
      candidate = value;
    } else if (cost === distance) candidate = undefined;
  }
  return distance <= (typo.length > 5 ? 2 : 1) ? candidate : undefined;
}

export function yamlSchemaActions(
  uri: string,
  text: string,
  diagnostics: any[],
  actions: any[],
) {
  const fields = schemaReferences(fileURLToPath(uri), text, diagnostics);
  if (!fields.size) return actions;
  const lines = text.split(/\r?\n/);
  const choices = new Map<string, {value: ScalarValue; action: any}[]>();
  for (const [diagnostic, ref] of fields) {
    const { start, end } = diagnostic.range;
    if (!end || start.line !== end.line) continue;
    const original = lines[start.line]?.slice(start.character, end.character);
    if (!original) continue;
    const key = point(start) + "/" + point(end);
    if (choices.has(key)) continue;
    const add = (name: string, value: ScalarValue, newText: string, preferred: boolean) => {
      const label = name + " = " + newText;
      const action = {
        title: "Set " + label,
        sredaTitle: { ru: "Установить " + label, en: "Set " + label },
        sredaPreview: newText,
        kind: "quickfix",
        isPreferred: preferred,
        edit: { changes: { [uri]: [{ range: { start, end }, newText }] } },
      };
      const group = choices.get(key) ?? [];
      group.push({value,action});
      choices.set(key,group);
    };
    if (ref.scalarReplacement !== undefined && ref.fieldType) {
      const replacement = parseDocument(ref.scalarReplacement, { logLevel: "silent" });
      if (!replacement.errors.length && isScalar(replacement.contents))
        add(ref.fieldType.name, replacement.contents.value as ScalarValue, ref.scalarReplacement, true);
      continue;
    }
    if (!ref.enumField) continue;
    const doc = parseDocument(original, { logLevel: "silent" });
    if (
      doc.errors.length ||
      !isScalar(doc.contents) ||
      doc.contents.anchor || doc.contents.tag ||
      doc.contents.range?.[0] !== 0 || doc.contents.range[1] !== original.length
    )
      continue;
    const { name, values } = ref.enumField,
      preferred = nearest(String(doc.contents.value), values);
    for (const value of new Set(values))
      add(name, value, yamlValue(value, original), preferred !== undefined && value === preferred);
  }
  const native = actions.filter((action) => {
    const edits = action.edit?.changes?.[uri];
    if (
      !edits ||
      edits.length !== 1 ||
      Object.keys(action.edit.changes).length !== 1 ||
      action.edit.documentChanges?.length || action.command || action.disabled
    ) return true;
    const edit = edits[0];
    const known = choices.get(point(edit.range.start) + "/" + point(edit.range.end));
    if (!known) return true;
    const proposed = parseDocument(edit.newText, { logLevel: "silent" });
    if (proposed.errors.length || !isScalar(proposed.contents)) return true;
    const value = proposed.contents.value;
    // The YAML server's enum actions use the replacement as their title.
    // Their scalar can have the wrong type when an enum expects a string.
    return action.title !== edit.newText && !known.some(item => item.value === value);
  });
  return [...native,...[...choices.values()].flatMap(group => group.map(item => item.action))];
}
