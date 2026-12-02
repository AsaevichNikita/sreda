export function maskJava(source: string) {
  return source.replace(
    /"""[\s\S]*?"""|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    (value) => value.replace(/[^\r\n]/g, " "),
  );
}
export function javaPrintStatement(source: string, line: number) {
  const lines = source.split("\n"),
    content = lines[line] ?? "";
  const match =
    /^([ \t]*)(System\.(?:out|err)\.(?:println|print|printf)\s*\(.*\);(?:[ \t]*\/\/[^\r\n]*)?)\s*$/.exec(
      content,
    );
  if (!match) return undefined;
  const masked = maskJava(source),
    maskedLines = masked.split("\n");
  if (
    !/^\s*System\.(?:out|err)\.(?:println|print|printf)\s*\([^;]*\);\s*$/.test(
      maskedLines[line] ?? "",
    )
  )
    return undefined;
  const offset = lines
    .slice(0, line)
    .reduce((sum, value) => sum + value.length + 1, 0);
  const enclosingBlock = (end: number) => {
    const stack: number[] = [];
    for (let pos = 0; pos < end; pos++) {
      if (masked[pos] === "{") stack.push(pos);
      else if (masked[pos] === "}") stack.pop();
    }
    return stack.at(-1);
  };
  const owner = enclosingBlock(offset);
  if (owner === undefined) return undefined;
  if (/\b(?:class|record|enum)\s+\w+[^;{}]*$/.test(masked.slice(0, owner))) {
    for (const main of masked.matchAll(
      /\bstatic\s+void\s+main\s*\(\s*(?:final\s+)?(?:java\.lang\.)?String\s*(?:\[\s*\]|\.\.\.)\s+\w+\s*\)\s*(?:throws\s+[\w.,\s]+)?\{/g,
    )) {
      if (enclosingBlock(main.index!) !== owner) continue;
      const insertion = main.index! + main[0].length;
      const before = source.slice(0, insertion).split("\n");
      return {
        kind: "outside" as const,
        line,
        statement: match[2],
        targetLine: before.length - 1,
        targetColumn: before.at(-1)!.length,
        indent: (/^\s*/.exec(lines[before.length - 1])?.[0] ?? "") + "    ",
      };
    }
  } else {
    let previous = line - 1;
    while (previous >= 0 && !maskedLines[previous].trim()) previous--;
    if (/^\s*return\b[^;]*;\s*$/.test(maskedLines[previous] ?? ""))
      return {
        kind: "unreachable" as const,
        line,
        statement: match[2],
        targetLine: previous,
        targetColumn: 0,
        indent: /^[ \t]*/.exec(lines[previous])![0],
      };
  }
  return undefined;
}
