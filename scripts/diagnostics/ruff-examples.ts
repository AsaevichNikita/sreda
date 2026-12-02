// Only pair snippets when the rule author explicitly identifies a replacement.
export function documentedRuffPair(
  explanation: string,
  code: string,
): [string, string] | undefined {
  // Ruff's rendered manual drops the invisible character in these examples.
  // Recreate it inside an actual literal; the corrected source spells the
  // same character using Python's escape notation.
  const invisible: Record<string, [string, string]> = {
    PLE2510: ["\b", "\\b"], PLE2512: ["\x1a", "\\x1a"],
    PLE2513: ["\x1b", "\\x1b"], PLE2514: ["\0", "\\0"],
    PLE2515: ["\u200b", "\\u200b"],
  };
  if (Object.hasOwn(invisible, code)) {
    const [character, escape] = invisible[code];
    return ['label = "a' + character + 'b"\n', 'label = "a' + escape + 'b"\n'];
  }
  // Mixing indentation between two lines can produce a parser error first.
  // Mixing a tab and spaces in the same prefix isolates the lint diagnostic.
  if (code === "E101") return [
    "if True:\n\t    print(1)\n",
    "if True:\n    print(1)\n",
  ];
  const section =
    /^## Examples?\s*\n([\s\S]*?)(?=^## |\s*$\s*(?![\s\S]))/m.exec(
      explanation,
    )?.[1] ?? "";
  const blocks = [
    ...section.matchAll(
      /^~~~(?:py|python)\s*\n([\s\S]*?)^~~~|^\x60{3}(?:py|python)\s*\n([\s\S]*?)^\x60{3}/gm,
    ),
  ];
  if (
    blocks.length < 2 ||
    !/use instead|instead,|instead:/i.test(
      section.slice(blocks[0].index! + blocks[0][0].length, blocks[1].index),
    )
  )
    return;
  const before = blocks[0][1] ?? blocks[0][2];
  const after = blocks[1][1] ?? blocks[1][2];
  // These specific documentation blocks display whitespace as literal escapes.
  // Their closing Markdown fence contributes one newline outside the example.
  if (/^(?:E223|E224|E242|E273|E274|W291|W292|W293|W391|RUF054)$/.test(code)) {
    const whitespace = (text: string) => text.replace(/\r?\n$/, "")
      .replaceAll("\\n","\n").replaceAll("\\t","\t").replaceAll("\\f","\f");
    return [whitespace(before),whitespace(after)];
  }
  return [before, after];
}
