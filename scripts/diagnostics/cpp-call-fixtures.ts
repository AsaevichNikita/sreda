import examples from "../../src/shared/cpp-call-examples.json" with { type: "json" };
import cases from "./cpp-call-cases.json" with { type: "json" };
import inputs from "./cpp-call-inputs.json" with { type: "json" };
import type { ExampleSuite } from "./native-example";

export const callSuite: ExampleSuite = {
  name: "cpp-calls", language: "cpp", inputs, undo: "capture-duplicate",
  examples: Object.entries(examples).flatMap(([code, group]) => group.map(sample => {
    const fixture = cases[sample.id as keyof typeof cases];
    const definitions = "definitions" in fixture ? fixture.definitions + "\n" : "";
    const program = (snippet: string) => snippet + "\n" + definitions + "int main() { return (" + fixture.check + ") ? 0 : 1; }\n";
    return { ...sample, code, documentation: "https://eel.is/c++draft/" + sample.section,
      action: "action" in fixture ? fixture.action : undefined, bad: program(sample.before), good: program(sample.after) };
  })),
};
