import type { Diagnostic } from "./types";
import type { ManifestEdit } from "./manifest-edit";

export function cmakeLinkEdit(issue: Diagnostic, line: string, stamp?: number): ManifestEdit | undefined {
  const change = issue.linkReplacement;
  if (issue.source !== "Linker" || issue.code !== "missing-library" || !change ||
      stamp === undefined || stamp !== issue.buildSourceStamp || line !== issue.reportedSourceLine) return;
  const start = issue.column - 1, end = start + change.from.length;
  if (line.slice(start, end) !== change.from) return;
  return { start, end, replacement: change.to,
    ru: "Подключить цель «" + change.to + "»", en: "Link target '" + change.to + "'" };
}
