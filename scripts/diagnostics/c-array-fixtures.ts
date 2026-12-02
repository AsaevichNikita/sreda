import samples from "../../src/shared/c-array-examples.json" with { type: "json" };
import cases from "./c-array-cases.json" with { type: "json" };
import inputs from "./c-array-inputs.json" with { type: "json" };
import type { ExampleSuite, NativeExample } from "./native-example";

export function arraySuite(language: "c" | "cpp"): ExampleSuite {
  const examples: NativeExample[] = [];
  for (const id of Object.keys(samples) as (keyof typeof samples)[]) {
    const s = samples[id], fixture = cases[id];
    const code = (s.codes as {c?: string; cpp?: string})[language];
    if (!code) continue;
    const documentation = language === "c" && "cPage" in s
      ? "https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=" + s.cPage
      : "https://eel.is/c++draft/" + ("section" in s ? s.section : "");
    const check = language === "cpp" && "cppCheck" in fixture ? fixture.cppCheck : fixture.check;
    const program = (snippet: string) => snippet + "\nint main(void) { return (" + check + ") ? 0 : 1; }\n";
    examples.push({ ...s, id, code, documentation, bad: program(s.before), good: program(s.after),
      action: "action" in fixture ? fixture.action : undefined });
  }
  return { name: "c-array-" + language, language, examples, inputs, undo: "negative-array" };
}
