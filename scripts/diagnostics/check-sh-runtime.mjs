import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {cases} from "./shell-portability-evidence.mjs";

const gitTools=process.platform==="win32"?path.join(process.env.ProgramFiles??"C:/Program Files","Git","usr","bin"):"";
const bash=process.env.SREDA_TEST_BASH??(gitTools?path.join(gitTools,"bash.exe"):"bash");
const dash=process.env.SREDA_TEST_DASH??(gitTools?path.join(gitTools,"dash.exe"):"dash");
const env={...process.env,LC_ALL:"C"};
delete env.BASH_ENV;delete env.ENV;delete env.SHELLOPTS;delete env.PORT;
if(gitTools)env.PATH=gitTools+path.delimiter+process.env.PATH;
const scratch=await fs.mkdtemp(path.resolve(".sreda/sh-runtime-"));
const run=(cmd,args,input,cwd=scratch,extra={})=>{
  const r=spawnSync(cmd,args,{input,cwd,env:{...env,...extra},encoding:"utf8",timeout:5000});
  if(r.error || r.status===null)throw Error(r.error?.message??r.signal);
  return {status:r.status,stdout:r.stdout,stderr:r.stderr};
};
for(const c of cases){
  const result=run(dash,["-n"],c.after);
  assert.equal(result.status,0,c.code+" "+result.stderr);
}

// Execute only selected in-repo examples. Give streams and glob expansions
// real inputs, then compare stdout, stderr, exit status and the log file.
const scenarios={
  SC3007:[{}],SC3010:[{arg:"settings.ini"},{arg:"absent"}],SC3014:[{arg:"prod"},{arg:""}],
  SC3016:[{env:{PORT:""}},{}],SC3017:[{arg:"settings.ini"},{arg:"absent"}],
  SC3020:[{log:"run#1.log"}],SC3021:[{}],SC3024:[{}],SC3026:[{}],SC3029:[{}],SC3034:[{}],
  SC3046:[{}],SC3048:[{tail:'kill -s TERM "$$"'}],SC3049:[{tail:'kill -s TERM "$$"'}],
  SC3061:[{input:"  C:\\lab\\input  \n"},{input:"\n"}],
};
let comparisons=0;
for(const c of cases.filter(c=>c.fix)){
  assert.ok(scenarios[c.code],c.code);
  for(const scenario of scenarios[c.code]){
    const outputs=[];
    for(const [exe,script] of [[bash,c.before],[dash,c.after]]){
      const dir=await fs.mkdtemp(path.join(scratch,c.code+"-"));
      await Promise.all([["settings.ini","hello world\n"],["settings.sh","printf 'loaded\\n'\n"],["log-0",""],["log-1",""]]
        .map(([name,text])=>fs.writeFile(path.join(dir,name),text)));
      const prelude='collect() { printf "out:%s\\n" "$*"; printf "err\\n" >&2; }\n';
      const result=run(exe,["-c",prelude+script+(scenario.tail??""),"fixture",scenario.arg??""],scenario.input??"",dir,scenario.env);
      assert.equal(result.status,0,c.code+" "+result.stderr);
      const file=await fs.readFile(path.join(dir,scenario.log??"run.log"),"utf8").catch(e=>{if(e.code!=="ENOENT")throw e;return null;});
      outputs.push({...result,file});
    }
    assert.deepEqual(outputs[1],outputs[0],c.code);
    comparisons++;
  }
}
console.log(JSON.stringify({dashParsed:cases.length,fixes:Object.keys(scenarios).length,comparisons}));
