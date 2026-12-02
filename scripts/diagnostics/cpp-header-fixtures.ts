import examples from "../../src/shared/cpp-header-examples.json" with { type: "json" };
import cases from "./cpp-header-cases.json" with { type: "json" };
import inputs from "./cpp-header-inputs.json" with { type: "json" };
import type { ExampleSuite } from "./native-example";

export const headerSuite: ExampleSuite = {
  name: "cpp-headers", language: "cpp", header: "api.hpp", inputs, undo: "unknown-linkage-language",
  examples: Object.entries(examples).flatMap(([code, group]) => group.map(sample => {
    const fixture = cases[sample.id as keyof typeof cases];
    const definitions = "definitions" in fixture ? fixture.definitions + "\n" : "";
    const client = '#include "api.hpp"\n' + definitions + "int main() { return (" + fixture.check + ") ? 0 : 1; }\n";
    const header = (source: string) => "#pragma once\n" + source + "\n";
    return { ...sample, code, documentation: "https://eel.is/c++draft/" + sample.section, client,
      action: "action" in fixture ? fixture.action : undefined, bad: header(sample.before), good: header(sample.after) };
  })),
};
