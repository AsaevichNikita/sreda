import { test } from "@playwright/test";
import { conceptSuite } from "../../scripts/diagnostics/cpp-concept-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("a failing noexcept requirement is explained through overloaded calls and class templates", async () => {
  const sample = conceptSuite.examples.find(s=>s.id === "throwing-operation")!;
  const contexts = [
    {name:"call",code:"ovl_no_viable_function_in_call",
      use:"template<Reliable T> int read(T value){return value.get();}\nint result(){return read(Item{});}"},
    {name:"class",code:"template_arg_list_constraints_not_satisfied",
      use:"template<Reliable T> struct Reader {T value;};\nint result(){return Reader<Item>{}.value.get();}"},
  ];
  const examples = contexts.map(({name,code,use})=>{
    const program = (snippet:string)=>snippet.replace("static_assert(Reliable<Item>);",use)+
      "\nint main(){return result()==42 ? 0 : 1;}\n";
    return {...sample,id:name,code,bad:program(sample.before),good:program(sample.after)};
  });
  await checkExampleUi({...conceptSuite,name:"cpp-concept-contexts",examples});
});
