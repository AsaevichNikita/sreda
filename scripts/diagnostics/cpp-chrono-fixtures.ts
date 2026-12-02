import samples from "../../src/shared/cpp-chrono-examples.json" with {type:"json"};
import cases from "./cpp-chrono-cases.json" with {type:"json"};
import inputs from "./cpp-chrono-inputs.json" with {type:"json"};
import type {ExampleSuite} from "./native-example";

export const chronoSuite:ExampleSuite = {
  name:"cpp-chrono",language:"cpp",inputs,undo:"duration-coarsening",
  examples:Object.entries(samples).flatMap(([code,items])=>items.map(item=>{
    const fixture = cases[item.id as keyof typeof cases];
    const main = "\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...item,code,documentation:"https://eel.is/c++draft/"+item.section,
      action:"action" in fixture?fixture.action:undefined,bad:item.before+main,good:item.after+main};
  })),
};
