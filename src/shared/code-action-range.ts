type Position = { line: number; character: number };
type Range = { start: Position; end: Position };

export function codeActionRange(selection: Range, diagnostics: readonly Range[]): Range {
  const { line, character } = selection.start;
  if (selection.end.line !== line || selection.end.character !== character) return selection;
  let nearest: Range | undefined;
  let best = Infinity;
  for (const range of diagnostics) {
    if (range.start.line > line || range.end.line < line) continue;
    const before = range.start.line === line ? range.start.character - character : 0;
    const after = range.end.line === line ? character - range.end.character : -1;
    if (before <= 0 && after < 0) return selection;
    const distance = Math.max(before, after, 0);
    if (distance < best) {
      nearest = range;
      best = distance;
    }
  }
  return nearest ?? selection;
}
