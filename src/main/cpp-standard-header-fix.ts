import type { ClangIssue } from "./cpp-class-fix";
import { implicitStandardHeader, standardHeaderAt } from "../shared/cpp-standard-header";

import { cppIncludeAction } from "../shared/cpp-include-edit";

export function cppStandardHeaderFix(uri: string, lines: string[], issue: ClangIssue) {
  if (issue.source !== "clang" || !issue.code || issue.range.end.line !== issue.range.start.line) return;
  const { line, character } = issue.range.start, row = lines[line];
  if (!row || /\\\s*$/.test(lines[line - 1] ?? "")) return;
  const implicit = implicitStandardHeader(issue.code);
  const entry = implicit ?? standardHeaderAt(issue.code,issue.message,row,character);
  if (!entry) return;
  return cppIncludeAction(uri,lines,line,entry.header,!!implicit);
}
