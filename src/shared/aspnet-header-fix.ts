import type { Diagnostic } from "./types";

export function headerAddRange(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
) {
  if (
    issue.reference?.provider !== "aspnet-analyzers" ||
    issue.code !== "ASP0019" ||
    stamp === undefined ||
    issue.buildSourceStamp !== stamp ||
    issue.column < 1
  )
    return;
  const start = issue.column - 1;
  // Only a complete statement on the compiler's line. More complex C#
  // expressions still get guidance and any actions offered by the C# server.
  if (line.slice(0, start).trim()) return;
  const call =
    /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.Add\([ \t]*("(?:\\.|[^"\\])*")[ \t]*,[ \t]*("(?:\\.|[^"\\])*"|[A-Za-z_]\w*)[ \t]*\)(?=[ \t]*;[ \t]*(?:\/\/.*)?$)/.exec(
      line.slice(start),
    );
  if (!call) return;
  const [, receiver, key, value] = call;
  return { start, end: start + call[0].length, receiver, key, value };
}

export function headerAddFixes(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
  uri: string,
) {
  const call = headerAddRange(issue, line, stamp);
  if (!call) return [];
  const { start, end, receiver, key, value } = call;
  const row = issue.line - 1;
  const range = {
    start: { line: row, character: start },
    end: { line: row, character: end },
  };
  // Qualifying the extension method also works when implicit usings are disabled.
  const choices = [
    [
      "Добавить значение, сохранив прежние",
      "Append and keep existing header values",
      "global::Microsoft.AspNetCore.Http.HeaderDictionaryExtensions.Append(" +
        receiver +
        ", " +
        key +
        ", " +
        value +
        ")",
    ],
    [
      "Заменить значения заголовка",
      "Replace existing header values",
      receiver + "[" + key + "] = " + value,
    ],
  ];
  return choices.map(([ru, en, replacement]) => ({
    title: en,
    kind: "quickfix",
    sredaTitle: { ru, en },
    sredaPreview: line.slice(0, start) + replacement + line.slice(end),
    edit: { changes: { [uri]: [{ range, newText: replacement }] } },
  }));
}
