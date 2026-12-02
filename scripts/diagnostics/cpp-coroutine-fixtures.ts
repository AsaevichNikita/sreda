import { readFileSync } from "node:fs";
import examples from "../../src/shared/cpp-coroutine-examples.json" with {type:"json"};
import cases from "./cpp-coroutine-cases.json" with {type:"json"};
import inputs from "./cpp-coroutine-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const coroutinePreamble = readFileSync(new URL("./coroutine-runtime.cpp.inc",import.meta.url),"utf8") + "\n";
export const coroutineSuite: ExampleSuite = {
  name:"cpp-coroutines",language:"cpp",inputs,undo:"ordinary-return",
  examples:Object.entries(examples).flatMap(([code,samples]) => samples.map(sample => {
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string) => coroutinePreamble + snippet + "\nint main() { return (" + fixture.check + ") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/" + sample.section,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
