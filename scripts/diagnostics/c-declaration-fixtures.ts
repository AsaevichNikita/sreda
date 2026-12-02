import examples from "../../src/shared/c-declaration-examples.json" with {type:"json"};
import cases from "./c-declaration-cases.json" with {type:"json"};
import inputs from "./c-declaration-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export const cDeclarationSuite:ExampleSuite = {
  name:"c-declarations",language:"c",inputs,undo:"atomic-inner-const",compilerFlags:["-Werror=unreachable-code-generic-assoc"],
  examples:Object.entries(examples).flatMap(([code,group])=>group.map(sample=>{
    const fixture = cases[sample.id as keyof typeof cases];
    const program = (snippet:string)=>snippet+"\nint main(void) { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...sample,code,action:"action" in fixture ? fixture.action : undefined,bad:program(sample.before),good:program(sample.after)};
  })),
};
