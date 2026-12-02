import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ClangIssue } from "./cpp-class-fix";

interface ConstantIssue extends ClangIssue {
  relatedInformation?: {message:string;location:{uri:string;range:ClangIssue["range"]}}[];
}

const evaluationCodes = new Set(["constexpr_var_requires_const_init","static_assert_expression_is_not_constant","invalid_consteval_call"]);
export function cppConstantFix(uri:string, lines:string[], issue:ConstantIssue) {
  if (issue.source !== "clang") return;
  const {line:row,character:at} = issue.range.start, source = lines[row];
  const editable = (i:number)=>!!lines[i] && !/^\s*#/.test(lines[i]) && !/\\\s*$/.test(lines[i-1] ?? "");
  if (!editable(row)) return;
  function change(i:number, from:number, to:number, text:string, en:string, ru:string) {
    const range={start:{line:i,character:from},end:{line:i,character:to}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,sredaPreview:lines[i].slice(0,from)+text+lines[i].slice(to),
      edit:{changes:{[uri]:[{range,newText:text}]}}};
  }
  const left = source.slice(0,at), right = source.slice(at);
  if (issue.code === "invalid_decl_spec_combination" && /^consteval\b/.test(right)) {
    const keyword = /\bconstexpr\s+$/.exec(left);
    if (keyword) return change(row,keyword.index,at,"","Keep the immediate function consteval","Оставить немедленную функцию consteval");
  }
  if (issue.code === "invalid_constexpr" && /function parameter cannot be constexpr/i.test(issue.message)) {
    const keyword = /^constexpr\s+/.exec(right);
    if (keyword) return change(row,at,at+keyword[0].length,"","Remove constexpr from the parameter","Убрать constexpr у параметра");
  }
  if (issue.code === "constexpr_virtual_base") {
    const keyword = /\bconstexpr\s+$/.exec(left);
    if (keyword) return change(row,keyword.index,at,"","Use a runtime constructor","Вычислять конструктор во время исполнения");
  }
  if (!evaluationCodes.has(issue.code ?? "")) return;
  const notes = issue.relatedInformation ?? [];
  for (const note of notes) {
    const position = note.location?.range?.start;
    if (!position || !editable(position.line)) continue;
    try {
      if (path.relative(fileURLToPath(uri),fileURLToPath(note.location.uri))) continue;
    } catch { continue; }
    const i = position.line, offset = position.character, tail = lines[i].slice(offset);
    if (/read of dereferenced one-past-the-end pointer/i.test(note.message)) {
      const access = /^[A-Za-z_]\w*\s*\[\s*([1-9]\d*)\s*\](?=\s*[,;)]|\s*$)/.exec(tail);
      if (access && Number.isSafeInteger(Number(access[1]))) {
        const from = offset+access[0].lastIndexOf(access[1]);
        return change(i,from,from+access[1].length,String(Number(access[1])-1),
          "Read the last element instead","Прочитать последний элемент массива");
      }
    }
    const member = /read of member '(\w+)' of union with active member '(\w+)'/i.exec(note.message);
    if (member) {
      const access = /^[A-Za-z_]\w*\s*\.\s*([A-Za-z_]\w*)\b/.exec(tail);
      if (access && access[1] === member[1]) {
        const from = offset+access[0].length-access[1].length;
        return change(i,from,from+member[1].length,member[2],"Read the active union member",
          "Прочитать активное поле объединения");
      }
    }
  }
  if (issue.code === "constexpr_var_requires_const_init" && /^\s*constexpr\s+auto\s+$/.test(left) &&
      notes.some(note=>/^(?:non-constexpr function|read of (?:non-const variable|volatile-qualified type))/i.test(note.message))) {
    const from = left.indexOf("constexpr");
    return change(row,from,from+9,"const","Evaluate the initializer at runtime","Вычислить начальное значение во время исполнения");
  }
}
