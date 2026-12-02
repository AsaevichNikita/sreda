export interface ClangIssue {
  source?: string;
  code?: string;
  message: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}

/** Only remove a keyword when clang identifies the declaration in this buffer revision. */
export function cppClassFix(uri: string, lines: string[], issue: ClangIssue) {
  const { start, end } = issue.range;
  const line = lines[start.line];
  if (issue.source !== "clang" || start.line !== end.line || !line ||
      /^\s*#/.test(line) || /\\\s*$/.test(lines[start.line - 1] ?? "") ||
      start.character >= end.character || end.character > line.length) return;
  const left = line.slice(0, start.character);
  const token = line.slice(start.character, end.character);
  let from = start.character, to = end.character, keyword: string;
  if (issue.code === "invalid_qualified_constructor" || issue.code === "invalid_qualified_destructor") {
    if (!/^(?:const|volatile)$/.test(token) || !issue.message.includes("'" + token + "'") ||
        !/\)[ \t]*$/.test(left)) return;
    keyword = token;
    from = left.trimEnd().length;
  } else {
    const prefix = /(?:^|[;{}:])[ \t]*(void|static|virtual)([ \t]+)$/.exec(left);
    if (!prefix) return;
    keyword = prefix[1];
    const ctor = issue.code === "constructor_return_type" || issue.code === "constructor_cannot_be";
    if (!ctor && issue.code !== "destructor_return_type" && issue.code !== "destructor_cannot_be") return;
    if (ctor ? !/^[\p{L}_][\p{L}\p{N}_]*$/u.test(token) : token !== "~") return;
    if (issue.code!.endsWith("return_type") ? keyword !== "void" :
        !issue.message.includes("declared '" + keyword + "'")) return;
    to = start.character;
    from = to - keyword.length - prefix[2].length;
  }
  const range = { start: { line: start.line, character: from }, end: { line: start.line, character: to } };
  return { title: "remove '" + keyword + "'", kind: "quickfix", isPreferred: true,
    sredaPreview: line.slice(0, from) + line.slice(to),
    edit: { changes: { [uri]: [{ range, newText: "" }] } } };
}
