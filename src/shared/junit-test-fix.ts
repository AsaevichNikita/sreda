import type { Diagnostic } from "./types";

export function junitTestRange(issue: Diagnostic, line: string | undefined) {
  if (
    issue.source !== "JUnit Jupiter" ||
    line === undefined ||
    line !== issue.testSourceLine ||
    issue.column < 1 ||
    !issue.endColumn ||
    issue.endColumn <= issue.column ||
    issue.endColumn > line.length + 1
  )
    return;
  return { start: issue.column - 1, end: issue.endColumn - 1 };
}

export function junitTestFix(issue: Diagnostic, content: string, uri: string) {
  if (issue.code !== "repetition-count") return;
  const row = issue.line - 1;
  const line = content.split(/\r\n|\r|\n/)[row];
  const range = junitTestRange(issue, line);
  if (!range || !/^(?:0|-[1-9]\d*)$/.test(line.slice(range.start, range.end)))
    return;
  const title = "Run the repeated test once";
  return {
    title,
    sredaTitle: { ru: "Выполнить повторяемый тест один раз", en: title },
    kind: "quickfix",
    sredaPreview: "1",
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row, character: range.start },
              end: { line: row, character: range.end },
            },
            newText: "1",
          },
        ],
      },
    },
  };
}
