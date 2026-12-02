import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {logstashCases,logstashFixtureInput} from "./logstash-fixtures";

const version="9.5.7";
const distribution=path.resolve(".sreda/diagnostic-sources","logstash-"+version);
const digest="24f07647b3e5901fc1c7eddff82cb89d2791a30278af34cbecf6c23dcf8ac379";
const home=path.join(distribution,"logstash-"+version);
const archive=path.join(distribution,"logstash.zip");
const verify=(file:string)=>new Promise<string>((resolve,reject)=>{
  const hash=createHash("sha256"),source=fs.createReadStream(file);
  source.on("error",reject);
  source.on("data",block=>hash.update(block));
  source.on("end",()=>resolve(hash.digest("hex")));
});
assert.equal(await verify(archive),digest,"Use the pinned official Windows distribution");
assert.match(fs.readFileSync(path.join(home,"logstash-core/versions-gem-copy.yml"),"utf8"),/^logstash:\s*9\.5\.7\s*$/m);

const stage=fs.mkdtempSync(path.resolve(".sreda/logstash-native-"));
const report=path.join(stage,"report.json");
const input=path.join(stage,"fixtures.json");
const generate=process.argv.includes("--generate");
if(!generate)fs.writeFileSync(input,JSON.stringify(logstashFixtureInput));
const java=path.join(home,"jdk","bin",process.platform==="win32"?"java.exe":"java");
const env={...process.env,BUNDLE_GEMFILE:path.join(home,"Gemfile")};
delete (env as NodeJS.ProcessEnv).JDK_JAVA_OPTIONS;
delete (env as NodeJS.ProcessEnv).JAVA_TOOL_OPTIONS;
const result=spawnSync(java,[
  "-Xmx1024m","-Dfile.encoding=UTF-8","-Djruby.home="+path.join(home,"vendor/jruby"),
  "--add-opens=java.base/java.io=ALL-UNNAMED","--add-opens=java.base/java.nio.channels=ALL-UNNAMED",
  "-cp",[path.join(home,"vendor/jruby/lib/jruby.jar"),path.join(home,"logstash-core/lib/jars/*")].join(path.delimiter),
  "org.jruby.Main","-I"+path.join(home,"lib"),"-I"+path.join(home,"logstash-core/lib"),
  path.resolve("scripts/diagnostics/logstash-native.rb"),generate?"catalog":"verify",input,report,
],{env,cwd:stage,encoding:"utf8",timeout:240000,maxBuffer:16*1024*1024,windowsHide:true});
const log=(result.stdout??"")+(result.stderr??"");
fs.writeFileSync(path.join(stage,"tool.log"),log);
if(result.error || result.status!==0)throw Error(result.error?.message??log.split(/\r?\n/).slice(-24).join("\n"));
const checked=JSON.parse(fs.readFileSync(report,"utf8"));
if(generate){
  fs.writeFileSync("src/shared/logstash-plugins.json",JSON.stringify(checked.schema,null,2)+"\n");
  fs.writeFileSync("scripts/diagnostics/logstash-plugin-cases.json",JSON.stringify(checked.cases,null,2)+"\n");
  console.log(Object.keys(checked.schema).length,"plugin configurations;",Object.keys(checked.cases).length,"verified plugin setting cases");
}else{
  assert.equal(Object.keys(checked).length,logstashCases.length);
  const {logstashIssues}=await import("../../src/main/logstash");
  for(const c of logstashCases){
    const issue=logstashIssues(c.before).find(item=>item.code===c.code);
    assert(issue,c.code+" missing");
    assert(!logstashIssues(c.after).some(item=>item.code===c.code),c.code+" remained");
    if(c.fix)assert.deepEqual({ru:issue.fix?.ru,en:issue.fix?.en},c.fix,c.code+" quick fix");
  }
  const files=JSON.parse(fs.readFileSync("scripts/diagnostics/logstash-inputs.json","utf8")) as string[];
  const hashes=Object.fromEntries(await Promise.all(files.map(async file=>[file,await verify(file)])));
  const receipts=path.resolve(".sreda/diagnostic-audit");
  fs.mkdirSync(receipts,{recursive:true});
  const temporary=path.join(stage,"evidence.json");
  fs.writeFileSync(temporary,JSON.stringify({version,distribution:digest,hashes,checked,
    keyboard:logstashCases.filter(test=>test.fix).map(test=>test.code)},null,2));
  fs.renameSync(temporary,path.join(receipts,"logstash-native.json"));
  console.log(logstashCases.length,"pairs checked with the pinned compiler grammar or plugin validators");
}
