import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {cases} from "./gitlab-pipeline-cases.mjs";

const bin=path.resolve(process.env.SREDA_GITLAB_CI_LOCAL ??
  ".tools/gitlab-ci-local-verifier/node_modules/gitlab-ci-local/dist/index.js");
const env={...process.env};
if(process.platform==="win32"){
  const git=path.join(process.env.ProgramFiles??"C:/Program Files","Git");
  const pathKey=Object.keys(env).find(key=>key.toLowerCase()==="path")??"Path";
  env[pathKey]=[path.join(git,"bin"),path.join(git,"usr/bin"),env[pathKey]].join(path.delimiter);
}
const run=(command,args,cwd)=> {
  const result=spawnSync(command,args,{cwd,env,encoding:"utf8",timeout:12000,windowsHide:true});
  if(result.error)throw result.error;
  return result;
};
const message={
  "stage-missing": /stage:\S+ not found/,
  "needs-missing": /needs: .*could not be found/,
  "needs-later": /needs: .*future stage/,
  "dependencies-missing": /dependencies: .*cannot be found/,
  "dependencies-stage": /dependencies: .*future stage/,
  "extends-missing": /is unspecified, used by .* extends/,
  "extends-cycle": /circular dependency detected in/,
  "local-include": /Local include file cannot be found/,
};
const excluded=new Set(["sibling-artifact","artifact-subset","extends-limit"]);
let verified=0;
const scratch=await fs.mkdtemp(path.resolve(".sreda/gitlab-ci-local-"));
for(const c of cases.filter(c=>!excluded.has(c.id))){
  const root=path.join(scratch,c.id);
  await fs.mkdir(path.join(root,"ci"),{recursive:true});
  const entry=path.join(root,".gitlab-ci.yml");
  await fs.writeFile(entry,c.before);
  for(const [file,content] of Object.entries(c.files??{}))await fs.writeFile(path.join(root,file),content);
  if(c.files){
    assert.equal(run("git",["init","--quiet"],root).status,0);
    assert.equal(run("git",["-c","core.autocrlf=false","add","."],root).status,0);
  }
  const inspect=()=>run(process.execPath,[bin,"--validate-dependency-chain"],root);
  const before=inspect();
  assert.equal(before.status,1,c.id+" "+before.stderr);
  assert.match(before.stderr,message[c.code],c.id);
  await fs.writeFile(entry,c.after);
  if(c.afterFile)await fs.writeFile(path.join(root,c.source),c.afterFile);
  const after=inspect();
  assert.equal(after.status,0,c.id+" "+after.stderr);
  verified++;
}
console.log(JSON.stringify({verified,excluded:[...excluded]}));
