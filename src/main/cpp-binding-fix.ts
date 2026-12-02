import type { ClangIssue } from "./cpp-class-fix";

/** Clang publishes the opening bracket as the location for these binding errors. */
export function cppBindingFix(uri:string, lines:string[], issue:ClangIssue) {
  if (issue.source !== "clang" || !String(issue.code).startsWith("decomp_decl_")) return;
  const start = issue.range.start, row = lines[start.line], at = start.character;
  if (!row || row[at] !== "[" || /^\s*#/.test(row) || /\\\s*$/.test(lines[start.line-1] ?? "")) return;
  const list = /^\[\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*\]/.exec(row.slice(at));
  if (!list) return;
  const prefix = row.slice(0,at), end = at+list[0].length;
  function edit(from:number, to:number, text:string, en:string, ru:string) {
    const range = {start:{line:start.line,character:from},end:{line:start.line,character:to}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,sredaPreview:row.slice(0,from)+text+row.slice(to),
      edit:{changes:{[uri]:[{range,newText:text}]}}};
  }
  if (issue.code === "decomp_decl_type") {
    const pointer = /\bauto\s*(\*)\s*$/.exec(prefix);
    if (pointer) return edit(prefix.lastIndexOf("*"),at,"","Remove the pointer declarator","Убрать звёздочку перед списком имён");
    const type = /^(\s*(?:const\s+)?)(bool|char|short|int|long|float|double)\s+$/.exec(prefix);
    if (type) return edit(type[1].length,type[1].length+type[2].length,"auto","Deduce the binding type with auto","Вывести тип с помощью auto");
  }
  if (issue.code === "decomp_decl_parens" && /\bauto\s*(?:&&?)?\s*\(\s*$/.test(prefix)) {
    const close = /^\s*\)/.exec(row.slice(end));
    if (close) return edit(prefix.lastIndexOf("("),end+close[0].length,list[0],"Remove the binding parentheses",
      "Убрать круглые скобки вокруг списка имён");
  }
  const names = list[1].split(",").map(name=>name.trim());
  if (issue.code === "decomp_decl_unbindable_type" && names.length === 1 && /\bauto\s*$/.test(prefix) &&
      /non-class, non-array type/.test(issue.message))
    return edit(at,end,names[0],"Use an ordinary variable","Сохранить значение в обычную переменную");
  if (issue.code !== "decomp_decl_wrong_number_bindings") return;
  const count = /\bbinds? to (\d+) elements?, but (?:only )?(\d+) names?\b/i.exec(issue.message);
  if (!count || Number(count[2]) !== names.length) return;
  const size = Number(count[1]);
  if (!size || Math.abs(size-names.length) > 4) return;
  if (size > names.length) {
    const identifiers = new Set((lines.join("\n")).match(/[A-Za-z_]\w*/g) ?? []);
    const added:string[] = [];
    for (let n=names.length+1; added.length<size-names.length; n++) {
      if (!identifiers.has("element"+n)) added.push("element"+n);
    }
    return edit(end-1,end-1,", "+added.join(", "),"Name the remaining elements","Добавить имена для остальных элементов");
  }
  const removed = names.slice(size);
  if (new Set(names).size !== names.length || removed.some(name => {
    const pattern = new RegExp("\\b"+name+"\\b");
    return lines.some((line,i)=>pattern.test(i===start.line ? prefix+line.slice(end) : line));
  })) return;
  const commas = [...list[0].matchAll(/,/g)];
  const comma = commas[size-1];
  if (comma) return edit(at+comma.index!,end-1,"","Remove unused excess names","Убрать лишние неиспользуемые имена");
}
