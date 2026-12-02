import cases from "./c-flow-cases.json" with { type: "json" };
import samples from "../../src/shared/c-flow-examples.json" with { type: "json" };
import inputs from "./c-flow-inputs.json" with { type: "json" };
import type { ExampleSuite, NativeExample } from "./native-example";

export function flowSuite(language: "c"|"cpp"): ExampleSuite {
  const examples: NativeExample[] = [];
  for (const s of Object.values(samples).flat()) {
    const c = language === "c";
    if (c && !("cPage" in s)) continue;
    const f = cases[s.id as keyof typeof cases];
    const before = c && "cBefore" in s ? String(s.cBefore) : s.before;
    const after = c && "cAfter" in s ? s.cAfter ?? s.after : s.after;
    const check = c && "cCheck" in f ? f.cCheck ?? f.check : f.check;
    const program = (snippet: string) => snippet +
      "\nint main(void) { return (" + check + ") ? 0 : 1; }\n";
    const documentation = c && "cPage" in s ? "https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page="+s.cPage :
      "https://eel.is/c++draft/"+s.section;
    examples.push({...s, before, after, code:f.code, bad:program(before), good:program(after),
      documentation, action:"action" in f ? f.action : undefined});
  }
  return { name:"c-flow-"+language, language, examples, inputs, undo:"enum-floating-initializer" };
}
