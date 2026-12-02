import rules from "./make-rules.json";
import type { Diagnostic } from "./types";
import type { ManifestEdit } from "./manifest-edit";

export type MakeCode = keyof typeof rules;
const manual = "https://www.gnu.org/software/make/manual/html_node/";
const entries = (Object.keys(rules) as MakeCode[]).map(code => ({ code, pattern: new RegExp(rules[code].match, "i") }));
export const makeDocumentation = Object.values(rules).map(rule => manual + rule.section + ".html");
const tabDiscussion = "https://stackoverflow.com/questions/16931770";
export const makeTabDiscussion = tabDiscussion;

export function makeCode(message: string) {
  return entries.find(entry => entry.pattern.test(message))?.code;
}
export function makeHelp(code: unknown, locale: "en" | "ru") {
  if (typeof code !== "string" || !Object.hasOwn(rules, code)) return;
  const rule = rules[code as MakeCode];
  return { id: code === "missing-separator" ? "make-missing-separator" : "make/" + code,
    title: "GNU Make", explanation: rule[locale], action: "", documentation: manual + rule.section + ".html",
    discussion: code === "missing-separator" ? tabDiscussion : undefined, matched: true };
}

export function savedMakeEdit(issue: Diagnostic, line: string, stamp?: number) {
  if (issue.source !== "Make" || stamp === undefined || issue.buildSourceStamp !== stamp ||
      line !== issue.reportedSourceLine) return;
  return issue.makeEdit;
}

export function makeRepair(code: MakeCode, lines: string[], index: number, message: string): ManifestEdit | undefined {
  const row = lines[index];
  if (row === undefined || /\\\s*$/.test(lines[index - 1] ?? "") || /\\\s*$/.test(row)) return;
  const edit = (start: number, end: number, replacement: string, ru: string, en: string) =>
    ({ start, end, replacement, ru, en });
  switch (code) {
    case "static-pattern-required": {
      const m = /^([A-Za-z0-9_. /-]+:)([ \t]*:)(?=[ \t]+\S)/.exec(row);
      if (m) return edit(m[1].length, m[0].length, "", "Объявить обычное правило с зависимостями", "Use an ordinary prerequisite rule");
      break;
    }
    case "mixed-colon": {
      const m = /^([A-Za-z0-9_./-]+)[ \t]*::(?=[ \t]|$)/.exec(row);
      if (m && lines.slice(0,index).some(l => l.startsWith(m[1]+":") && !l.startsWith(m[1]+"::")))
        return edit(m[0].length-2, m[0].length, ":", "Объединить зависимости одноимённых правил", "Merge the prerequisites of the single-colon rules");
      break;
    }
    case "multiple-default-goals": {
      const m = /^([ ]*\.DEFAULT_GOAL[ \t]*:?=[ \t]*)([\w./-]+)([ \t]+[\w./-]+)+(?:[ \t]*(?:#.*)?)$/.exec(row);
      if (m) {
        const end = row.split("#")[0].trimEnd().length;
        return edit(m[1].length, end, m[2], "Выбрать первую цель по умолчанию", "Use the first target as the default goal");
      }
      break;
    }
    case "unclosed-function":
    case "unclosed-substitution": {
      // Limit a one-character insertion to simple assignments. A comment or a continued recipe
      // may change which nested delimiter the author intended to close.
      if (!/^[ ]*[\w.-]+[ \t]*[:?+]?=/.test(row) || /[#\\]/.test(row)) break;
      const at = row.trimEnd().length;
      const stack: string[] = [];
      for (let i = row.indexOf("=") + 1; i < at; i++) {
        const c = row[i];
        if (c === "$" && row[i+1] === "$") return;
        if (c === "(" || c === "{") stack.push(c);
        if (c === ")" || c === "}") {
          if (stack.pop() !== (c === ")" ? "(" : "{")) return;
        }
      }
      if (stack.length === 1 && row.includes("$"+stack[0]))
        return edit(at, at, stack[0] === "(" ? ")" : "}", "Закрыть обращение Make", "Close the make expansion");
      break;
    }
    case "recursive-expansion": {
      const m = /^([ ]*([\w.-]+)[ \t]*)=([ \t]*)\$(?:\(([\w.-]+)\)|\{([\w.-]+)\})/.exec(row);
      if (m && m[2] === (m[4] ?? m[5]) && message.includes("'"+m[2]+"'"))
        return edit(m[1].length, m[1].length+1, ":=", "Вычислить правую часть при присваивании", "Evaluate the right-hand side at assignment time");
      break;
    }
    case "endif-without-if":
    case "else-without-if":
    case "second-else": {
      const m = /^([ ]*)(endif|else)(?=[ \t]*(?:#.*)?$)/.exec(row);
      if (m && m[2] === (code === "endif-without-if" ? "endif" : "else"))
        return edit(m[1].length, m[0].length, "", "Удалить лишнюю директиву "+m[2], "Remove the extra "+m[2]+" directive");
      break;
    }
    case "unterminated-if":
      if (index === lines.length-1 && !row.trim()) {
        let depth = 0;
        for (const l of lines) {
          if (/^[ ]*(?:define|endef)\b/.test(l) || /\\\s*$/.test(l)) return;
          if (/^[ ]*(?:ifeq|ifneq|ifdef|ifndef)\b/.test(l)) depth++;
          if (/^[ ]*endif\b/.test(l)) depth--;
          if (depth < 0) return;
        }
        if (depth === 1) return edit(0,0,"endif\n","Закрыть условие в конце файла","Close the conditional at end of file");
      }
      break;
    case "invalid-ifeq": {
      const m = /^([ ]*(?:ifeq|ifneq)[ \t]+)([\w.-]+)[ \t]+([\w.-]+)(?=[ \t]*(?:#.*)?$)/.exec(row);
      if (m) return edit(m[1].length, m[0].length, "("+m[2]+","+m[3]+")",
        "Сравнить два аргумента в скобках", "Compare the two arguments in parentheses");
      break;
    }
    case "include-missing": {
      const m = /^([ ]*)include[ \t]+([\w./-]+)[ \t]*(?:#.*)?$/.exec(row);
      if (m && message.includes(m[2]+": No such file")) return edit(m[1].length, m[1].length, "-",
        "Сделать подключение файла необязательным", "Make this include optional");
      break;
    }
    case "zero-word":
    case "wordlist-start": {
      const fn = code === "zero-word" ? "word" : "wordlist";
      const pattern = new RegExp("\\$\\("+fn+"[ \\t]+0(?=[ \\t]*,)", "g");
      const occurrences = [...row.split("#")[0].matchAll(pattern)];
      if (occurrences.length === 1) {
        const from = occurrences[0].index + occurrences[0][0].length - 1;
        return edit(from, from+1, "1", "Начать с первого слова списка", "Start at the first word");
      }
      break;
    }
    case "missing-separator":
      if (message.includes("TAB") && /^ {8}\S/.test(row) && !lines.some(l=>l.includes(".RECIPEPREFIX")))
        return edit(0,8,"\t","Начать команду рецепта с табуляции","Indent the recipe with a tab");
  }
}
