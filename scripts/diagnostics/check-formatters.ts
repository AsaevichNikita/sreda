import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { ToolRegistry } from "../../src/main/tools";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";
import { formatDocument } from "../../src/main/format";

type Example = [operation: string, input: string, output: string];
type Suite = [
  tool: string,
  filename: string,
  source: string,
  examples: Example[],
];
const suites: Suite[] = [
  [
    "gofmt",
    "sample.go",
    "https://pkg.go.dev/cmd/gofmt",
    [
      [
        "import-order",
        'package p\n\nimport (\n\t"os"\n\t"fmt"\n)\n',
        'package p\n\nimport (\n\t"fmt"\n\t"os"\n)\n',
      ],
      [
        "block-indentation",
        "package p\n\nfunc f() {\n    println(1)\n}\n",
        "package p\n\nfunc f() {\n\tprintln(1)\n}\n",
      ],
      [
        "assignment-spacing",
        "package p\n\nvar age=20\n",
        "package p\n\nvar age = 20\n",
      ],
      [
        "struct-field-alignment",
        "package p\n\ntype Pair struct {\n\tx int\n\tname string\n}\n",
        "package p\n\ntype Pair struct {\n\tx    int\n\tname string\n}\n",
      ],
    ],
  ],
  [
    "Ruff",
    "sample.py",
    "https://docs.astral.sh/ruff/formatter/",
    [
      ["quotes", "name = 'Ada'\n", 'name = "Ada"\n'],
      ["slice-colon-spacing", "part = data[1 : 3]\n", "part = data[1:3]\n"],
      ["block-indentation", "if ready:\n  run()\n", "if ready:\n    run()\n"],
      ["call-comma-spacing", "run(one,two)\n", "run(one, two)\n"],
      [
        "expand-trailing-comma",
        "items = [a, b,]\n",
        "items = [\n    a,\n    b,\n]\n",
      ],
    ],
  ],
  [
    "StyLua",
    "sample.lua",
    "https://github.com/JohnnyMorganz/StyLua",
    [
      ["assignment-spacing", 'local name="Ada"\n', 'local name = "Ada"\n'],
      [
        "block-indentation",
        "if ready then\n  run()\nend\n",
        "if ready then\n\trun()\nend\n",
      ],
      [
        "table-constructor-spacing",
        "local t = {a=1,b=2}\n",
        "local t = { a = 1, b = 2 }\n",
      ],
      ["elide-statement-semicolon", "return 42;\n", "return 42\n"],
    ],
  ],
  [
    "clang-format",
    "sample.cpp",
    "https://clang.llvm.org/docs/ClangFormatStyleOptions.html",
    [
      ["pointer-alignment", "int* item;\n", "int *item;\n"],
      [
        "space-before-control-parenthesis",
        "void run(bool ready) {\n  if(ready)\n    go();\n}\n",
        "void run(bool ready) {\n  if (ready)\n    go();\n}\n",
      ],
      [
        "sort-includes",
        '#include "z.h"\n#include "a.h"\n',
        '#include "a.h"\n#include "z.h"\n',
      ],
      [
        "access-modifier-offset",
        "class Box {\n  public:\n  int value;\n};\n",
        "class Box {\npublic:\n  int value;\n};\n",
      ],
      [
        "short-function",
        "int f() {\n  return 42;\n}\n",
        "int f() { return 42; }\n",
      ],
    ],
  ],
];
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "format-"));
await fs.writeFile(path.join(root, ".clang-format"), "BasedOnStyle: LLVM\n");
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const language = new LanguageManager(
  await inspectWorkspace(root),
  tools,
  () => {},
);
const result: Record<
  string,
  { source: string; verified: Record<string, string>; skipped: string[] }
> = {};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
try {
  for (const [tool, name, source, examples] of suites) {
    const proof = (result[tool] = {
      source,
      verified: {} as Record<string, string>,
      skipped: [] as string[],
    });
    const file = path.join(root, name);
    await fs.writeFile(file, "");
    for (const [id, input, expected] of examples) {
      const format = async (text: string) =>
        (await formatDocument(file, text, root, tools, language)).replaceAll(
          "\r\n",
          "\n",
        );
      const actual = await format(input);
      if (
        input !== expected &&
        expected === actual &&
        (await format(actual)) === actual
      ) {
        proof.verified[id] = hash(input + "\0" + actual);
      } else {
        proof.skipped.push(id);
        console.log(tool, id, "observed", JSON.stringify(actual));
      }
    }
    if ((await fs.readFile(file, "utf8")) !== "")
      throw new Error("Formatter overwrote the file.");
    console.log(
      tool,
      Object.keys(proof.verified).length,
      "idempotent formatting examples",
    );
  }
  await fs.writeFile(
    path.join(audit, "formatters.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
} finally {
  language.close();
}
