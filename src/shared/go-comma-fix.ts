// A physical line containing a single scalar (possibly keyed) lets us insert
// the comma before whitespace and comments without interpreting Go expressions.
export function goCommaPosition(line: string, message: string) {
  if (
    !/^missing ',' before newline in (?:composite literal|argument list)$/.test(
      message,
    )
  )
    return;
  const scalar =
    /^(\s*(?:(?:[\p{L}_][\p{L}\p{N}_]*|"(?:\\.|[^"\\])*")\s*:\s*)?(?:[\p{L}_][\p{L}\p{N}_]*|[-+]?\d+(?:\.\d+)?|"(?:\\.|[^"\\])*"))[ \t]*(?:\/\/.*)?$/u.exec(
      line,
    );
  return scalar?.[1].length;
}

export function goCommaFix(
  uri: string,
  row: number,
  line: string,
  message: string,
) {
  const offset = goCommaPosition(line, message);
  if (offset === undefined) return;
  const position = { line: row, character: offset };
  return {
    title: "Insert trailing comma",
    kind: "quickfix",
    isPreferred: true,
    sredaTitle: {
      en: "Insert trailing comma",
      ru: "Поставить запятую перед переносом строки",
    },
    sredaPreview: line.slice(0, offset) + "," + line.slice(offset),
    edit: {
      changes: {
        [uri]: [{ range: { start: position, end: position }, newText: "," }],
      },
    },
  };
}
