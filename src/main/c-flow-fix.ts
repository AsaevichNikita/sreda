import { flowIndex } from "../shared/c-flow";

interface FlowIssue {
  code?: string; source?: string; message: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}

const codes = new Set(["enum_redeclare_type_mismatch","enum_redeclare_scoped_mismatch","ice_not_integral",
  "undeclared_var_use","init_conversion_failed","typecheck_converted_constant_expression",
  "constexpr_if_condition_expression_is_not_constant","fallthrough_attr_outside_switch"]);

export function cFlowFix(uri: string, lines: string[], d: FlowIssue) {
  if (d.source !== "clang" || !codes.has(d.code ?? "")) return;
  const {start,end} = d.range, row = lines[start.line];
  if (!row || start.line !== end.line || start.character < 0 || start.character >= end.character ||
      row.length < end.character || /^\s*#/.test(row) || /\\\s*$/.test(lines[start.line-1] ?? "")) return;
  const left = row.slice(0,start.character), token = row.slice(start.character,end.character), right = row.slice(end.character);
  function edit(from: number, to: number, replacement: string, en: string, ru: string) {
    const range = { start:{line:start.line,character:from},end:{line:start.line,character:to} };
    return { title:en, sredaTitle:{en,ru}, kind:"quickfix", isPreferred:true,
      sredaPreview:row.slice(0,from)+replacement+row.slice(to),
      edit:{ changes:{[uri]:[{range,newText:replacement}]} } };
  }
  if (d.code === "enum_redeclare_scoped_mismatch" && /\benum[ \t]+$/.test(left) &&
      /^[A-Za-z_]\w*$/.test(token) && d.message === "Enumeration previously declared as scoped")
    return edit(start.character,start.character,"class ","Restore scoped enum declaration","Объявить перечисление как enum class");
  if (d.code === "enum_redeclare_type_mismatch") {
    const types = /different underlying type '([^']+)' \(was '([^']+)'\)/.exec(d.message);
    const base = /^(\s*:\s*)((?:(?:signed|unsigned)[ \t]+)?(?:long long|long|short|int|char|bool)|unsigned|signed)(?=\s*[{;])/.exec(right);
    if (types && base && /^enum\s+(?:(?:class|struct)\s+)?$/.test(left.trimStart()) &&
        /^(?:(?:unsigned|signed) )?(?:long long|long|short|int|char|bool)$/.test(types[2])) {
      const from = end.character+base[1].length;
      return edit(from,from+base[2].length,types[2],"Match the previous enum underlying type","Восстановить базовый тип из предыдущего объявления");
    }
    return;
  }
  if (d.code === "constexpr_if_condition_expression_is_not_constant") {
    const m = /\bif([ \t]+constexpr)([ \t]*\([ \t]*)$/.exec(left);
    if (m) return edit(start.character-m[1].length-m[2].length,start.character-m[2].length,"",
      "Evaluate the condition at runtime","Проверять условие при выполнении");
    return;
  }
  if (d.code === "fallthrough_attr_outside_switch") {
    const a = /\[\[[ \t]*$/.exec(left), b = /^[ \t]*\]\][ \t]*;/.exec(right);
    if (token === "fallthrough" && a && b) return edit(start.character-a[0].length,end.character+b[0].length,"",
      "Remove the misplaced fallthrough statement","Удалить оператор fallthrough вне switch");
    return;
  }
  const {enums,lineStarts,masked} = flowIndex(lines.join("\n")), at = lineStarts[start.line]+start.character;
  if (d.code === "ice_not_integral" && /^(?:0|[1-9]\d{0,8})\.0+$/.test(token) &&
      enums.some(e=>e.definition && e.nameOffset<at && at<e.end))
    return edit(start.character,end.character,token.split(".")[0],"Use an integer literal","Использовать целочисленный литерал");
  // Resolve a simple global enumerator only when the spelling is unambiguous in the current buffer.
  const visible = enums.filter(e=>!e.conditional && e.scoped && e.definition && e.end <= at);
  const global = (at: number) => {
    const prefix = masked.slice(0,at);
    return (prefix.match(/\{/g)?.length ?? 0) === (prefix.match(/\}/g)?.length ?? 0);
  };
  function namedValue(type: string | undefined, literal: string) {
    const defs = visible.filter(e => e.name === type);
    if (defs.length !== 1 || !global(defs[0].start)) return;
    // Reject unknown values as well as duplicate values, including implicit aliases.
    const members = defs[0].members.map(m => ({ name:m.name,
      value:/^\s*=\s*(0|[1-9]\d*)\s*[,}]/.exec(masked.slice(m.offset+m.name.length))?.[1] }));
    const matches = members.filter(m => m.value === literal);
    if (matches.length === 1 && members.every(m => m.value !== undefined)) return type + "::" + matches[0].name;
  }
  if (d.code === "undeclared_var_use" && d.message === "Use of undeclared identifier '"+token+"'" &&
      !/(?:\.|->|::)\s*$/.test(left)) {
    const owners = visible.filter(e=>e.members.some(m=>m.name===token));
    if (owners.length===1 && global(owners[0].start)) return edit(start.character,start.character,owners[0].name+"::",
      "Qualify the enumerator","Добавить имя перечисления перед элементом");
  }
  if (d.code === "init_conversion_failed") {
    const types = /variable of type '([^']+)' with an? rvalue of type '([^']+)'/.exec(d.message);
    if (!types || !/^[A-Za-z_]\w*$/.test(token)) return;
    if (types[1]==="int") {
      const init = /^([ \t]*=[ \t]*)([A-Za-z_]\w*)::([A-Za-z_]\w*)(?=\s*;)/.exec(right);
      if (init && init[2]===types[2] && visible.some(e=>e.name===init[2] && e.members.some(m=>m.name===init[3]))) {
        const from = end.character+init[1].length;
        return edit(from,end.character+init[0].length,"static_cast<int>("+init[2]+"::"+init[3]+")",
          "Convert the enumerator to int","Явно преобразовать элемент перечисления в int");
      }
    }
    const init = /^([ \t]*=[ \t]*)(0|[1-9]\d{0,8})(?=\s*;)/.exec(right);
    const member = types[2] === "int" && init && namedValue(types[1],init[2]);
    if (member && init) return edit(end.character+init[1].length,end.character+init[0].length,member,
      "Use the matching scoped enumerator","Подставить элемент перечисления с этим значением");
  }
  if (d.code === "typecheck_converted_constant_expression" && /\bcase\s+$/.test(left) && /^(0|[1-9]\d*)$/.test(token)) {
    const member = namedValue(/convertible to '(\w+)'/.exec(d.message)?.[1], token);
    if (member) return edit(start.character,end.character,member,
      "Use the matching scoped enumerator","Подставить элемент перечисления с этим значением");
  }
}
