import examples from "../../src/shared/cpp-concept-examples.json" with {type:"json"};
import cases from "./cpp-concept-cases.json" with {type:"json"};
import inputs from "./cpp-concept-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const conceptSuite: ExampleSuite = {
  name:"cpp-concepts",language:"cpp",inputs,undo:"requires-bare-call",
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/"+sample.section,
      editCount:"editCount" in fixture ? fixture.editCount : undefined,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
