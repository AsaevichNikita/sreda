import type { ClangIssue } from "./cpp-class-fix";

// Only edit an explicit '= default' declaration. Clang supplies the expected
// class type when replacing a return type or a comparison parameter.
export function cppSpecialMemberFix(uri:string, lines:string[], issue:ClangIssue) {
  const {start} = issue.range, row = lines[start.line];
  if (issue.source !== "clang" || !row || !/=\s*default\s*;/.test(row) ||
      /^\s*#/.test(row) || /\\\s*$/.test(lines[start.line-1] ?? "")) return;
  const left = row.slice(0,start.character), right = row.slice(start.character);
  function replace(from:number, to:number, newText:string, en:string, ru:string) {
    const range = {start:{line:start.line,character:from},end:{line:start.line,character:to}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,sredaPreview:row.slice(0,from)+newText+row.slice(to),
      edit:{changes:{[uri]:[{range,newText}]}}};
  }
  function resultType(expected:string) {
    const type = /(?:^|[;{}:])\s*(?:friend\s+)?(decltype\(auto\)|bool|void|int|short|long|float|double)\s+$/.exec(left);
    if (!type || type[1] === expected) return;
    const from = left.lastIndexOf(type[1]);
    return replace(from,from+type[1].length,expected,"Use return type "+expected,"Указать тип результата "+expected);
  }
  const op = /^operator\s*(<=>|==|!=|=)\s*\(\s*/.exec(right);
  if (op) {
    const afterOpen = start.character+op[0].length;
    const param = /^([A-Za-z_]\w*)(?=\s*(?:[A-Za-z_]\w*\s*)?\))/.exec(row.slice(afterOpen));
    switch (issue.code) {
      case "defaulted_special_member_return_type": {
        const expected = /must return '([A-Za-z_]\w*) &'/i.exec(issue.message);
        if (op[1] === "=" && expected) return resultType(expected[1]+"&");
        break;
      }
      case "defaulted_comparison_return_type_not_bool":
        if ((op[1] === "==" || op[1] === "!=") && /must be 'bool'/.test(issue.message)) return resultType("bool");
        break;
      case "defaulted_comparison_deduced_return_type_not_auto":
        if (op[1] === "<=>" && /must be 'auto'/.test(issue.message)) return resultType("auto");
        break;
      case "defaulted_comparison_param":
      case "defaulted_copy_assign_not_ref": {
        if (!param) return;
        const expected = /expected 'const ([A-Za-z_]\w*) &'/i.exec(issue.message)?.[1];
        const className = issue.code === "defaulted_copy_assign_not_ref" && op[1] === "=" ? param[1] : expected;
        if (!className) return;
        return replace(afterOpen,afterOpen+param[1].length,"const "+className+"&",
          "Accept the source by const reference","Принять источник по константной ссылке");
      }
    }
  }
  if (issue.code !== "-Wdefaulted-function-deleted") return;
  const declaration = /^(?:[A-Za-z_]\w*|operator\s*=)\s*\(\s*/.exec(right);
  if (!declaration) return;
  const offset = start.character+declaration[0].length, tail = row.slice(offset);
  if (/\bmove (?:constructor|assignment operator)\b/i.test(issue.message) && /^const\s+[A-Za-z_]\w*\s*&&\s*\)\s*=\s*default\s*;/.test(tail))
    return replace(offset,offset+/^const\s+/.exec(tail)![0].length,"","Accept a mutable move source","Принять изменяемый источник перемещения");
  if (/copy constructor/i.test(issue.message)) {
    const vol = /^(const\s+)(volatile\s+)[A-Za-z_]\w*\s*&\s*\)\s*=\s*default\s*;/.exec(tail);
    if (vol) return replace(offset+vol[1].length,offset+vol[1].length+vol[2].length,"",
      "Use a non-volatile copy source","Убрать volatile у источника копирования");
    const variadic = /^const\s+[A-Za-z_]\w*\s*&(\s*,\s*\.\.\.)\s*\)\s*=\s*default\s*;/.exec(tail);
    if (variadic) {
      const from = offset+variadic[0].indexOf(variadic[1]);
      return replace(from,from+variadic[1].length,"","Remove the variadic tail","Убрать многоточие из конструктора копирования");
    }
  }
  if (/copy assignment operator/i.test(issue.message) && op?.[1] === "=") {
    const cv = /^const\s+[A-Za-z_]\w*\s*&\s*\)(\s*const)\s*=\s*default\s*;/.exec(tail);
    if (cv) {
      const from = offset+cv[0].indexOf(")")+1;
      return replace(from,from+cv[1].length,"","Allow the assignment to modify its destination","Разрешить присваивание полям получателя");
    }
  }
}
