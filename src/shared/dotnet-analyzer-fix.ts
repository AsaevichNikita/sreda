import type { Diagnostic } from "./types";

export function emptyArrayRange(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
) {
  if (
    issue.reference?.provider !== "dotnet-analyzers" ||
    issue.code !== "CA1825" ||
    stamp === undefined ||
    issue.buildSourceStamp !== stamp ||
    issue.column < 1
  )
    return;
  const start = issue.column - 1;
  const match =
    /^new[ \t]+(bool|byte|sbyte|char|decimal|double|float|int|uint|long|ulong|short|ushort|object|string)[ \t]*\[[ \t]*0[ \t]*\](?=[ \t]*[,;)\].?])/.exec(
      line.slice(start),
    );
  if (!match || !issue.message.includes("Array.Empty<" + match[1] + ">()"))
    return;
  return {
    start,
    end: start + match[0].length,
    replacement: "global::System.Array.Empty<" + match[1] + ">()",
  };
}
export function emptyArrayFix(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
  uri: string,
) {
  const range = emptyArrayRange(issue, line, stamp);
  if (!range) return;
  const title = "Reuse the empty array";
  const row = issue.line - 1;
  return {
    title,
    sredaTitle: { ru: "Использовать общий пустой массив", en: title },
    kind: "quickfix",
    sredaPreview: range.replacement,
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row, character: range.start },
              end: { line: row, character: range.end },
            },
            newText: range.replacement,
          },
        ],
      },
    },
  };
}
