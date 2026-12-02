import type { Diagnostic } from "./types";

export function clangFormatValue(issue: Diagnostic, line: string) {
  const value = issue.reference?.formatOption?.example;
  if (
    !value ||
    issue.source !== "clang-format" ||
    line.trim() !== issue.reportedSourceLine
  )
    return;
  const match = /^(\w+)([ \t]*:[ \t]*)([A-Za-z0-9_.+-]+)([ \t]*(?:#.*)?)$/.exec(
    line,
  );
  if (!match || match[1] !== issue.reference?.code || match[3] === value)
    return;
  const start = match[1].length + match[2].length;
  return { start, end: start + match[3].length, replacement: value };
}

export function clangFormatFix(issue: Diagnostic, line: string, uri: string) {
  const edit = clangFormatValue(issue, line);
  if (!edit) return;
  const row = issue.line - 1,
    title = "Use the LLVM style value for " + issue.code;
  return {
    title,
    kind: "quickfix",
    sredaTitle: {
      en: title,
      ru: "Подставить значение стиля LLVM для " + issue.code,
    },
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
