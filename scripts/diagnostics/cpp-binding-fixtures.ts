import examples from "../../src/shared/cpp-binding-examples.json" with {type:"json"};
import cases from "./cpp-binding-cases.json" with {type:"json"};
import inputs from "./cpp-binding-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const bindingSuite: ExampleSuite = {
  name:"cpp-bindings",language:"cpp",inputs,undo:"count-short",
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/"+sample.section,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
