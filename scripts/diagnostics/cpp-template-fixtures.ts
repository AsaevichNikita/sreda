import fixtures from "./cpp-template-cases.json" with { type: "json" };
import examples from "../../src/shared/cpp-template-examples.json" with { type: "json" };

import inputs from "./cpp-template-inputs.json" with { type: "json" };
import type { ExampleSuite } from "./native-example";

const templateCases = Object.values(examples).flat().map(sample => {
  const fixture = fixtures[sample.id as keyof typeof fixtures];
  const program = (snippet: string) => snippet + "\nint main() { return (" + fixture.check + ") ? 0 : 1; }\n";
  return { ...sample, documentation:'https://eel.is/c++draft/'+sample.section, code: fixture.code, action: "action" in fixture ? fixture.action : undefined,
    bad: program(sample.before), good: program(sample.after) };
});


export const templateSuite: ExampleSuite = { name:"cpp-templates", language:"cpp", examples:templateCases, inputs, undo:"concept-as-type" };
