import type { ClangIssue } from "./cpp-class-fix";

export function cDeclarationFix(uri:string,lines:string[],issue:ClangIssue) {
  if (issue.source !== "clang") return;
  const {line,character}=issue.range.start, row=lines[line];
  if (!row || /^\s*#/.test(row) || /\\\s*$/.test(lines[line-1] ?? "")) return;
  const tail=row.slice(character), left=row.slice(0,character);
  function edit(start:number,end:number,text:string,en:string,ru:string) {
    const range={start:{line,character:start},end:{line,character:end}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,sredaPreview:row.slice(0,start)+text+row.slice(end),
      edit:{changes:{[uri]:[{range,newText:text}]}}};
  }
  if (issue.code==="assoc_compatible_types" || issue.code==="duplicate_default_assoc") {
    const separator=/,\s*$/.exec(left), association=/^(?:default|[A-Za-z_]\w*)\s*:\s*(?:[-+]?\d+[uUlL]*|[A-Za-z_]\w*)\s*(?=[,)])/.exec(tail);
    if (!separator || !association) return;
    return issue.code==="duplicate_default_assoc" ?
      edit(separator.index,character+association[0].length,"","Remove the duplicate default association","Убрать повторную ветвь default") :
      edit(separator.index,character+association[0].length,"","Remove the duplicate type association","Убрать ветвь с повторяющимся типом");
  }
  if (issue.code==="-Wc2y-extensions" && /^void\s*:/.test(tail) && /incomplete type 'void' in a '_Generic' association/i.test(issue.message)) {
    const control = /\b_Generic\(\s*([A-Za-z_]\w*)\s*,[^()]*$/.exec(left);
    if (control && lines.slice(0,line).reverse().some(s=>new RegExp("^\\s*void\\s*\\*\\s*"+control[1]+"\\s*(?:=|;)").test(s)))
      return edit(character+4,character+4," *","Match a pointer to void","Сопоставить указатель на void");
  }
  if (issue.code==="atomic_specifier_bad_type") {
    const atomic=/^_Atomic\(\s*(?:(const|volatile)\s+)?([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (!atomic) return;
    if (atomic[1] && /applied to qualified type/i.test(issue.message))
      return edit(character,character+atomic[0].length,atomic[1]+" _Atomic("+atomic[2]+")",
        "Move the qualifier outside _Atomic","Перенести квалификатор перед _Atomic");
    if (!atomic[1] && /applied to atomic type/i.test(issue.message))
      return edit(character,character+atomic[0].length,atomic[2],"Keep the already atomic type","Использовать уже атомарный тип");
  }
  if (issue.code==="-Wunreachable-code-generic-assoc") {
    // Only change a visible association when the whole selection and its alternative default fit on this line.
    const selection=/\b_Generic\(\s*[A-Za-z_]\w*\s*,\s*((?:const\s+|volatile\s+)?(?:int|float|double|char|long|short)(?:\s*\[\s*\d+\s*\])?)\s*:[^():,]+,\s*default\s*:[^():,]+\)/.exec(row);
    if (!selection) return;
    const old=selection[1], start=selection.index+selection[0].indexOf(old,selection[0].indexOf(",")+1);
    if (character<start || character>=start+old.length) return;
    if (/of array type/i.test(issue.message) && old.includes("["))
      return edit(start,start+old.length,old.slice(0,old.indexOf("[")).trimEnd()+" *","Match the decayed array pointer","Сопоставить указатель на элемент массива");
    if (/because it is qualified/i.test(issue.message) && /^(?:const|volatile)\s+/.test(old))
      return edit(start,start+old.length,old.replace(/^(?:const|volatile)\s+/,""),"Match the unqualified controlling value","Сопоставить значение без верхнеуровневого квалификатора");
  }
  const match=[...row.matchAll(/\b(_Alignas|alignas)\(\s*([A-Za-z_]\w*|\d+)\s*\)[ \t]*/g)]
    .find(m=>m.index<=character && character<m.index+m[0].length);
  if (match) {
    const start=match.index, end=start+match[0].length, declaration=row.slice(end), operand=start+match[0].indexOf(match[2],match[1].length);
    if (["alignment_not_power_of_two","alignas_underaligned","aligned_attribute_argument_not_int"].includes(issue.code ?? "")) {
      const scalar=/^(?:const\s+|volatile\s+)*((?:(?:unsigned|signed)\s+)?(?:long long|long double|short|long|int|char|double|float))\s+[A-Za-z_]\w*\s*(?:[=;]|\[)/.exec(declaration);
      if (scalar) return edit(operand,operand+match[2].length,scalar[1],"Use the declared type's alignment","Использовать выравнивание объявленного типа");
    }
    if (issue.code==="alignas_attribute_wrong_decl_type" && /'register' storage class/.test(issue.message)) {
      const storage=/^register[ \t]+/.exec(declaration);
      if (storage) return edit(end,end+storage[0].length,"","Keep alignment and remove register","Сохранить выравнивание и убрать register");
    } else if ((issue.code==="alignas_attribute_wrong_decl_type" || issue.code==="attribute_wrong_decl_type") && /attribute (?:only applies|cannot be applied)/.test(issue.message))
      return edit(start,end,"","Remove alignment from this declaration","Убрать выравнивание из этого объявления");
    if (issue.code==="alignas_mismatch") {
      const values=/different alignment requirement \((\d+) vs (\d+)\)/i.exec(issue.message);
      if (values && values[1]===match[2]) return edit(operand,operand+match[2].length,values[2],
        "Use alignment from the earlier declaration","Применить выравнивание из предыдущего объявления");
    }
  }
  if (issue.code==="alignas_missing_on_definition" && /^\s*(?:int|long|short|char|double|float)\s+$/.test(left)) {
    const variable=/^[A-Za-z_]\w*/.exec(tail)?.[0];
    if (!variable) return;
    const declarations=lines.slice(0,line).map(s=>/^\s*((?:_Alignas|alignas)\(\s*\d+\s*\))\s+extern\s+\w+\s+(\w+)\s*;\s*$/.exec(s))
      .filter(m=>m && m[2]===variable);
    if (declarations.length===1) {
      const pos=left.length-left.trimStart().length;
      return edit(pos,pos,declarations[0]![1]+" ","Use alignment from the earlier declaration","Применить выравнивание из предыдущего объявления");
    }
  }
}
