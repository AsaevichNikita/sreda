import path from "node:path";
import { fileURLToPath } from "node:url";
import { execute } from "./process";
import type { ToolRegistry } from "./tools";
import { ruffFixTitlesRu } from "../shared/ruff-help";

export async function checkRuff(
  uri: string,
  text: string,
  tools: ToolRegistry,
) {
  const file = fileURLToPath(uri);
  const executable = path.join(
    await tools.localDirectory(),
    "python-tools",
    process.platform === "win32" ? "Scripts/ruff.exe" : "bin/ruff",
  );
  const result = await execute(
    executable,
    ["check", "--output-format", "json", "--stdin-filename", file, "-"],
    path.dirname(file),
    { input: text },
  );
  if (result.code !== 0 && result.code !== 1)
    throw new Error(result.stderr || "Ruff check failed");
  return JSON.parse(result.stdout) as any[];
}

export function ruffRange(lines: string[], start: any, end: any) {
  // Ruff uses Unicode scalar columns, whereas LSP/Monaco use UTF-16 code units.
  const pos = (p: any) => ({
    line: p.row - 1,
    character: Array.from(lines[p.row - 1] ?? "")
      .slice(0, p.column - 1)
      .join("").length,
  });
  return { start: pos(start), end: pos(end) };
}

export function ruffDiagnostics(text: string, issues: any[]) {
  const lines = text.split("\n");
  return issues
    .filter((item) => item.code)
    .map((item) => ({
      message: item.message,
      code: item.code,
      source: "Ruff",
      severity: item.code === "invalid-syntax" ? 1 : 2,
      range: ruffRange(lines, item.location, item.end_location),
    }));
}

function ruffPreview(
  lines: string[],
  edits: { range: ReturnType<typeof ruffRange>; newText: string }[],
) {
  const show = (s: string) =>
    JSON.stringify(s.length > 72 ? s.slice(0, 69) + "…" : s);
  const preview = edits
    .slice(0, 3)
    .map(({ range: { start, end }, newText }) => {
      const old =
        start.line === end.line
          ? (lines[start.line] ?? "").slice(start.character, end.character)
          : [
              (lines[start.line] ?? "").slice(start.character),
              ...lines.slice(start.line + 1, end.line),
              lines[end.line]?.slice(0, end.character) ?? "",
            ].join("\n");
      return show(old) + " → " + show(newText);
    });
  if (edits.length > 3) preview.push("…");
  return preview.join("\n");
}

export async function pythonQuickFixes(
  uri: string,
  text: string,
  diagnostics: any[],
  startLine: number,
  endLine: number,
  tools: ToolRegistry,
) {
  const actions: any[] = [],
    lines = text.split("\n");
  const colonLines = new Set<number>();
  for (const diagnostic of diagnostics) {
    if (!/expected.*['"`]:|['"`]:.*expected/i.test(diagnostic.message))
      continue;
    const line = diagnostic.range.start.line,
      content = lines[line] ?? "";
    if (
      !/^\s*(?:async\s+)?(?:if|elif|else|for|while|def|class|try|except|finally|with|match|case)\b/.test(
        content,
      ) ||
      content.includes("#") ||
      content.trimEnd().endsWith(":") ||
      colonLines.has(line)
    )
      continue;
    const column = content.trimEnd().length;
    colonLines.add(line);
    actions.push({
      title: "Insert ':'",
      kind: "quickfix",
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: { line, character: column },
                end: { line, character: column },
              },
              newText: ":",
            },
          ],
        },
      },
    });
  }
  try {
    for (const diagnostic of await checkRuff(uri, text, tools)) {
      if (
        !diagnostic.fix?.edits?.length ||
        !["safe", "unsafe"].includes(diagnostic.fix.applicability) ||
        diagnostic.location.row - 1 < startLine ||
        diagnostic.location.row - 1 > endLine
      )
        continue;
      const edits = diagnostic.fix.edits.map((edit: any) => ({
        range: ruffRange(lines, edit.location, edit.end_location),
        newText: edit.content,
      }));
      const unsafe = diagnostic.fix.applicability === "unsafe";
      const title =
        diagnostic.fix.message + (unsafe ? " (may change behavior)" : "");
      actions.push({
        title,
        sredaTitle: {
          en: title,
          ru:
            (ruffFixTitlesRu[diagnostic.fix.message] ??
              diagnostic.fix.message) +
            (unsafe ? " (может изменить поведение)" : ""),
        },
        sredaPreview: ruffPreview(lines, edits),
        diagnostics: [
          {
            code: diagnostic.code,
            source: "Ruff",
            message: diagnostic.message,
            range: ruffRange(
              lines,
              diagnostic.location,
              diagnostic.end_location,
            ),
          },
        ],
        kind: "quickfix",
        edit: {
          changes: {
            [uri]: edits,
          },
        },
      });
    }
  } catch {
    /* Native language-server fixes remain available when Ruff is absent. */
  }
  return actions;
}
