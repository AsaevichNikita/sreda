import examples from "../../src/shared/cpp-owner-examples.json" with {type:"json"};
import cases from "./cpp-owner-cases.json" with {type:"json"};
import inputs from "./cpp-owner-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const ownerSuite: ExampleSuite = {
  name:"cpp-owners",language:"cpp",inputs,undo:"borrow-unique-copy",
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/"+sample.section,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
