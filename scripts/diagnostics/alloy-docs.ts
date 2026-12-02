import fs from "node:fs/promises";
import path from "node:path";

export interface Argument {
  name: string;
  type: string;
  example: string;
  description: string;
  required: boolean;
}
export interface Block {
  path: string[];
  anchor: string;
  required: boolean;
  arguments: Argument[];
}
export interface Component {
  name: string;
  url: string;
  blocks: Block[];
}

function sections(text: string, level: number) {
  return Array.from(text.matchAll(new RegExp("^" + "#".repeat(level) + " ([^\\r\\n]+)\\r?$", "gm")), (match) =>
    ({title:match[1], start:match.index!, end:match.index! + match[0].length}));
}

function table(text: string, type: "name" | "block") {
  const rows: Record<string, string>[] = [];
  let header: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("|")) {
      header = [];
      continue;
    }
    const cells = line.trim().slice(1, -1).split(/(?<!\\)\|/).map(cell => cell.trim());
    if (cells[0]?.toLowerCase() === type) {
      header = cells.map(cell => cell.toLowerCase());
      continue;
    }
    if (header.length && cells.length === header.length && !/^[ :\-]+$/.test(cells[0]))
      rows.push(Object.fromEntries(header.map((key, index) => [key, cells[index]])));
  }
  return rows;
}

function sample(name: string, type: string, fallback: string) {
  const documented = /^`([^`\r\n]+)`$/.exec(fallback)?.[1];
  if (documented && /^(?:true|false|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|\[\]|\{\}|"(?:\\.|[^"\\])*")$/i.test(documented))
    return documented;
  if (/^list|^array/.test(type)) return "[]";
  if (/^map|^object/.test(type)) return "{}";
  if (/^bool/.test(type)) return "false";
  if (/^(?:u?int|float|number)/.test(type)) return "1";
  if (/duration/.test(type)) return '"1s"';
  if (/^(?:string|secret)/.test(type)) {
    if (/url|uri/.test(name)) return '"http://127.0.0.1:4318"';
    if (/endpoint|address/.test(name)) return '"127.0.0.1:4317"';
    if (/file|path/.test(name)) return '"fixtures/demo.txt"';
    return '"demo"';
  }
  return "";
}

function argumentsIn(text: string): Argument[] {
  const args = new Map<string, Argument>();
  for (const row of table(text, "name")) {
    const name = /^`([a-z][a-z0-9_]*)`$/i.exec(row.name)?.[1];
    const type = row.type?.replaceAll("`", "") ?? "";
    if (name && type && (row.required === "yes" || row.required === "no"))
      args.set(name, {name, type, example:sample(name, type, row.default ?? ""),
        description:row.description ?? "", required:row.required === "yes"});
  }
  return [...args.values()];
}

const family = /^(?:prometheus|loki|otelcol|discovery|pyroscope|local|remote|faro|database_observability|mimir|beyla|livedebugging)\./;
const anchorName = (name: string) => name.replaceAll("`","").toLowerCase().replaceAll(".", "").replace(/[^a-z0-9_-]+/g, "-");

export async function alloyDocumentation(source: string) {
  const reference = path.join(source, "reference", "components");
  const shared = path.join(source, "shared", "reference", "components");
  const components: Component[] = [];
  const files = (await fs.readdir(reference, {recursive:true, withFileTypes:true})).filter(file => file.isFile());
  const sharedText = new Map<string, string>();
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const name = file.name.replace(/\.md$/, "");
    if (!file.name.endsWith(".md") || !family.test(name)) continue;
    const text = await fs.readFile(path.join(file.parentPath, file.name), "utf8");
    const url = /^canonical: (https:\/\/grafana\.com\/docs\/alloy\/latest\/reference\/components\/[a-z0-9_.\/-]+)\/?$/m.exec(text)?.[1];
    if (!url || !name.includes(".")) continue;
    const level2 = sections(text, 2);
    function section(title: string) {
      const i = level2.findIndex(heading => heading.title === title);
      return i < 0 ? "" : text.slice(level2[i].end, level2[i+1]?.start);
    }
    const blocks: Block[] = [{path:[], anchor:"arguments", required:true, arguments:argumentsIn(section("Arguments"))}];
    const blockText = section("Blocks");
    const headings = new Map(sections(blockText, 3).map((heading, i, all) =>
      [anchorName(heading.title), blockText.slice(heading.end, all[i+1]?.start)]));
    for (const row of table(blockText.split(/^### /m, 1)[0], "block")) {
      const parts = [...row.block.matchAll(/`([a-z0-9_.]+)`/gi)].map(match => match[1]);
      if (!parts.length || blocks.some(block => block.path.join("/") === parts.join("/"))) continue;
      const link = /\]\[([a-z0-9_.-]+)\]\s*$/i.exec(row.block)?.[1];
      const anchor = link && new RegExp("^\\[" + link.replaceAll(".", "\\.") + "\\]: #([a-z0-9_.-]+)\\s*$", "mi").exec(blockText)?.[1];
      const id = anchor || anchorName(parts.at(-1)!);
      let body = headings.get(id) ?? "";
      for (const include of body.matchAll(/lookup="reference\/components\/([a-zA-Z0-9_.-]+\.md)"/g)) {
        const file = include[1];
        if (!sharedText.has(file))
          sharedText.set(file, await fs.readFile(path.join(shared, file), "utf8").catch(() => ""));
        body += "\n" + sharedText.get(file);
      }
      blocks.push({path:parts, anchor:id, required:row.required === "yes", arguments:argumentsIn(body)});
    }
    components.push({name, url:url.endsWith("/") ? url : url + "/", blocks});
  }
  return components;
}
