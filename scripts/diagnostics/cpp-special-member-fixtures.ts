import examples from "../../src/shared/cpp-special-member-examples.json" with {type:"json"};
import cases from "./cpp-special-member-cases.json" with {type:"json"};
import inputs from "./cpp-special-member-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const specialMemberSuite: ExampleSuite = {
  name:"cpp-special-members",language:"cpp",inputs,undo:"assign-default-return",
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,documentation:"https://eel.is/c++draft/"+sample.section,
      severity:"severity" in fixture ? fixture.severity : 1,
      action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
