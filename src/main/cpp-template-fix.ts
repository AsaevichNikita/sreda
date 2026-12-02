interface Position { line: number; character: number }
interface TemplateIssue {
  source?: string; code?: string; message: string; range: { start: Position; end: Position };
}

// Use clang's token span. Ambiguous source, complex initializers and macros keep the manual example.
export function cppTemplateFix(uri: string, lines: string[], issue: TemplateIssue) {
  const { start, end } = issue.range;
  const line = lines[start.line];
  if (issue.source !== "clang" || !line || end.line !== start.line ||
      start.character < 0 || start.character >= end.character || end.character > line.length ||
      /^\s*#/.test(line) || /\\\s*$/.test(lines[start.line - 1] ?? "")) return;
  const left = line.slice(0, start.character), token = line.slice(start.character, end.character);
  const right = line.slice(end.character);
  function edit(from: number, to: number, newText: string, en: string, ru: string) {
    const range = { start: { line: start.line, character: from }, end: { line: start.line, character: to } };
    return { title: en, sredaTitle: { en, ru }, kind: "quickfix", isPreferred: true,
      sredaPreview: line.slice(0, from) + newText + line.slice(to),
      edit: { changes: { [uri]: [{ range, newText }] } } };
  }
  switch (issue.code) {
    case "template_nontype_parm_rvalue_ref": {
      const hit = /(?:<|,)\s*(?:int|long|short|bool|char)\s*(&&)([ \t]*)$/.exec(left);
      if (hit && /^\w+$/.test(token)) return edit(start.character - hit[2].length - 2, start.character,
        " ", "Use a value parameter", "Передавать параметр шаблона по значению");
      break;
    }
    case "template_param_default_arg_redefinition":
    case "default_arg_in_partial_spec": {
      const match = /(?:class|typename)\s+\w+([ \t]*=[ \t]*)$/.exec(left);
      if (!match || !/^\w+$/.test(token) || !/^\s*[,>]/.test(right)) break;
      const repeated = issue.code === "template_param_default_arg_redefinition";
      return edit(start.character - match[1].length, end.character, "",
        repeated ? "Remove repeated default argument" : "Remove default argument from partial specialization",
        repeated ? "Удалить повторное значение по умолчанию" : "Удалить значение по умолчанию из частичной специализации");
    }
    case "template_param_pack_default_arg": {
      const arg = /^[ \t]*\w+(?=\s*[,>])/.exec(right);
      if (token === "=" && /\b(?:class|typename)\s*\.\.\.\s*\w+\s*$/.test(left) && arg)
        return edit(left.trimEnd().length, end.character + arg[0].length, "",
          "Remove default argument from parameter pack", "Удалить значение по умолчанию из пакета параметров");
      break;
    }
    case "function_template_partial_spec": {
      const args = /^(<\s*(\w+)\s*\*\s*>)\s*\(\s*\2\s*\*/.exec(right);
      if (args && /^\w+$/.test(token)) return edit(end.character, end.character + args[1].length, "",
        "Define a function overload", "Оформить как перегрузку функции");
      break;
    }
    case "fold_operator_mismatch": {
      const first = /(?:^|[^+*\/%&|^<>=!-])([+*\/%&|^-])[ \t]*\.\.\.[ \t]*$/.exec(left);
      if (first && /^[+*\/%&|^-]$/.test(token)) return edit(start.character, end.character, first[1],
        "Use the first operator in both positions", "Использовать первый оператор с обеих сторон свёртки");
      break;
    }
    case "deduction_guide_defines_function": {
      const body = /^\s*\([^(){}]*\)\s*->\s*[\w:]+\s*<[\w:, \t]+>([ \t]*\{[ \t]*\})/.exec(right);
      if (body) return edit(end.character + body[0].length - body[1].length, end.character + body[0].length,
        right.slice(body[0].length).trimStart().startsWith(";") ? "" : ";",
        "Replace empty guide body with a semicolon", "Завершить правило вывода типа точкой с запятой");
      break;
    }
    case "requires_expr_local_parameter_default_argument": {
      const prefix = /\brequires\s*\([^()]*\b\w+([ \t]*=[ \t]*)$/.exec(left);
      const braces = /^\s*\{\s*\}(?=\s*[,)])/.exec(right);
      if (prefix && /^\w+$/.test(token) && (braces || /^\s*[,)]/.test(right)))
        return edit(start.character - prefix[1].length, end.character + (braces?.[0].length ?? 0), "",
          "Remove requires parameter initializer", "Удалить инициализатор параметра requires");
      break;
    }
    case "requires_expr_parameter_list_ellipsis": {
      const comma = /\brequires\s*\([^()]*?([ \t]*,[ \t]*)$/.exec(left);
      if (comma && token === "..." && /^\s*\)/.test(right))
        return edit(start.character - comma[1].length, end.character, "",
          "Remove varargs from requirement", "Удалить многоточие из параметров requires");
      break;
    }
    case "constrained_non_templated_function": {
      const clause = /\)([ \t]+requires[ \t]+)$/.exec(left);
      if (clause && token === "true" && /^\s*[{;]/.test(right))
        return edit(start.character - clause[1].length, end.character, "",
          "Remove redundant requires true", "Удалить избыточное условие requires true");
      break;
    }
    case "destructor_template": {
      const clause = /\btemplate\s*<\s*(?:class|typename)\s+\w+\s*>[ \t]*$/.exec(left);
      if (clause && token === "~" && /^\w+\s*\(\s*\)/.test(right))
        return edit(start.character - clause[0].length, start.character, "",
          "Remove destructor template parameter", "Удалить параметр шаблона деструктора");
      break;
    }
  }
}

/** clangd can insert "auto" against the following identifier, producing e.g. "auton". */
export function spaceConceptPlaceholder(action: any, uri: string, lines: string[], diagnostics: TemplateIssue[]) {
  const changes = action.edit?.changes, edits = changes?.[uri];
  if (action.title !== "insert 'auto'" || !Array.isArray(edits) || edits.length !== 1 ||
      Object.keys(changes).length !== 1 || action.edit.documentChanges) return action;
  const [edit] = edits;
  const start = edit.range?.start, end = edit.range?.end;
  if (edit.newText !== "auto" || !start || !end || start.line !== end.line || start.character !== end.character) return action;
  const line = lines[start.line];
  if (!line || !/^[\p{L}_]/u.test(line.slice(start.character)) ||
      !diagnostics.some(d => d.source === "clang" && d.code === "placeholder_expected_auto_or_decltype_auto" &&
        d.range.end.line === start.line && d.range.end.character < start.character &&
        /^[ \t]+$/.test(line.slice(d.range.end.character, start.character)))) return action;
  return { ...action, edit: { ...action.edit, changes: { [uri]: [{ ...edit, newText: "auto " }] } },
    sredaPreview: line.slice(0, start.character) + "auto " + line.slice(start.character) };
}
