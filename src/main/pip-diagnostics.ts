import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pipRules, pipBuildRules } from "../shared/pip-help";
import { within } from "./workspace";
import type { Diagnostic } from "../shared/types";
import type { Result } from "./process";
import type { PipManifest, RequirementRow } from "./pip-manifest";

function sameFile(a: string, b: string) {
  return path.relative(a, b) === "";
}

function location(id: string, lines: string[], manifest: PipManifest) {
  const block = lines.join("\n");
  const native = /\(from line (\d+) of ([^\r\n]+)\)(?=\r?$)/m.exec(block);
  const origin =
    /(?:\(from |^ERROR: Cannot install )-(?:r|c) (.+?) \(line (\d+)\)/m.exec(
      block,
    );
  if (native || origin) {
    const file = native?.[2] ?? origin![1],
      line = Number(native?.[1] ?? origin![2]);
    const row = manifest.rows.find(
      (r) => r.line === line && sameFile(r.file, file),
    );
    if (row) return row;
  }
  const exact = /^ERROR: Invalid requirement: (.+)$/m.exec(block)?.[1];
  const marker = lines.findIndex((line) =>
    /^pip\._vendor\.packaging\.markers\.InvalidMarker:/.test(line),
  );
  const condition = marker >= 0 ? lines[marker + 1]?.trim() : undefined;
  const fileMention =
    /(?:Could not open (?:requirements|constraint) file:.*?: '(.+)'|^ERROR: (.+) recursively references itself in (.+?)(?: and again in .+)?$)/m.exec(
      block,
    );
  const requested =
    /(?:satisfies the requirement |No matching distribution found for |^WARNING: |Package ')([a-z\d][\w.-]*)/im.exec(
      block,
    )?.[1];
  const namedHash = /^\s+([a-z\d][\w.-]*)(?=[=<>!~].+ --hash=)/im.exec(
    block,
  )?.[1];
  const canonical = (s: string) => s.replace(/[-_.]+/g, "-").toLowerCase();
  const stem =
    /Invalid wheel filename \(wrong number of parts\): '([^']+)'/i.exec(
      block,
    )?.[1];
  const filename = (
    /([^\s'"/\\]+\.whl)\b/i.exec(block)?.[1] ??
    (stem && stem + ".whl")
  )?.toLowerCase();
  const packageName = requested ?? namedHash;
  function matches(row: RequirementRow) {
    if (exact === row.content) return true;
    if (
      condition &&
      row.content.slice(row.content.indexOf(";") + 1).trim() === condition &&
      row.content.includes(";")
    )
      return true;
    if (fileMention && row.include) {
      const named = (fileMention[1] ?? fileMention[2]).replace(/\\\\/g, "\\");
      return (
        sameFile(row.include, named) &&
        (!fileMention[3] || sameFile(row.file, fileMention[3]))
      );
    }
    if (id === "constraint-extra")
      return row.constraint && /^\s*[\w.-]+\[/.test(row.content);
    if (id === "constraint-editable")
      return row.constraint && /^(-e\s|--editable[=\s])/.test(row.content);
    if (id === "editable-target")
      return (
        /^(-e\s|--editable[=\s])/.test(row.content) &&
        block.includes(
          row.content.replace(/^(-e\s+|--editable[=\s]+)/, "") +
            " is not a valid editable",
        )
      );
    if (filename && row.content.toLowerCase().includes(filename)) return true;
    const name = /^([a-z\d][\w.-]*)/i.exec(row.content)?.[1];
    return !!(
      name &&
      packageName &&
      canonical(name) === canonical(packageName)
    );
  }
  const candidates = manifest.rows.filter(matches);
  const first = candidates[0];
  if (
    first &&
    candidates.every((r) => r.file === first.file && r.line === first.line)
  )
    return first;
}

function reportedColumn(row: RequirementRow, lines: string[]) {
  const caret = lines.findIndex(
    (s, i) => i > 0 && /^\s*[~^]*\^[~^]*(?: \(from line |$)/.test(s),
  );
  if (caret < 1) return 1;
  const sample = lines[caret - 1].replace(/^ {4}/, "");
  const start = row.text.indexOf(sample);
  if (!sample || start < 0) return 1;
  const offset = lines[caret].indexOf("^") - 4;
  return start + [...sample].slice(0, Math.max(0, offset)).join("").length + 1;
}

export function pipDiagnostics(
  result: Result,
  manifest: PipManifest,
  started: number,
): Diagnostic[] {
  const stderr = result.stderr.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
  const items: Diagnostic[] = [];
  for (let i = 0; i < stderr.length;) {
    const head = /^(ERROR|WARNING): (.+)$/.exec(stderr[i]);
    if (!head) {
      i++;
      continue;
    }
    const start = i++;
    while (
      i < stderr.length &&
      !/^(?:ERROR|WARNING|DEPRECATION): /.test(stderr[i])
    )
      i++;
    let lines = stderr.slice(start, i);
    if (head[2] === "Exception:") {
      const marker = lines.findIndex((line) =>
        /^pip\._vendor\.packaging\.markers\.InvalidMarker:/.test(line),
      );
      if (marker >= 0) lines = lines.slice(marker);
    }
    const rule = pipRules.find((r) => r.match.test(lines.join("\n")));
    // pip follows both resolver failures with a second summary for the same cause.
    if (
      rule &&
      items.some((d) => d.code === rule.id) &&
      /^(?:ResolutionImpossible:|No matching distribution found for )/.test(
        head[2],
      )
    )
      continue;
    const row = location(rule?.id ?? "", lines, manifest);
    const message = lines[0].replace(
      /^(?:ERROR|WARNING|pip\._vendor\.packaging\.markers\.InvalidMarker):\s*/,
      "",
    );
    const notes = lines
      .slice(1)
      .filter((s) => s.trim())
      .slice(-15);
    if (rule?.id === "resolution-conflict") {
      const cause =
        /The conflict is caused by:\s*\r?\n((?:[ \t]+[^\r\n]+\r?\n?)+)/.exec(
          result.stdout,
        );
      if (cause) notes.push(cause[1].trim());
    }
    const d: Diagnostic = {
      path: row?.file ?? manifest.entry,
      line: row?.line ?? 1,
      column: row ? reportedColumn(row, lines) : 1,
      source: "pip",
      code: rule?.id,
      severity: head[1] === "WARNING" ? "warning" : "error",
      message,
      relatedNotes: notes,
    };
    if (row && row.stamp < started && !row.text.trimEnd().endsWith("\\")) {
      d.reportedSourceLine = row.text;
      d.buildSourceStamp = row.stamp;
    }
    items.push(d);
  }
  if (result.code !== 0 && !items.some((d) => d.severity === "error"))
    items.push({
      path: manifest.entry,
      line: 1,
      column: 1,
      source: "pip",
      severity: "error",
      message:
        (result.stderr || result.stdout).trim().slice(-1800) ||
        "pip install failed",
    });
  return items;
}

export async function pipBuildProblem(
  result: Result,
  root: string,
  manifest: PipManifest,
  started: number,
): Promise<Diagnostic | undefined> {
  if (result.code === 0) return;
  const error = result.stderr.replace(/\x1b\[[0-9;]*m/g, "");
  const rule = pipBuildRules.find((r) => r.match.test(error));
  if (!rule) return;
  const lines = error.trim().split(/\r?\n/);
  const message = lines.find((l) =>
    /^tomllib\.TOMLDecodeError:|^pip\._vendor\.pyproject_hooks\._impl\.BackendUnavailable:|^ERROR: Failed to build|^error: /.test(
      l,
    ),
  );
  const issue: Diagnostic = {
    path: manifest.entry,
    line: 1,
    column: 1,
    source: "pip",
    code: rule.id,
    severity: "error",
    message: message ?? rule.id,
    relatedNotes: lines
      .filter(
        (l) => l.trim() && !/^\s*(?:Traceback|File "|note:|hint:)/.test(l),
      )
      .slice(-10),
  };
  const url =
    /^× Can not process (file:\/\/\S+)|^ERROR: Failed to build '(file:\/\/[^'\n]+)' when installing build dependencies/m.exec(
      error,
    );
  const processing = [
    ...new Set(
      [...result.stdout.matchAll(/^(?:Processing|Obtaining) (.+?)\s*$/gm)].map(
        (m) => m[1].trim(),
      ),
    ),
  ];
  const source =
    url?.[1] ??
    url?.[2] ??
    (processing.length === 1 ? processing[0] : undefined);
  if (!source) return issue;
  try {
    const directory = source.startsWith("file:")
      ? fileURLToPath(source)
      : source;
    const project = await within(
      root,
      path.resolve(root, directory, "pyproject.toml"),
    );
    const stat = await fs.stat(project);
    if (!stat.isFile() || stat.size > 2_000_000) return issue;
    issue.path = project;
    if (stat.mtimeMs > started) return issue;
    const document = (await fs.readFile(project, "utf8")).split(/\r\n?|\n/);
    if (rule.id === "build-toml") {
      const loc = /\(at line (\d+), column (\d+)\)/.exec(issue.message);
      if (loc && document[Number(loc[1]) - 1] !== undefined) {
        issue.line = +loc[1];
        issue.column =
          [...document[issue.line - 1]].slice(0, +loc[2] - 1).join("").length +
          1;
      }
    } else {
      if (document.some((l) => l.includes('"""') || l.includes("'''")))
        return issue;
      const section = document.findIndex((l) =>
        /^\s*\[build-system\]\s*(?:#.*)?$/.test(l),
      );
      if (section < 0) return issue;
      const property =
        rule.id === "backend-unavailable"
          ? /^\s*build-backend\s*=/
          : /^\s*requires\s*=/;
      let index = section;
      for (
        let i = section + 1;
        i < document.length && !/^\s*\[/.test(document[i]);
        i++
      ) {
        if (property.test(document[i])) {
          index = i;
          break;
        }
      }
      issue.line = index + 1;
      issue.column = document[index].search(/\S/) + 1;
    }
    issue.reportedSourceLine = document[issue.line - 1];
    if (stat.mtimeMs < started) issue.buildSourceStamp = stat.mtimeMs;
  } catch {
    /* The failing package can be downloaded or outside the workspace. */
  }
  return issue;
}
