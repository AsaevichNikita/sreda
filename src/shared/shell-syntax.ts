import rules from "./shell-syntax-rules.json";
import commandRules from "./shell-command-rules.json";
import type { Locale } from "./types";
import { manifestFix } from "./manifest-edit";

const byCode = new Map(Object.entries({...rules,...commandRules}).flatMap(([id,rule]) => rule.codes.map(code => [code,{id,...rule}] as const)));
export function shellSyntaxHelp(code: unknown, locale: Locale) {
  const key = String(code), rule = byCode.get(key);
  if (rule) return {id:"shell/"+rule.id, title:key, explanation:rule[locale], action:"",
    documentation:"https://www.shellcheck.net/wiki/"+key, matched:true};
}

interface Change {
  find: RegExp;
  replacement: (token: string) => string;
  ru: string;
  en: string;
}
const keywordSeparator: Change = {
  find:/\b(?:then|else|do);/g, replacement:token=>token.slice(0,-1),
  ru:"Убрать точку с запятой после ключевого слова", en:"Remove semicolon after block keyword",
};
const shebang: Change = {
  find:/^(?:!#|!(?=\/)|#(?=\/)|[ \t]+#!|#[ \t]+!)/g, replacement:()=>"#!",
  ru:"Исправить начало строки интерпретатора", en:"Correct the shebang prefix",
};
const changes: Record<string,Change> = {
  SC2104:{find:/^(?:[ \t]*)(?:break|continue)(?=[ \t]*(?:#|$))/g,replacement:token=>token.replace(/\w+$/,"return"),ru:"Выйти из функции через return",en:"Leave the function with return"},
  SC2162:{find:/\bread(?=[ \t])/g,replacement:()=>"read -r",ru:"Сохранить обратные косые черты при чтении",en:"Preserve backslashes while reading"},
  SC2184:{find:/(?<=\bunset[ \t]+)[a-zA-Z_]\w*\[(?:[a-zA-Z_]\w*|\d+)\](?=[ \t;]|$)/g,replacement:token=>"'"+token+"'",ru:"Заключить имя элемента в кавычки",en:"Quote the array element name"},
  SC2316:{find:/\blocal[ \t]+readonly(?=[ \t]+[a-zA-Z_])/g,replacement:()=>"local -r",ru:"Объявить локальную переменную только для чтения",en:"Declare a read-only local variable"},
  SC1037:{find:/\$\d{2,}/g,replacement:token=>"$"+"{"+token.slice(1)+"}",ru:"Заключить номер аргумента в скобки",en:"Brace the positional parameter"},
  SC1045:{find:/&;/g,replacement:()=>"&",ru:"Оставить оператор фонового запуска",en:"Keep the background operator"},
  SC1051:keywordSeparator, SC1053:keywordSeparator, SC1059:keywordSeparator,
  SC1084:shebang, SC1104:shebang, SC1113:shebang, SC1114:shebang, SC1115:shebang,
  SC1086:{find:/\bfor[ \t]+\$[A-Za-z_]\w*/g,replacement:token=>token.replace("$",""),ru:"Использовать имя переменной цикла",en:"Use the loop variable name"},
  SC1100:{find:/[–—−]/gu,replacement:()=>"-",ru:"Заменить на дефис ASCII",en:"Use an ASCII hyphen"},
  SC1101:{find:/\\[ \t]+$/g,replacement:()=>"\\",ru:"Удалить пробелы после обратной косой черты",en:"Remove spaces after the continuation"},
  SC1138:{find:/\bfor[ \t]+\([ \t]+\(/g,replacement:token=>token.replace(/\([ \t]+\(/,"(("),ru:"Соединить скобки заголовка цикла",en:"Join arithmetic loop parentheses"},
};
export function shellSyntaxActions(uri: string, text: string, issues: {source?:string;code?:unknown;range:{start:{line:number;character:number}}}[]) {
  const lines = text.split(/\r?\n/);
  return issues.flatMap(issue => {
    if (issue.source?.toLowerCase() !== "shellcheck") return [];
    const code = String(issue.code), change = Object.hasOwn(changes,code) ? changes[code] : undefined;
    const {line,character} = issue.range.start, row = lines[line];
    if (!change || row === undefined || (change === shebang && line !== 0)) return [];
    const matches = [...row.matchAll(change.find)].filter(m=>character >= m.index!-1 && character <= m.index!+m[0].length+1);
    if (matches.length!==1) return [];
    const match=matches[0], start=match.index!;
    const action=manifestFix({start,end:start+match[0].length,replacement:change.replacement(match[0]),ru:change.ru,en:change.en},row,line+1,uri);
    return action ? [action] : [];
  });
}
