import examples from "../../src/shared/tidy-examples.json" with {type:"json"};
import cases from "./tidy-example-cases.json" with {type:"json"};
import inputs from "./tidy-example-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const tidySuites:ExampleSuite[] = [];
for (const [code,example] of Object.entries(examples)) {
  const fixture = cases[code as keyof typeof cases];
  for (const language of ["cpp","c"] as const) {
    const snippet = language === "cpp" ? example : "c" in example ? example.c : undefined;
    if (!snippet) continue;
    const check = language === "c" && "cCheck" in fixture ? fixture.cCheck : fixture.check;
    const suffix = "\nint main(" + (language === "c" ? "void" : "") + ") { return (" + check + ") ? 0 : 1; }\n";
    tidySuites.push({name:"tidy-" + language + "-" + code, language, tidyRule:code, inputs,
      undo: code === "bugprone-integer-division" ? code : "",
      examples:[{...example,...snippet,id:code,code,bad:snippet.before+suffix,good:snippet.after+suffix,
        compilerError:code === "bugprone-chained-comparison" ? "chained comparison" : undefined,
        action:"action" in fixture ? fixture.action : undefined}]});
  }
}
