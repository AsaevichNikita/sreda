import path from "node:path";
import { within } from "./workspace";
import { diagnosticReference } from "./diagnostic-catalog";
import type { Diagnostic } from "../shared/types";

export async function clangFormatProblem(
  stderr: string,
  root: string,
  version: string,
): Promise<Diagnostic | undefined> {
  const lines = stderr.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const hit = /^(.+?):(\d+):(\d+): error: (.+)$/.exec(line);
    if (!hit || !/^[._]clang-format$/i.test(path.basename(hit[1]))) continue;
    const config = await within(root, hit[1]).catch(() => undefined);
    const excerpt = lines[index + 1];
    // Only a top-level YAML key can name a FormatStyle option. Nested fields
    // with the same spelling have their own contracts.
    const option = excerpt && /^(\w+)[ \t]*:/.exec(excerpt)?.[1];
    const reference =
      option && /\bclang-format version 23\.1\.6\b/.test(version)
        ? diagnosticReference("clang-format", option, hit[4], hit[1])
        : undefined;
    const col = Math.max(0, Number(hit[3]) - 1);
    return {
      path: config ?? "",
      line: Number(hit[2]),
      column: excerpt
        ? Buffer.from(excerpt).subarray(0, col).toString("utf8").length + 1
        : col + 1,
      severity: "error",
      source: "clang-format",
      message: hit[4],
      code: reference?.code,
      reference,
      reportedSourceLine: config && excerpt ? excerpt.trim() : undefined,
    };
  }
}
