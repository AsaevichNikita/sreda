import examples from "../../src/shared/clang-flow-examples.json" with {type:"json"};
import cases from "./clang-flow-cases.json" with {type:"json"};

export const flowCases=Object.entries(examples).map(([code,example])=>{
  const fixture=cases[code as keyof typeof cases];
  const check="return ("+fixture.check+") ? 0 : 1;";
  const main=fixture.language==="c"?"\nint main(void) { "+check+" }\n":"\nint main() { try { "+check+" } catch (...) { return 2; } }\n";
  return {...example,...fixture,code,bad:example.before+main,good:example.after+main};
});
