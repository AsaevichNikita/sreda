import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { ToolRegistry } from "../src/main/tools";
import { editorProbe } from "../scripts/diagnostics/editor-probe";
import { execute } from "../src/main/process";
import { cFlowFix } from "../src/main/c-flow-fix";
import { flowExample } from "../src/shared/c-flow";

test("an empty C preamble preserves real diagnostics for an empty file or inactive declarations", async () => {
  await fs.mkdir(".sreda",{recursive:true});
  const root=await fs.mkdtemp(path.resolve(".sreda/c-preamble-"));
  const file=path.join(root,"example.c"), tools=new ToolRegistry(()=>({theme:"system",locale:"ru",fontSize:14,tools:{},recent:[]}));
  const cc=await tools.require("cc"), env=await tools.environment();
  await fs.writeFile(file,"");
  await fs.writeFile(path.join(root,"compile_commands.json"),JSON.stringify([{file,directory:root,arguments:[cc,"-std=c17","-pedantic-errors","-c",file]}]));
  const probe=await editorProbe(root,tools,"clangd");
  try {
    for (const [source,empty] of [
      ["int main(void) { return 0; }\n",false], ["/* int main(void) {} */\n",true],
      ["#if 0\nint n;\n#endif\n",true], ["#define F(x) ((x)+1)\n",true], ["int value;\n",false],
    ] as const) {
      await probe.closeFile(file);
      await fs.writeFile(file,source);
      const actual=await execute(cc,["-std=c17","-pedantic-errors","-fsyntax-only",file],root,{env});
      assert.equal(actual.code!==0,empty,actual.stderr);
      const issues=await probe.publish(file,"c",source);
      assert.equal(issues.some(d=>d.code==="-Wempty-translation-unit"),empty,JSON.stringify(issues));
    }
    const issues=await probe.publish(file,"c","int f(void){ break; return 0; }\n");
    assert.ok(issues.some(d=>d.code==="break_not_in_loop_or_switch"));
    assert.ok(!issues.some(d=>d.code==="-Wempty-translation-unit"));
  } finally { probe.close(); }
});

test("enum fixes decline ambiguous constants and names outside the visible scope", () => {
  const uri="file:///example.cpp";
  for (const declaration of ["enum class Mode { a=1, b=1 };", "namespace N { enum class Mode { a=1 }; }",
    "/* enum class Mode { a=1 }; */", "enum class Mode { a=1, b };", "#if 0\nenum class Mode { a=1 };\n#endif"]) {
    const lines=[...declaration.split("\n"),"Mode m = 1;"];
    const line=lines.length-1;
    const issue={ source:"clang",code:"init_conversion_failed",message:"Cannot initialize a variable of type 'Mode' with an rvalue of type 'int'",
      range:{start:{line,character:5},end:{line,character:6}} };
    assert.equal(cFlowFix(uri,lines,issue),undefined);
  }
});

test("generic redefinitions and conversions in an unrelated declaration retain their own advice", () => {
  const content="enum Direction { left, right };\nstruct Box { int member; };\nstruct Box { double member; };";
  for (const [code,message] of [["redefinition","Redefinition of 'Box'"],["init_conversion_failed","Cannot initialize a variable of type 'int' with an rvalue of type 'Box'"]]) {
    const reference = { provider:"clang",code,summary:"",url:"" };
    assert.equal(flowExample({ path:"x.cpp",reference,message,content,line:3,column:8 },"en"),undefined);
  }
});
