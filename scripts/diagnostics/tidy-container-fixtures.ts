import examples from "../../src/shared/tidy-container-examples.json" with {type:"json"};
import cases from "./tidy-container-cases.json" with {type:"json"};
import inputs from "./tidy-container-inputs.json" with {type:"json"};
import type {ExampleSuite} from "./native-example";

export const containerSuites:ExampleSuite[] = Object.entries(examples).map(([code,example]) => {
  const fixture = cases[code as keyof typeof cases];
  const main = "\nint main() { return ("+fixture.check+") ? 0 : 1; }\n";
  return {name:"tidy-cpp-"+code,language:"cpp",tidyRule:code,inputs,
    undo:code === "bugprone-unique-ptr-array-mismatch" ? code : "",
    examples:[{...example,id:code,code,severity:code.startsWith("modernize-") ? 4 : 2,
      bad:example.before+main,good:example.after+main,action:"action" in fixture ? fixture.action : undefined,
      selectActionRu:"selectActionRu" in fixture ? fixture.selectActionRu : undefined}]};
});
