import rules from "./ninja-rules.json";
import type { Diagnostic, Locale } from "./types";
import type { ManifestEdit } from "./manifest-edit";

export type NinjaCode = keyof typeof rules;
const entries = (Object.keys(rules) as NinjaCode[]).map(code => ({
  code, pattern: new RegExp(rules[code].match),
}));
export const ninjaManual = "https://ninja-build.org/manual.html";
export const ninjaEscapeDiscussion = "https://stackoverflow.com/questions/69789935";
export function ninjaCode(message: string) {
  return entries.find(entry => entry.pattern.test(message))?.code;
}
export function ninjaHelp(code: unknown, locale: Locale) {
  if (typeof code !== "string" || !Object.hasOwn(rules, code)) return;
  return {
    id: "ninja/" + code, title: "Ninja", explanation: rules[code as NinjaCode][locale], action: "",
    documentation: ninjaManual, discussion: code === "bad-escape" ? ninjaEscapeDiscussion : undefined, matched: true,
  };
}
export function savedNinjaEdit(issue: Diagnostic, line: string, stamp?: number) {
  if (issue.source === "Ninja" && stamp !== undefined && issue.buildSourceStamp === stamp && issue.reportedSourceLine === line)
    return issue.ninjaEdit;
}

export function ninjaRepair(code: NinjaCode, row: string, column: number, previous: string, atEnd: boolean): ManifestEdit | undefined {
  const replace = (start: number, end: number, replacement: string, ru: string, en: string) =>
    ({start, end, replacement, ru, en});
  if (/\$$/.test(previous)) return;
  if (code === "bad-escape" && row[column] === "$") {
    const unclosed = /^\$\{([\w.-]+)(?=[: /]|$)/.exec(row.slice(column));
    if (unclosed) {
      const end = column + unclosed[0].length;
      return replace(end, end, "}", "Закрыть имя переменной", "Close variable reference");
    }
    if (row[column+1] !== "{")
      return replace(column, column+1, "$$", "Записать буквальный доллар", "Escape literal dollar");
  }
  if (code === "rule-command-required" && /^\t+command\s*=/.test(row))
    return replace(0, row.match(/^\t+/)![0].length, "  ", "Задать отступ пробелами", "Indent command with spaces");
  if (code === "unexpected-indent" && /^ +[\w.-]+\s*=/.test(row))
    return replace(0, row.length-row.trimStart().length, "", "Убрать отступ верхнего уровня", "Remove top-level indent");
  if (code === "expected-equals" && /^rul\s+[\w.-]+\s*$/.test(row))
    return replace(0, 3, "rule", "Исправить ключевое слово rule", "Correct rule keyword");
  if (code === "binding") {
    const match = /^( +)(commands|descripton|size)(?=\s*=)/.exec(row);
    if (!match) return;
    const key = match[2] === "size" ? "depth" : match[2] === "commands" ? "command" : "description";
    const block = key === "depth" ? /^pool\s/ : /^rule\s/;
    if (block.test(previous))
      return replace(match[1].length, match[0].length, key, "Использовать " + key, "Use " + key);
  }
  if (code === "pool-negative" && /^ +depth\s*=\s*-\d+\s*$/.test(row)) {
    const bad = /-\d+/.exec(row)!;
    return replace(bad.index, bad.index+bad[0].length, "1", "Выполнять по одной задаче", "Run one job at a time");
  }
  if (code === "pool-no-depth" && /^pool [\w.-]+\s*$/.test(row))
    return replace(row.length,row.length,"\n  depth = 1","Ограничить пул одной задачей","Limit this pool to one job");
  if (code === "missing-colon") {
    const match = /^build\s+[\w./-]+(?=\s+phony(?:\s|$))/.exec(row);
    if (match) return replace(match[0].length,match[0].length,":","Вставить двоеточие перед phony","Insert colon before phony");
  }
  if (code === "unexpected-eof" && atEnd && row.length && !row.endsWith("$"))
    return replace(row.length,row.length,"\n","Завершить строку переводом строки","Terminate the final line");
  if (code === "dd-version-required" && /^build\s/.test(row))
    return replace(0,0,"ninja_dyndep_version = 1\n","Объявить формат dyndep 1","Declare dyndep format 1");
  if (code === "dd-rule") {
    const match = /^build\s+[\w./-]+:\s*([\w.-]+)/.exec(row);
    if (match) return replace(match[0].length-match[1].length,match[0].length,"dyndep","Использовать правило dyndep","Use the dyndep rule");
  }
}
