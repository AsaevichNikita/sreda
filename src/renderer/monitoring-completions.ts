import { alloyCatalog } from "../shared/alloy-help";
import { alloyBody } from "../main/alloy-syntax";
import { lokiOptions } from "../shared/loki-help";

const lokiKeys = new Map<string, Set<string>>();
for (const path of [
  ...lokiOptions.keys(),
  ..."auth_enabled server common schema_config schema_config.configs storage_config limits_config compactor distributor ingester querier query_range ruler frontend frontend_worker table_manager".split(
    " ",
  ),
]) {
  const parts = path.split(".");
  parts.forEach((name, index) => {
    const parent = parts.slice(0, index).join(".");
    if (!lokiKeys.has(parent)) lokiKeys.set(parent, new Set());
    lokiKeys.get(parent)!.add(name);
  });
}

export function catalogVocabulary(
  language: string,
  before: string,
  after: string,
  text: string,
  offset: number,
) {
  const prefix = /[\w.]*$/.exec(before)![0];
  if (language === "alloy") {
    if (!/^\s*[\w.]*$/.test(before)) return;
    let blocks = alloyBody(text).blocks;
    const parents: string[] = [];
    for (;;) {
      const block = blocks.find(
        (b) =>
          b.start < offset &&
          (offset < b.end || (!b.closed && offset === b.end)),
      );
      if (!block) break;
      parents.push(block.name.text);
      blocks = block.blocks;
    }
    const component = parents.shift();
    if (!component)
      return {
        source: "Grafana Alloy",
        names: [...alloyCatalog.keys()],
        prefix,
        insert: (n: string) => n + ' "${1:default}" {\n\t$0\n}',
      };
    const sites = alloyCatalog.get(component)?.sites,
      site = sites?.[parents.join(".")];
    if (!site || !sites) return;
    const children = Object.keys(sites)
      .filter(
        (p) =>
          p.split(".").length === parents.length + 1 &&
          p.startsWith(parents.length ? parents.join(".") + "." : ""),
      )
      .map((p) => p.split(".").at(-1)!)
      .filter(Boolean);
    return {
      source: component,
      prefix,
      names: [...new Set([...site.known, ...children])],
      insert: (n: string) =>
        children.includes(n)
          ? n + " {\n\t$0\n}"
          : n + (after.trimStart().startsWith("=") ? "" : " = "),
    };
  }
  if (!/^\s*(?:-\s+)?[\w]*$/.test(before)) return;
  let indent = before.length - before.trimStart().length;
  const parents: string[] = [];
  const lines = text.slice(0, offset - before.length).split("\n");
  for (let i = lines.length - 1; i >= 0 && indent > 0; i--) {
    if (/^---\s*$/.test(lines[i])) break;
    const match = /^( *)(?:- )?([\w]+):\s*(?:#.*)?$/.exec(lines[i]);
    if (match && match[1].length < indent) {
      parents.unshift(match[2]);
      indent = match[1].length;
    }
  }
  return {
    source: "Grafana Loki",
    prefix,
    names: [...(lokiKeys.get(parents.join(".")) ?? [])],
    insert: (n: string) => n + (after.trimStart().startsWith(":") ? "" : ": "),
  };
}
