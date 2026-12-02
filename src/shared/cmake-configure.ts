import targetRules from "./cmake-configure-rules.json";
import importRules from "./cmake-import-rules.json";
import findRules from "./cmake-find-rules.json";
import probeRules from "./cmake-probe-rules.json";
import genexRules from "./cmake-genex-rules.json";
import installRules from "./cmake-install-rules.json";
import { genexCode } from "./cmake-genex";
import { cmakeIndexWithSuffix } from "./cmake-policies";
import type { Diagnostic } from "./types";
import type { ManifestEdit } from "./manifest-edit";

const rules = {...targetRules,...importRules,...findRules,...probeRules,...genexRules,...installRules};
const matchers = Object.entries({...installRules,...probeRules,...targetRules,...importRules}).map(([code, rule]) => ({
  code, command: new RegExp("^(?:" + rule.command + ")$", "i"), details: new RegExp(rule.match, "i"),
}));

export function cmakeConfigureCode(header: string, details: string) {
  const location = /^CMake Error(?: at .+?:\d+(?: \(([\w]+)\))?| in .+?)?:(.*)$/i.exec(header);
  if (!location) return;
  const command = location[1] ?? "";
  // Keep the CMP0121 code so the editor can offer the documented leading index.
  if (command === "list" && !location[2].trim() && /^list index: \S+ is not a valid index\b/.test(details) &&
      cmakeIndexWithSuffix(details)) return;
  const body = (location[2] + " " + details).trim().replace(/\s+/g, " ");
  return genexCode(body,command) ?? matchers.find(rule => rule.command.test(command) && rule.details.test(body))?.code;
}

export function cmakeConfigureHelp(code: unknown, locale: "ru" | "en") {
  if (typeof code !== "string" || !Object.hasOwn(rules, code)) return;
  const rule = rules[code as keyof typeof rules];
  const id = code === "target-source-missing" || code === "missing-target-sources" ? "cmake-sources" : "cmake-configure/" + code;
  return { id, title: rule.title[locale === "ru" ? 0 : 1],
    explanation: rule[locale], action: "", documentation: rule.url,
    discussion: "discussion" in rule ? rule.discussion : undefined, matched: true };
}

export const configureDocumentation = Object.values(rules).flatMap(rule =>
  "discussion" in rule ? [rule.url, rule.discussion] : [rule.url]);

export function cmakeConfigureEdit(issue: Diagnostic, line: string, stamp?: number): ManifestEdit | undefined {
  const change = issue.cmakeReplacement;
  if (issue.source !== "CMake" || !change || stamp === undefined ||
      stamp !== issue.buildSourceStamp || line !== issue.reportedSourceLine) return;
  const start = issue.column - 1, end = start + change.from.length;
  if (start < 0 || line.slice(start, end) !== change.from) return;
  return { start, end, replacement: change.to, ru: "Заменить «" + change.from + "» на «" + change.to + "»",
    en: "Replace '" + change.from + "' with '" + change.to + "'" };
}
