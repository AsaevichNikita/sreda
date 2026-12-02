import test from "node:test";
import assert from "node:assert/strict";
import {shellPortabilityActions} from "../src/shared/shell-portability";

const uri="file:///demo.sh";
function repair(line:string,token:string,code:string){
  const character=line.indexOf(token);
  assert.ok(character>=0);
  const [action]=shellPortabilityActions(uri,line,[{source:"shellcheck",code,range:{start:{line:0,character}}}]);
  const edit=action?.edit.changes[uri][0];
  return edit && line.slice(0,edit.range.start.character)+edit.newText+line.slice(edit.range.end.character);
}
test("stream rewrites preserve attached words, numeric arguments, filenames and comments",()=>{
  assert.equal(repair("collect 3&>run#1.log # keep","&>","SC3020"),"collect 3 >run#1.log 2>&1 # keep");
  assert.equal(repair("collect 3|& tee log","|&","SC3029"),"collect 3 2>&1 | tee log");
  assert.equal(repair("collect >& old.log; next",">&","SC3021"),"collect > old.log 2>&1; next");
  assert.equal(repair("collect &>run$index.log","&>","SC3020"),undefined);
});
test("preserve conditions and input handling when a local rewrite cannot express their meaning",()=>{
  assert.equal(repair('[[ "$tag" = *.dev ]]',"[[","SC3010"),undefined);
  assert.equal(repair("if [ -v items[0] ]; then echo set; fi","-v","SC3016"),undefined);
  assert.equal(repair("source ./setup.sh prod","source","SC3046"),undefined);
  assert.equal(repair("command read -r","read","SC3061"),undefined);
  assert.equal(repair("while read -r; do echo ok; done","read","SC3061"),"while IFS= read -r REPLY; do echo ok; done");
});
