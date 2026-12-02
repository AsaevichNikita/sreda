import { styluaRule } from "../shared/stylua-syntax";
import type { Diagnostic } from "../shared/types";

export function styluaProblems(
  stderr: string,
  file: string,
  content: string,
): { items: Diagnostic[]; error?: string } {
  let output;
  try {
    output = JSON.parse(stderr);
  } catch {
    return { items: [] };
  }
  if (!Array.isArray(output))
    return {
      items: [],
      error:
        output?.type === "error" && typeof output.message === "string"
          ? output.message
          : undefined,
    };
  const bytes = Buffer.from(content);
  const lines = content.split(/\r\n|\r|\n/);
  const starts = [0];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10) i++;
    if (bytes[i] === 10 || bytes[i] === 13) starts.push(i + 1);
  }
  // Full Moon's start/end are UTF-8 byte offsets. Monaco uses UTF-16 columns.
  function position(offset: number) {
    let lo = 0,
      hi = starts.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (starts[mid] <= offset) lo = mid;
      else hi = mid;
    }
    const column =
      Math.min(
        lines[lo].length,
        bytes.toString("utf8", starts[lo], offset).length,
      ) + 1;
    return { line: lo + 1, column };
  }
  const items: Diagnostic[] = [];
  for (const record of output) {
    if (
      record?.type !== "parse_error" ||
      record.filename !== "stdin" ||
      typeof record.message !== "string"
    )
      continue;
    const { start, end } = record.location ?? {};
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      end > bytes.length ||
      (bytes[start] & 0xc0) === 0x80 ||
      (bytes[end] & 0xc0) === 0x80
    )
      continue;
    const from = position(start),
      to = position(end);
    const line = lines[from.line - 1];
    const rule = styluaRule(record.message, line.slice(from.column - 1));
    items.push({
      path: file,
      source: "StyLua",
      severity: "error",
      message: record.message,
      code: rule?.[0],
      ...from,
      endLine: to.line,
      endColumn: to.column,
      reportedSourceLine: line,
    });
  }
  return { items };
}
