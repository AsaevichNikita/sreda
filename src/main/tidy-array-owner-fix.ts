import type {ClangIssue} from "./cpp-class-fix";

// The upstream edit switches unique_ptr to its array specialization. That
// specialization has operator[] and no operator*. Complete the adjacent
// scalar read when both operations unambiguously refer to this declaration.
export function completeArrayOwnerAction(uri:string, lines:string[], issue:ClangIssue, action:any) {
  if (issue.code !== "bugprone-unique-ptr-array-mismatch" || action.command || action.edit?.documentChanges) return action;
  const changes = action.edit?.changes, edits = changes?.[uri];
  if (!edits || edits.length !== 1 || Object.keys(changes).length !== 1) return action;
  const {range,newText} = edits[0], {line,character} = range.start;
  if (newText !== "[]" || line !== issue.range.start.line || line !== range.end.line || character !== range.end.character) return action;
  const row = lines[line], next = lines[line+1];
  if (!row || !next || !/^\s*std::unique_ptr\s*<\s*[\w: ]+$/.test(row.slice(0,character))) return action;
  const owner = /^\s*>\s*([A-Za-z_]\w*)\s*[(\{]\s*$/.exec(row.slice(character,issue.range.start.character))?.[1];
  const read = /^(\s*return\s+)(\*\s*([A-Za-z_]\w*))\s*;\s*(?:\/\/.*)?$/.exec(next);
  if (!owner || !read || read[3] !== owner || !/^new\s/.test(row.slice(issue.range.start.character))) return action;
  const from = read[1].length;
  const replacement = {range:{start:{line:line+1,character:from},end:{line:line+1,character:from+read[2].length}},newText:owner+"[0]"};
  const en = "Use array ownership and read the first element";
  return {...action,title:en,sredaTitle:{ru:"Использовать владельца массива и прочитать первый элемент",en},
    sredaPreview:row.slice(0,character)+"[]"+row.slice(character)+"\n"+next.slice(0,from)+replacement.newText+next.slice(from+read[2].length),
    edit:{changes:{[uri]:[...edits,replacement]}}};
}
