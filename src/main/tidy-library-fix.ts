import type { ClangIssue } from "./cpp-class-fix";

type Position = ClangIssue["range"]["start"];
type Edit = {range: ClangIssue["range"]; newText: string};

// Some clang-tidy fixes rely on clang's source cleanup after applying the edits.
// LSP clients apply literal text edits. Complete those edits against the current buffer.
export function completeTidyAction(uri: string, lines: string[], issue: ClangIssue, action: any) {
  if (!["modernize-unary-static-assert", "modernize-use-ranges", "modernize-use-default-member-init", "modernize-min-max-use-initializer-list"].includes(issue.code ?? "")) return action;
  const changes = action.edit?.changes;
  const edits: Edit[] | undefined = changes?.[uri];
  if (!edits?.length || Object.keys(changes).length !== 1 || action.edit.documentChanges || action.command) return action;
  const text = lines.join("\n");
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) { starts.push(offset); offset += line.length + 1; }
  const at = (p: Position) => starts[p.line] + p.character;
  function pos(n: number): Position {
    const line = text.slice(0, n).split("\n").length - 1;
    return {line, character: n - starts[line]};
  }
  const removed = (e: Edit) => text.slice(at(e.range.start), at(e.range.end));
  const empty = (e: Edit) => at(e.range.start) === at(e.range.end);
  const deletions = edits.filter(e => !empty(e) && e.newText === "");
  let result = [...edits];
  if (issue.code === "modernize-min-max-use-initializer-list") {
    // Keep an insertion at the start of a deletion together as one replacement.
    for (const deletion of deletions) {
      const inserts = edits.filter(e => empty(e) && at(e.range.start) === at(deletion.range.start));
      if (!inserts.length) continue;
      result = result.filter(e => e !== deletion && !inserts.includes(e));
      result.push({...deletion, newText: inserts.map(e => e.newText).join("")});
    }
    return {...action, edit: {...action.edit, changes: {[uri]: result}}};
  }
  const removeChar = (n: number) => {
    if (!edits.some(e => at(e.range.start) <= n && n < at(e.range.end)))
      result.push({range: {start: pos(n), end: pos(n + 1)}, newText: ""});
  };
  // Walk trivia from the beginning so comment markers inside literals cannot be mistaken for comments.
  const lexical = /\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s]/gy;
  function neighbours(e: Edit) {
    const start = at(e.range.start), end = at(e.range.end);
    let previous = -1, next = -1;
    lexical.lastIndex = 0;
    for (let match; (match = lexical.exec(text));) {
      if (/^(?:\s|\/\/|\/\*)/.test(match[0])) continue;
      if (match.index >= end) { next = match.index; break; }
      if (lexical.lastIndex <= start) previous = lexical.lastIndex - 1;
    }
    return {previous, next};
  }
  if (issue.code === "modernize-unary-static-assert") {
    for (const e of deletions.filter(e => removed(e).trim() === '""')) {
      const {previous} = neighbours(e);
      if (text[previous] === ",") removeChar(previous);
    }
  } else if (issue.code === "modernize-use-ranges") {
    for (const e of deletions) {
      const fragment = removed(e).trim();
      if (!/\b(?:end|cend|rend|crend)\s*\(/.test(fragment) || fragment.startsWith(",") || fragment.endsWith(",")) continue;
      const {previous} = neighbours(e);
      if (text[previous] === ",") removeChar(previous);
    }
  } else {
    const member = /default member initializer for '([A-Za-z_]\w*)'/i.exec(issue.message)?.[1];
    if (!member) return action;
    for (const deletion of deletions) {
      const init = new RegExp("^" + member + "\\s*(?:\\(([\\s\\S]+)\\)|\\{([\\s\\S]+)\\})$").exec(removed(deletion).trim());
      if (!init) continue;
      const group = edits.filter(empty);
      // clangd can emit two braces and an empty insertion in place of the copied expression.
      if (group.length === 3 && group.every(e => at(e.range.start) === at(group[0].range.start)) &&
          group.map(e => e.newText).join("") === "{}") {
        result = result.filter(e => !group.includes(e));
        result.push({range: group[0].range, newText: "{" + (init[1] ?? init[2]) + "}"});
      }
      const {previous, next} = neighbours(deletion);
      if (text[previous] === ",") removeChar(previous);
      else if (text[previous] === ":") {
        if (text[next] === ",") removeChar(next);
        else if (text[next] === "{") removeChar(previous);
      }
    }
  }
  return {...action, edit: {...action.edit, changes: {[uri]: result}}};
}
