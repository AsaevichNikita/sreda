import examples from "../../src/shared/cpp-cast-examples.json" with {type:"json"};
import cases from "./cpp-cast-cases.json" with {type:"json"};
import inputs from "./cpp-cast-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const castSuite: ExampleSuite = {
  name:"cpp-casts",language:"cpp",inputs,undo:"dynamic-keep-const",
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/"+sample.section,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
