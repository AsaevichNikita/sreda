import type { ClangIssue } from "./cpp-class-fix";

export function cppConceptFix(uri: string, lines: string[], issue: ClangIssue) {
  if (issue.source !== "clang") return;
  const { line, character } = issue.range.start;
  const source = lines[line];
  if (!source || /^\s*#/.test(source) || /\\\s*$/.test(lines[line-1] ?? "")) return;
  const left = source.slice(0,character), right = source.slice(character);
  function edit(from: number, to: number, newText: string, en: string, ru: string) {
    const range = {start:{line,character:from},end:{line,character:to}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,
      sredaPreview:source.slice(0,from)+newText+source.slice(to),
      edit:{changes:{[uri]:[{range,newText}]}}};
  }
  if (issue.code === "requires_expr_expected_type_constraint" && /}\s*(?:noexcept\s*)?->\s*$/.test(left)) {
    const type = /^(?:bool|char|short|int|long|float|double|void)\b(?=\s*;)/.exec(right);
    if (type && lines.slice(0,line).some(row=>/^\s*#\s*include\s*<concepts>/.test(row)))
      return edit(character,character+type[0].length,"std::same_as<"+type[0]+">",
        "Require the exact result type","Проверить точное совпадение типа результата");
  }
  if (issue.code === "requires_expr_missing_arrow" && /}\s*noexcept\s*$/.test(left)) {
    const redundant = /^\(\s*true\s*\)(?=\s*(?:;|->))/.exec(right);
    if (redundant) return edit(character,character+redundant[0].length,"",
      "Use the noexcept requirement","Записать требование noexcept");
  }
  if (issue.code !== "requires_clause_must_appear_after_trailing_return" && issue.code !== "expected_fn_body") return;
  // Move a single-line clause only when no comments, attributes or additional
  // declarator tokens would have to move with it.
  const clause = /\brequires\s+\([^;{}\/#]*\)\s*$/.exec(left);
  if (!clause) return;
  if (issue.code === "requires_clause_must_appear_after_trailing_return") {
    const type = /^->\s*[A-Za-z_]\w*(?=\s*\{)/.exec(right);
    if (type) return edit(clause.index,character+type[0].length,type[0]+" "+clause[0].trimEnd(),
      "Move the return type before requires","Перенести возвращаемый тип перед requires");
  }
  if (issue.code === "expected_fn_body" && /^noexcept\b(?=\s*\{)/.test(right))
    return edit(clause.index,character+"noexcept".length,"noexcept "+clause[0].trimEnd(),
      "Move noexcept before requires","Перенести noexcept перед requires");
}
