import samples from "../../src/shared/cpp-optional-variant-examples.json" with {type:"json"};
import cases from "./cpp-optional-variant-cases.json" with {type:"json"};
import inputs from "./cpp-optional-variant-inputs.json" with {type:"json"};
import type {ExampleSuite} from "./native-example";

export const optionalVariantSuite:ExampleSuite = {
  name:"cpp-optional-variant",language:"cpp",inputs,undo:"optional-array",
  examples:Object.entries(samples).flatMap(([code,items])=>items.map(item=>{
    const fixture = cases[item.id as keyof typeof cases];
    const main = "\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
    return {...item,code,documentation:("documentation" in item ? item.documentation : undefined) ?? "https://eel.is/c++draft/"+item.section,
      action:"action" in fixture?fixture.action:undefined,editCount:"editCount" in fixture?fixture.editCount:undefined,
      bad:item.before+main,good:item.after+main};
  })),
};
