import {isMap, isScalar, LineCounter, parseDocument, type Node} from "yaml";
import {infrastructureProfile} from "../shared/infrastructure";
import {lokiHelp, lokiOptions, lokiSource, type LokiOption} from "../shared/loki-help";

const booleans = /^(?:true|false|y(?:es)?|n(?:o)?|on|off)$/i;
const booleanTypos = new Map([["ture", "true"], ["flase", "false"]]);
const durations = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:ns|[uµμ]s|ms|s|m|h|d|w|y)(?:(?:\d+(?:\.\d*)?|\.\d+)(?:ns|[uµμ]s|ms|s|m|h|d|w|y))*$/u;
const durationUnits = new Map([["hr", "h"], ["min", "m"], ["sec", "s"], ["msec", "ms"], ["days", "d"], ["weeks", "w"], ["yrs", "y"]]);
const numeric = /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const templated = /\$\{|\{\{|<%/;

function durationRepair(text: string, sample: string) {
  const suffix = /([A-Za-z]+)$/.exec(text)?.[1];
  const unit = suffix && durationUnits.get(suffix);
  if (!unit) return;
  if (/^[dwy]$/.test(unit) && !/[dwy]/.test(sample)) return;
  const corrected = text.slice(0, -suffix.length) + unit;
  if (durations.test(corrected)) return corrected;
}

function interpret(option: LokiOption, node: Node, original: string) {
  if (!isScalar(node) || typeof node.value !== "string" || node.tag || templated.test(node.value)) return;
  const value = node.value;
  const quote = original.startsWith("'") ? "'" : original.startsWith('"') ? '"' : "";
  const simple = !node.anchor && original === quote + value + quote;
  if (option.kind === "boolean") {
    if (booleans.test(value)) return;
    return {replacement: simple ? booleanTypos.get(value.toLowerCase()) : undefined};
  }
  if (option.kind === "number") {
    const plainNumber = numeric.test(value) && Number.isFinite(Number(value));
    const safeInteger = Number.isSafeInteger(Number(value)) && /^[+-]?\d+$/.test(value);
    const documentedDecimal = /[.eE]/.test(option.good);
    return {replacement: simple && quote && plainNumber && (safeInteger || documentedDecimal || value === option.good)
      ? value : undefined};
  }
  if (value === "0" || durations.test(value)) return;
  const replacement = simple ? durationRepair(value, option.good) : undefined;
  return {replacement: replacement && quote + replacement + quote};
}

export function lokiIssues(file: string, text: string) {
  const issues: {code: string; message: string; source: string; severity: number;
    range: {start: {line: number; character: number}; end: {line: number; character: number}};
    replacement?: string}[] = [];
  if (text.length > 1_000_000 || infrastructureProfile(file, text) !== "loki") return issues;
  const lines = new LineCounter();
  const doc = parseDocument(text, {lineCounter: lines, logLevel: "silent"});
  if (doc.errors.length || !isMap(doc.contents)) return issues;
  const pos = (offset: number) => {
    const {line, col} = lines.linePos(offset);
    return {line: line - 1, character: col - 1};
  };
  function inspect(node: Node, parent: string, depth: number) {
    if (!isMap(node) || node.tag || depth > 30) return;
    for (const {key, value} of node.items) {
      if (!isScalar(key) || typeof key.value !== "string" || !/^[a-z0-9_-]+$/i.test(key.value)) continue;
      const child = value as Node | null;
      if (!child?.range) continue;
      const code = parent ? parent + "." + key.value : key.value;
      const option = lokiOptions.get(code);
      if (option) {
        const [start, end] = child.range;
        const issue = interpret(option, child, text.slice(start, end));
        if (issue) issues.push({code, ...issue, source: lokiSource, severity: 1,
          range: {start: pos(start), end: pos(end)}, message: lokiHelp(code, "en")!.explanation});
      } else inspect(child, code, depth + 1);
    }
  }
  inspect(doc.contents, "", 0);
  return issues;
}

export function lokiMarkers(file: string, doc: {text: string}) {
  return lokiIssues(file, doc.text).map(({replacement, ...marker}) => marker);
}

export function lokiActions(uri: string, file: string, doc: {text: string; version: number}, start: number, end: number) {
  return lokiIssues(file, doc.text).flatMap(({range, replacement}) => {
    if (replacement === undefined || range.start.line > end || range.end.line < start) return [];
    const title = "Use " + replacement;
    return [{title, sredaTitle: {ru: "Записать " + replacement, en: title}, kind: "quickfix",
      edit: {documentChanges: [{textDocument: {uri, version: doc.version}, edits: [{range, newText: replacement}]}]}}];
  });
}
