interface ArrayIssue {
  code?: string; source?: string; message: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}

export function cArrayFix(uri: string, lines: string[], issue: ArrayIssue) {
  const { start, end } = issue.range, row = lines[start.line];
  if (issue.source !== "clang" || !row || start.line !== end.line || start.character >= end.character ||
      end.character > row.length || /^\s*#/.test(row) || /\\\s*$/.test(lines[start.line - 1] ?? "")) return;
  const left = row.slice(0, start.character), token = row.slice(start.character, end.character), right = row.slice(end.character);
  function edit(from: number, to: number, value: string, en: string, ru: string) {
    const range = { start: { line: start.line, character: from }, end: { line: start.line, character: to } };
    return { title: en, sredaTitle: { en, ru }, kind: "quickfix", isPreferred: true,
      sredaPreview: row.slice(0, from) + value + row.slice(to), edit: { changes: { [uri]: [{ range, newText: value }] } } };
  }
  const inBrackets = /\[\s*$/.test(left) && /^\s*\]/.test(right);
  switch (issue.code) {
    case "decl_negative_array_size":
      if (inBrackets && /^-[1-9]\d{0,7}$/.test(token))
        return edit(start.character, end.character, token.slice(1), "Use the positive array bound", "Сделать размер массива положительным");
      break;
    case "array_size_non_int":
    case "typecheck_converted_constant_expression_disallowed":
      if (inBrackets && /^(?:[1-9]\d{0,7})\.\d+$/.test(token) &&
          (issue.code === "array_size_non_int" || /to '(?:__size_t|std::size_t|unsigned [^']+)'/.test(issue.message)))
        return edit(start.character, end.character, token.split(".")[0], "Use the integer part as the array bound", "Использовать целую часть как размер массива");
      break;
    case "typecheck_subscript_not_integer": {
      const n = /^(\s*)((?:0|[1-9]\d{0,7}))\.\d+(?=\s*\])/.exec(right);
      if (token === "[" && n) return edit(end.character + n[1].length, end.character + n[0].length, n[2],
        "Use the integer part as the array index", "Использовать целую часть как индекс");
      break;
    }
    case "-Wexcess-initializers":
    case "excess_initializers": {
      // Only a single, flat initializer of integer literals. A nested brace belongs to a different aggregate.
      const m = /\b\w+\[\s*([1-9]\d*)\s*\]\s*=\s*\{\s*(?:-?\d+\s*,\s*)+$/.exec(left);
      if (m && /^\d+$/.test(token) && /^(?:\s*,\s*-?\d+)*\s*,?\s*\}\s*;/.test(right) && /array initializer/i.test(issue.message)) {
        const from = m.index + m[0].indexOf(m[1], m[0].indexOf("["));
        return edit(from, from + m[1].length, "", "Infer the array bound from the initializer", "Вывести размер массива по начальным значениям");
      }
      break;
    }
    case "bitfield_has_negative_width":
    case "bitfield_has_zero_width": {
      const m = /^(\s*:\s*)(-?[0-9]+)(?=\s*;)/.exec(right);
      if (!m || !/^[A-Za-z_]\w*$/.test(token)) break;
      const from = end.character + m[1].length;
      if (issue.code === "bitfield_has_negative_width" && /^-[1-9]\d?$/.test(m[2]))
        return edit(from, from + m[2].length, m[2].slice(1), "Use the positive bit-field width", "Сделать ширину битового поля положительной");
      if (issue.code === "bitfield_has_zero_width" && m[2] === "0")
        return edit(from, from + 1, "1", "Give the named bit-field one bit", "Выделить один бит для именованного поля");
      break;
    }
    case "not_integral_type_bitfield": {
      const m = /(?:^|[;{])\s*(double|float)([ \t]+)$/.exec(left);
      if (m && /^\s*:\s*[1-9]\d*\s*;/.test(right))
        return edit(start.character - m[2].length - m[1].length, start.character - m[2].length,
          "unsigned", "Store the bit-field as unsigned int", "Хранить битовое поле как unsigned int");
      break;
    }
    case "array_designator_negative":
      if (/=\s*\{\s*\[\s*$/.test(left) && /^-[1-9]\d*$/.test(token) && /^\s*\]\s*=\s*-?\d+\s*\}\s*;/.test(right))
        return edit(start.character, end.character, "0", "Initialize element zero", "Инициализировать элемент с индексом 0");
      break;
    case "array_designator_too_large": {
      const m = /\b\w+\[\s*(\d+)\s*\]\s*=\s*\{\s*\[\s*$/.exec(left);
      if (m && /^(?:0|[1-9]\d{0,6})$/.test(token) && /^\s*\]\s*=/.test(right) && Number(token) >= Number(m[1])) {
        const from = m.index + m[0].indexOf(m[1], m[0].indexOf("["));
        return edit(from, from + m[1].length, String(Number(token) + 1),
          "Extend the array to include this index", "Увеличить массив до указанного индекса включительно");
      }
    }
  }
}
