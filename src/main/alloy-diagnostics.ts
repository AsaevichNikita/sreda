import {alloyBody, type AlloyBlock} from "./alloy-syntax";
import {alloyCatalog, alloyHelp} from "../shared/alloy-help";

function transposedArgument(word: string, alternatives: Iterable<string>) {
  if (word.length > 64) return;
  const possible = new Set<string>();
  for (let i = 0; i+1 < word.length; i++) {
    const pair = word.slice(i, i+2);
    if (/^[a-z]{2}$/.test(pair) && pair[0] !== pair[1])
      possible.add(word.slice(0, i) + pair[1] + pair[0] + word.slice(i+2));
  }
  const matches = [...new Set(alternatives)].filter(name => possible.has(name));
  return matches.length === 1 ? matches[0] : undefined;
}

export function alloyIssues(text: string) {
  const issues: {
    code: string;
    message: string;
    range: {start: {line: number; character: number}; end: {line: number; character:number}};
    fix?: {ru: string; en: string; edits: {range: {start: {line: number; character: number}; end: {line: number; character:number}}; newText: string}[]};
  }[] = [];
  if (text.length > 1_000_000) return issues;
  const root = alloyBody(text);
  const lines = [0];
  for (let offset = 0; offset < text.length; offset++)
    if (text[offset] === "\n") lines.push(offset+1);
  function position(offset: number) {
    let low = 0, high = lines.length;
    while (low+1 < high) {
      const mid = (low+high) >>> 1;
      if (lines[mid] > offset) high = mid;
      else low = mid;
    }
    return {line:low, character:offset-lines[low]};
  }
  function add(code: string, from: number, to: number, replacement?: string) {
    const help = alloyHelp(code, "en");
    if (!help) return;
    const range = {start:position(from), end:position(to)};
    const fix = replacement ? {
      ru:"Заменить на " + replacement,
      en:"Replace with " + replacement,
      edits:[{range, newText:replacement}],
    } : undefined;
    issues.push({code, message:help.explanation, range, fix});
  }
  function inspect(block: AlloyBlock, component: string, breadcrumbs: string[]) {
    const site = alloyCatalog.get(component)?.sites[breadcrumbs.join("/")];
    const suffix = [component, ...breadcrumbs].join("/") + "/";
    if (site) {
      const accountedFor = new Set(block.attributes.keys());
      for (const entry of block.attributes.values()) {
        const key = entry.name.text;
        const correction = Object.hasOwn(site.arguments, key) ? site.arguments[key] :
          !site.known.includes(key) ? transposedArgument(key, Object.values(site.arguments)) : undefined;
        if (entry.assignment.text === ":" && site.known.includes(key)) {
          add("syntax/assignment", entry.assignment.start, entry.assignment.end, "=");
        } else if (correction && !block.attributes.has(correction)) {
          add("argument/" + suffix + correction, entry.name.start, entry.name.end, correction);
          accountedFor.add(correction);
        }
      }
      if (block.closed) for (const required of site.required)
        if (!accountedFor.has(required)) add("missing/" + suffix + required, block.name.start, block.name.end);
    }
    for (const child of block.blocks) {
      const name = child.name.text;
      const corrected = site && Object.hasOwn(site.blocks, name) ? site.blocks[name] : undefined;
      if (corrected) add("block/" + suffix + corrected, child.name.start, child.name.end, corrected);
      else inspect(child, component, [...breadcrumbs, name]);
    }
  }
  for (const block of root.blocks)
    if (alloyCatalog.has(block.name.text)) inspect(block, block.name.text, []);
  return issues;
}
