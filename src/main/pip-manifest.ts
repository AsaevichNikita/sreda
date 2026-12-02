import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { within } from "./workspace";

export interface RequirementRow {
  file: string;
  line: number;
  text: string;
  content: string;
  constraint: boolean;
  stamp: number;
  include?: string;
}
export interface PipManifest {
  entry: string;
  rows: RequirementRow[];
  empty?: boolean;
}

// Index local source lines for navigation. pip itself resolves all options,
// environment variables, URLs, line continuations and installation state.
export async function pipManifest(
  root: string,
  entry: string,
): Promise<PipManifest> {
  const rows: RequirementRow[] = [];
  const visited = new Set<string>();
  const pending = [{ file: entry, constraint: false }];
  let totalBytes = 0;
  while (pending.length) {
    const next = pending.pop()!;
    const file = await within(root, next.file).catch(() => undefined);
    if (!file) continue;
    const key = JSON.stringify([file, next.constraint]);
    if (visited.has(key)) continue;
    visited.add(key);
    if (visited.size > 1024) break;
    const stat = await fs.stat(file).catch(() => undefined);
    if (!stat?.isFile() || (totalBytes += stat.size) > 4_000_000) {
      continue;
    }
    const bytes = await fs.readFile(file).catch(() => undefined);
    if (!bytes) continue;
    if (next.file === entry && !bytes.length)
      return { entry, rows, empty: true };
    const lines = bytes
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r\n?|\n/);
    for (const [index, text] of lines.entries()) {
      const content = text.replace(/(?:^|\s+)#.*$/, "").trim();
      if (!content) continue;
      if (rows.length >= 30000) return { entry, rows };
      const row: RequirementRow = {
        file,
        line: index + 1,
        text,
        content,
        constraint: next.constraint,
        stamp: stat.mtimeMs,
      };
      rows.push(row);
      const include =
        /^(?:-(r|c)\s*|--(requirement|constraint)(?:=|\s+))(?:"([^"]+)"|'([^']+)'|([^\s"'\\]+))$/.exec(
          content,
        );
      const arg =
        include &&
        (include[3] ?? include[4] ?? include[5]).replace(
          /\$\{([A-Z0-9_]+)\}/g,
          (raw, name: string) => process.env[name] || raw,
        );
      if (arg && !arg.includes("$")) {
        if (/^file:/i.test(arg)) {
          try {
            row.include = fileURLToPath(arg);
          } catch {
            continue;
          }
        } else if (!/^[\w+.-]+:/.test(arg) || path.isAbsolute(arg)) {
          row.include = path.resolve(path.dirname(file), arg);
        } else continue;
        pending.push({
          file: row.include,
          constraint: include![1] === "c" || include![2] === "constraint",
        });
      }
    }
  }
  return { entry, rows };
}
