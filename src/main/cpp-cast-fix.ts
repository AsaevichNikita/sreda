import type { ClangIssue } from "./cpp-class-fix";

const numericType = /^(?:(?:unsigned|signed)\s+)?(?:short(?: int)?|long(?: long)?(?: int| double)?|int|float|double|signed|unsigned|char|bool)$/;
const normalized = (type:string)=>type.replace(/\s*([*&])\s*/g,"$1").trim();

export function cppCastFix(uri:string, lines:string[], issue:ClangIssue) {
  if (issue.source !== "clang") return;
  const {line,character} = issue.range.start, source = lines[line];
  if (!source || /^\s*#/.test(source) || /\\\s*$/.test(lines[line-1] ?? "")) return;
  const tail = source.slice(character), message = issue.message;
  function replace(offset:number, length:number, newText:string, en:string, ru:string) {
    const from = character+offset;
    const range = {start:{line,character:from},end:{line,character:from+length}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,
      sredaPreview:source.slice(0,from)+newText+source.slice(from+length),edit:{changes:{[uri]:[{range,newText}]}}};
  }
  if (issue.code === "bad_memptr_lhs" && tail.startsWith(".*") && /but is '[^']+\*'$/i.test(message))
    return replace(0,2,"->*","Apply the member pointer through the object pointer","Применить указатель на член через указатель на объект");
  const cast = /^((?:const|static|dynamic|reinterpret)_cast)\s*<\s*([^<>]+?)\s*>\s*\(/.exec(tail);
  if (!cast) return;
  const [opening,keyword,target] = cast, targetStart = opening.indexOf(target,opening.indexOf("<")+1);
  const argument = /^\s*([A-Za-z_]\w*)\s*\)/.exec(tail.slice(opening.length));
  const fromTo = /cast from '([^']+)' to '([^']+)'/i.exec(message);
  if ((issue.code === "bad_cxx_cast_qualifiers_away" || issue.code === "bad_cxx_cast_generic") && fromTo &&
      normalized(fromTo[2]) === normalized(target) && /^[\w: ]+[*&]$/.test(normalized(target))) {
    // Add only qualifiers lost from this single level of indirection. Multi-level conversions have different rules.
    const from = normalized(fromTo[1]), to = normalized(target);
    const missing = ["const","volatile"].filter(q=>from.split(/[\s*&]+/).includes(q) && !to.split(/[\s*&]+/).includes(q));
    const bare = (s:string)=>s.replace(/\b(?:const|volatile)\b/g,"").trim();
    if (missing.length && /^[\w: ]+[*&]?$/.test(from) && (issue.code === "bad_cxx_cast_qualifiers_away" ||
        keyword === "static_cast" && bare(from) === bare(to))) {
      const qualifier = missing.join(" ");
      return replace(targetStart,0,qualifier+" ","Preserve "+qualifier+" in the cast","Сохранить "+qualifier+" при приведении типа");
    }
  }
  if (issue.code === "bad_dynamic_cast_not_ref_or_ptr" && argument && /^[\w: ]+$/.test(target) &&
      /^\s*(?:==|!=)\s*(?:&|nullptr\b)/.test(tail.slice(opening.length+argument[0].length)))
    return replace(targetStart+target.length,0,"*","Check the dynamic type with a pointer","Проверить динамический тип через указатель");
  const dynamicTypes = issue.code === "bad_dynamic_cast_not_ptr" && /from '([\w: ]+)' to '([^']+)'$/i.exec(message);
  if (dynamicTypes && argument && /\*\s*$/.test(target) && normalized(dynamicTypes[2]) === normalized(target) &&
      !numericType.test(dynamicTypes[1].replace(/\b(?:const|volatile)\b/g,"").trim())) {
    const start = opening.length + argument[0].indexOf(argument[1]);
    return replace(start,0,"&","Pass the object's address","Передать адрес объекта");
  }
  if (issue.code === "bad_reinterpret_cast_overload" && /\(\s*\*\s*\)\s*\(/.test(target))
    return replace(0,keyword.length,"static_cast","Select the overload with static_cast","Выбрать перегрузку через static_cast");
  if (issue.code === "bad_reinterpret_cast_small_int" && lines.some(s=>/^\s*#\s*include\s*<cstdint>/.test(s)))
    return replace(targetStart,target.length,"std::uintptr_t","Use an integer type that can hold a pointer","Использовать целое, вмещающее указатель");
  if (issue.code === "bad_static_cast_pointer_nonpointer" && argument) {
    const types = /from type '([^']+)' to pointer type '([^']+)'/i.exec(message);
    if (types && numericType.test(types[1]) && normalized(types[2]) === types[1]+"*")
      return replace(0,opening.length+argument[0].length,"(&"+argument[1]+")","Take the variable's address","Взять адрес переменной");
  }
  if (issue.code === "bad_cxx_cast_generic" && keyword === "static_cast" && argument && fromTo &&
      numericType.test(target) && normalized(fromTo[1]) === target+"*")
    return replace(0,opening.length+argument[0].length,"(*"+argument[1]+")","Read the pointed-to value","Прочитать значение по указателю");
  if (!numericType.test(target)) return;
  let numeric = issue.code === "bad_cxx_cast_generic" && keyword === "reinterpret_cast" && fromTo && numericType.test(fromTo[1]);
  if (issue.code === "bad_const_cast_dest" && argument) {
    // This diagnostic names only the destination. Check the nearest simple local declaration before suggesting a numeric conversion.
    for (let i=line-1; i>=0; i--) {
      const match = /^\s*(?:const\s+)?([\w ]+?)\s+([A-Za-z_]\w*)\s*(?:=|\{).*;\s*$/.exec(lines[i]);
      if (match?.[2] === argument[1]) { numeric = numericType.test(match[1]); break; }
      if (/[{}]/.test(lines[i]) || lines[i].includes(argument[1])) break;
    }
  }
  if (numeric) return replace(0,keyword.length,"static_cast","Convert the numeric value with static_cast","Преобразовать числовое значение через static_cast");
}
