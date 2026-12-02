import samples from "../../src/shared/stdio-examples.json" with {type:"json"};
import cases from "./stdio-cases.json" with {type:"json"};
import inputs from "./stdio-inputs.json" with {type:"json"};
import type { ExampleSuite } from "./native-example";

export function stdioSuite(language:"c"|"cpp"): ExampleSuite {
  return {name:"stdio-"+language,language,inputs,undo:"array-width",warningFlags:["-Wformat=2"],
    examples:Object.entries(samples).flatMap(([code,group])=>group.map(sample=>{
      const fixture = cases[sample.id as keyof typeof cases];
      const program = (source:string)=>source+"\nint main(void) { return ("+fixture.check+") ? 0 : 1; }\n";
      return {...sample,code,severity:2,action:"action" in fixture ? fixture.action : undefined,
        bad:program(sample.before),good:program(sample.after)};
    }))};
}
