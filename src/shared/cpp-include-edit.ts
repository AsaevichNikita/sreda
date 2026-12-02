function wrapsFile(lines: string[], from: number) {
  let depth = 1;
  for (let i = from; i < lines.length; i++) {
    const row = lines[i].trim();
    if (!depth) {
      if (row && !row.startsWith("//")) return false;
    } else if (/^#\s*if(?:def|ndef)?\b/.test(row)) depth++;
    else if (/^#\s*endif\b/.test(row)) depth--;
    else if (depth === 1 && /^#\s*(?:else|elif(?:def|ndef)?)\b/.test(row)) return false;
  }
  return depth === 0;
}

// Find a top-level insertion point in the preamble. Keep license comments,
// include guards, feature macros and precompiled headers ahead of the new include.
function includePosition(lines: string[], use: number, header: string) {
  if (lines.some(row => /^\s*(?:export\s+)?module(?:\s*;|\s+[\w:])/.test(row))) return;
  let at = 0, inComment = false, guard = "", conditional = 0;
  for (let i = 0; i <= use; i++) {
    let row = lines[i].trim();
    while (row) {
      if (inComment) {
        const end = row.indexOf("*/");
        if (end < 0) { row = ""; break; }
        row = row.slice(end + 2).trimStart();
        inComment = false;
      } else if (row.startsWith("/*")) {
        row = row.slice(2);
        inComment = true;
      } else break;
    }
    if (!row || row.startsWith("//")) {
      if (!inComment && !conditional && !guard) at = i + 1;
      continue;
    }
    if (/^#\s*if(?:def|ndef)?\b/.test(row)) {
      conditional++;
      if (conditional === 1)
        guard = /^#\s*ifndef\s+(\w+)\s*(?:(?:\/\/|\/\*).*)?$/.exec(row)?.[1] ?? "";
      continue;
    }
    if (guard && conditional === 1 && /^#\s*define\s+(\w+)\b/.exec(row)?.[1] === guard) {
      // Treat it as an include guard only when it wraps the complete file.
      if (wrapsFile(lines,i + 1)) {
        conditional = 0;
        at = i + 1;
      }
    }
    guard = "";
    if (/^#\s*endif\b/.test(row) && conditional > 0) {
      if (--conditional === 0) at = i + 1;
      continue;
    }
    if (conditional) continue;
    if (/^#\s*(?:include|define|pragma|undef)\b/.test(row)) {
      const include = /^#\s*include\s*<([^>]+)>/.exec(row);
      if (include?.[1] === header) return;
      // Keep an escaped newline and the remainder of its directive together.
      while (i < use && /\\\s*$/.test(lines[i])) i++;
      at = i + 1;
      continue;
    }
    break;
  }
  if (at > use) return;
  return { line:at, character:at === 0 && lines[0].startsWith("\uFEFF") ? 1 : 0 };
}

export function cppIncludeAction(uri:string, lines:string[], line:number, header:string, implicit:boolean) {
  const position = includePosition(lines,line,header);
  if (!position) return;
  const directive = "#include <" + header + ">" + (implicit ? " // IWYU pragma: keep" : "");
  const en = "Include <" + header + ">", ru = "Подключить <" + header + ">";
  return { title:en, sredaTitle:{en,ru}, kind:"quickfix", isPreferred:true, sredaPreview:directive,
    edit:{ changes:{ [uri]:[{range:{start:position,end:position},newText:directive + "\n"}] } } };
}
