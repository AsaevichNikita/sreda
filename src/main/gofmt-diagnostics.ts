import { goSyntaxRule } from "../shared/go-syntax";
import type { Diagnostic } from "../shared/types";

export function gofmtProblems(
  stderr: string,
  file: string,
  content: string,
): Diagnostic[] {
  const lines = content.split(/\r?\n/);
  const diagnostics: Diagnostic[] = [];
  for (const line of stderr.split(/\r?\n/)) {
    // Directives such as //line can refer to a different source. Never resolve a
    // redirected filename against the user's workspace.
    const match = /^<standard input>:(\d+):(\d+): (.+)$/.exec(line);
    if (!match) continue;
    const row = Number(match[1]),
      source = lines[row - 1];
    if (source === undefined) continue;
    const column =
      Buffer.from(source)
        .subarray(0, Math.max(0, Number(match[2]) - 1))
        .toString("utf8").length + 1;
    diagnostics.push({
      path: file,
      source: "gofmt",
      message: match[3],
      line: row,
      column,
      code: goSyntaxRule(match[3])?.id,
      severity: "error",
      reportedSourceLine: source.trim(),
    });
  }
  return diagnostics;
}
