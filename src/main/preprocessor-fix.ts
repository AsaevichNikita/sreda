interface Issue {
  source?: string;
  code?: string;
  message: string;
  range: { start: { line: number; character: number } };
}

interface Repair {
  code: string;
  message?: string;
  pattern: RegExp;
  replacement: string;
  ru: string;
  en: string;
}

// Match a complete directive. Keep replacements deliberately narrower than the examples in Help.
const repairs: Repair[] = [
  { code: "pp_expects_filename", pattern: /^(#\s*include\s+)([\w./-]+\.[\w]+)$/, replacement: '$1"$2"',
    ru: "Заключить имя заголовка в кавычки", en: "Quote the header name" },
  { code: "pp_expects_filename", pattern: /^(#\s*(?:if|elif)\s+__has_include\s*\(\s*)([\w./-]+\.[\w]+)(\s*\))$/, replacement: '$1"$2"$3',
    ru: "Заключить имя заголовка в кавычки", en: "Quote the header name" },
  { code: "expected", message: "Expected '>'", pattern: /^(#\s*include\s*<[\w./-]+)$/, replacement: "$1>",
    ru: "Закрыть имя заголовка знаком >", en: "Close the header name with >" },
  { code: "-Winvalid-pp-token", message: "Missing terminating '\"' character", pattern: /^(#\s*include\s*"[\w./-]+)$/, replacement: '$1"',
    ru: "Закрыть кавычки в имени заголовка", en: "Close the quote in the header name" },
  { code: "pp_invalid_directive", pattern: /^(#\s*)(?:incldue|inlcude|includ)(\s+(?:"[\w./-]+"|<[\w./-]+>))$/, replacement: "$1include$2",
    ru: "Исправить написание #include", en: "Correct the spelling of #include" },
  { code: "pp_expected_comma_in_arg_list", pattern: /^(#\s*define\s+[A-Za-z_]\w*\(\s*[A-Za-z_]\w*)([ \t]+[A-Za-z_]\w*\s*\).*)$/, replacement: "$1,$2",
    ru: "Разделить параметры макроса запятой", en: "Separate the macro parameters with a comma" },
  { code: "pp_expected_ident_in_arg_list", pattern: /^(#\s*define\s+[A-Za-z_]\w*\(\s*[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*,(\s*\).*)$/, replacement: "$1$2",
    ru: "Убрать запятую после последнего параметра", en: "Remove the trailing parameter comma" },
  { code: "pp_expected_after", message: "after 'defined'", pattern: /^(#\s*(?:if|elif)\s+!?\s*defined\s*\(\s*[A-Za-z_]\w*)$/, replacement: "$1)",
    ru: "Закрыть скобку после имени макроса", en: "Close the parenthesis after the macro name" },
  { code: "pp_expected_rparen", pattern: /^(#\s*(?:if|elif)\s+\(\s*\w+(?:\s*(?:[-+*/%]|&&|\|\||[<>]=?|==|!=)\s*\w+)*)$/, replacement: "$1)",
    ru: "Закрыть скобку в условии", en: "Close the conditional expression" },
  { code: "pp_expected_eol", pattern: /^(#\s*(?:if|elif)\s+\w+)\s*\)$/, replacement: "$1",
    ru: "Удалить лишнюю закрывающую скобку", en: "Remove the unmatched closing parenthesis" },
  { code: "pp_expr_bad_token_binop", pattern: /^(#\s*(?:if|elif)\s+\w+\s*)=(\s*\w+)$/, replacement: "$1==$2",
    ru: "Сравнить значения с помощью ==", en: "Compare the operands with ==" },
  { code: "pp_line_invalid_filename", pattern: /^(#\s*line\s+[1-9]\d*\s+)([\w./-]+)$/, replacement: '$1"$2"',
    ru: "Заключить имя файла в кавычки", en: "Quote the source filename" },
  { code: "pp_missing_lparen_in_vaopt_use", pattern: /^(#\s*define\s+[A-Za-z_]\w*\(\s*\.\.\.\s*\)\s+__VA_OPT__)\s+(\d+)$/, replacement: "$1($2)",
    ru: "Заключить аргумент __VA_OPT__ в скобки", en: "Parenthesize the __VA_OPT__ operand" },
];

export function preprocessorFix(uri: string, lines: string[], issue: Issue) {
  if (issue.source !== "clang" || !issue.code) return;
  const { line, character } = issue.range.start;
  const candidates = repairs.filter(rule => rule.code === issue.code &&
    (!rule.message || issue.message.includes(rule.message)));
  if (!candidates.length) return;
  for (const row of character === 0 ? [line - 1, line] : [line]) {
    const original = lines[row];
    if (!original || /\\\s*$/.test(lines[row - 1] ?? "") || /\\\s*$/.test(original)) continue;
    const directive = original.trim();
    if (!directive.startsWith("#") || /\/[/*]/.test(directive)) continue;
    for (const rule of candidates) {
      if (!rule.pattern.test(directive)) continue;
      const fixed = directive.replace(rule.pattern, rule.replacement);
      const start = original.indexOf(directive);
      return { title: rule.en, sredaTitle: { ru: rule.ru, en: rule.en }, kind: "quickfix", isPreferred: true,
        sredaPreview: fixed, edit: { changes: { [uri]: [{
          range: { start: { line: row, character: start }, end: { line: row, character: start + directive.length } },
          newText: fixed,
        }] } } };
    }
  }
}
