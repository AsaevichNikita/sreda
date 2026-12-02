import type { Diagnostic } from "./types";

export function fastapiPrefixEdit(issue: Diagnostic, line: string) {
  if (
    issue.source !== "FastAPI" ||
    line.trim() !== issue.reportedSourceLine ||
    (issue.code !== "prefix-start" && issue.code !== "prefix-end")
  )
    return;
  // Limit edits to a literal prefix in a simple router declaration. Expressions
  // and multiline constructors still receive the diagnostic and documentation.
  const match =
    /^([ \t]*[A-Za-z_]\w*\s*=\s*(?:fastapi\.)?APIRouter\(\s*prefix\s*=\s*)(["'])([A-Za-z0-9_./~-]+)\2\s*,?\s*\)\s*(?:#.*)?$/.exec(
      line,
    );
  if (!match) return;
  const literal = match[3];
  const add = issue.code === "prefix-start";
  if (
    add
      ? literal.startsWith("/") || literal.endsWith("/")
      : !/^\/[^/].*\/$/.test(literal)
  )
    return;
  const replacement = add ? "/" + literal : literal.replace(/\/+$/, "");
  const start = match[1].length + 1;
  return { start, end: start + literal.length, replacement };
}

export function fastapiPrefixFix(issue: Diagnostic, line: string, uri: string) {
  const edit = fastapiPrefixEdit(issue, line);
  if (!edit) return;
  const row = issue.line - 1;
  const title = "Correct the router prefix";
  return {
    title,
    kind: "quickfix",
    sredaTitle: { ru: "Исправить префикс роутера", en: title },
    sredaPreview: edit.replacement,
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row, character: edit.start },
              end: { line: row, character: edit.end },
            },
            newText: edit.replacement,
          },
        ],
      },
    },
  };
}
