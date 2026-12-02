import { isMap, isScalar, LineCounter, parseAllDocuments } from "yaml";
import type { Diagnostic } from "./types";

// Match the key and rejected value in the current buffer. A build report may refer
// to an older file revision, another YAML document or a resolved placeholder.
export function springPropertyRange(issue: Diagnostic, content: string) {
  if (issue.source !== "Spring Boot" || issue.code !== "property-binding")
    return;
  const key = /^Failed to bind properties under '([\w.-]+)' to /.exec(
    issue.message,
  )?.[1];
  if (!key) return;
  const rejected = /^Value:\s*"([^"\r\n]*)"\s*$/m.exec(
    issue.nativeAdvice?.explanation ?? "",
  )?.[1];
  if (rejected === undefined || rejected.includes("${")) return;
  const lines = content.split(/\r\n|\r|\n/);
  const line = lines[issue.line - 1];
  if (line === undefined) return;
  let start: number | undefined, end: number | undefined;
  if (/\.properties$/i.test(issue.path)) {
    const property = /^[ \t]*([\w.-]+)(?:[ \t]*[:=][ \t]*|[ \t]+)(.*)$/.exec(
      line,
    );
    if (
      !property ||
      property[1] !== key ||
      property[2] !== rejected ||
      /\\/.test(property[2]) ||
      (issue.line > 1 && /(?:^|[^\\])(?:\\\\)*\\$/.test(lines[issue.line - 2]))
    )
      return;
    start = line.length - property[2].length;
    end = line.length;
  } else if (/\.ya?ml$/i.test(issue.path)) {
    const counter = new LineCounter();
    const matches: { start: number; end: number }[] = [];
    const docs = parseAllDocuments(content, {
      lineCounter: counter,
      logLevel: "silent",
    });
    const propertyKey = key;
    function find(node: unknown, prefix: string) {
      if (!isMap(node) || node.anchor || node.tag) return;
      for (const pair of node.items) {
        if (!isScalar(pair.key) || typeof pair.key.value !== "string") continue;
        const name = prefix + pair.key.value;
        if (propertyKey.startsWith(name + ".")) find(pair.value, name + ".");
        if (
          name !== propertyKey ||
          !isScalar(pair.value) ||
          pair.value.anchor ||
          pair.value.tag ||
          String(pair.value.value) !== rejected ||
          !pair.value.range
        )
          continue;
        const [from, to] = pair.value.range;
        const a = counter.linePos(from),
          b = counter.linePos(to);
        if (
          a.line !== issue.line ||
          b.line !== issue.line ||
          !["PLAIN", "QUOTE_DOUBLE", "QUOTE_SINGLE"].includes(
            pair.value.type ?? "",
          )
        )
          continue;
        matches.push({ start: a.col - 1, end: b.col - 1 });
      }
    }
    for (const doc of docs) if (!doc.errors.length) find(doc.contents, "");
    if (matches.length !== 1) return;
    ({ start, end } = matches[0]);
  }
  if (start !== undefined && end !== undefined) return { start, end, rejected };
}
export function springPropertyFix(
  issue: Diagnostic,
  content: string,
  uri: string,
) {
  const ref = issue.reference;
  if (ref?.provider !== "spring-boot" || ref.propertyDefault === undefined)
    return;
  const range = springPropertyRange(issue, content);
  if (!range || range.rejected === ref.propertyDefault) return;
  const { start, end } = range;
  let replacement = ref.propertyDefault;
  if (/\.ya?ml$/i.test(issue.path)) {
    const typedBoolean =
      ref.propertyType === "java.lang.Boolean" &&
      /^(true|false)$/.test(replacement);
    const typedNumber =
      /^java\.lang\.(?:Byte|Short|Integer|Long|Double|Float)$/.test(
        ref.propertyType ?? "",
      ) && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(replacement);
    if (!typedBoolean && !typedNumber)
      replacement = JSON.stringify(replacement);
  }
  const position = (character: number) => ({ line: issue.line - 1, character });
  const version = ref.providerVersion
    ? " · Spring Boot " + ref.providerVersion
    : "";
  const en =
    "Use documented default for " +
    ref.code +
    " (" +
    ref.propertyDefault +
    ")" +
    version;
  return {
    title: en,
    sredaTitle: {
      ru:
        "Подставить значение по умолчанию для " +
        ref.code +
        " (" +
        ref.propertyDefault +
        ")" +
        version,
      en,
    },
    kind: "quickfix",
    sredaPreview: ref.propertyDefault,
    edit: {
      changes: {
        [uri]: [
          {
            range: { start: position(start), end: position(end) },
            newText: replacement,
          },
        ],
      },
    },
  };
}
