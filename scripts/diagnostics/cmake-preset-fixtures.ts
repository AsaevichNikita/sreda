import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
export type PresetCase={id:string;code:string;ptr:string;op:string;value?:unknown;good?:unknown;fix?:string};
export const hash=(data:string|Buffer)=>createHash("sha256").update(data).digest("hex");
export const basePreset={
  version:8,include:["presets/shared.json"],
  configurePresets:[
    {name:"dev",generator:"Ninja",binaryDir:"${sourceDir}/out/dev",inherits:"base"},
    {name:"other",generator:"Ninja",binaryDir:"${sourceDir}/out/other",inherits:"base",cacheVariables:{RESULT:"43"}},
    {name:"base",hidden:true,cacheVariables:{RESULT:"42"}},
  ],
  buildPresets:[{name:"build",configurePreset:"dev"}],testPresets:[{name:"test",configurePreset:"dev"}],
  packagePresets:[{name:"pack",configurePreset:"dev"}],
  workflowPresets:[{name:"ci",steps:[{type:"configure",name:"dev"},{type:"build",name:"build"}]}],
};
export function source(c:PresetCase,broken:boolean) {
  const obj=structuredClone(basePreset);
  const keys=c.ptr.slice(1).split("/"),key=keys.pop()!;
  if (broken || Object.hasOwn(c,"good")) {
    let n:any=obj;
    for (const k of keys) n=n[k]??={};
    if (!broken && c.op==="prop") Object.assign(n[key],c.good);
    else if (!broken) n[key]=c.good;
    else if (c.op==="set") n[key]=c.value;
    else if (c.op==="rename") {n[String(c.value)]=n[key];delete n[key];}
    else if (c.op==="delete") delete n[key];
    else if (c.op==="prop") Object.assign(n[key],c.value);
  }
  let text=JSON.stringify(obj,null,2)+"\n";
  if (broken && c.op==="raw") text=text.replace('"version": 8,',
    c.value==="duplicate"?'"version": 8, "version": 8,':c.value==="comma"?'"version": 8':'/* sample */ "version": 8,');
  return text;
}
export async function presetProject(root:string) {
  await fs.mkdir(path.join(root,"presets"),{recursive:true});
  const files:Record<string,string>={
    "presets/shared.json":'{"version":6,"configurePresets":[{"name":"shared-base","hidden":true}]}\n',
    "presets/child.json":'{"version":6,"configurePresets":[{"name":"child","hidden":true,"inherits":"shared-base"}]}\n',
    "CMakePresets.json":JSON.stringify(basePreset,null,2)+"\n",
    "CMakeLists.txt":`cmake_minimum_required(VERSION 3.21...4.5)
project(preset_demo LANGUAGES C CXX)
add_executable(demo main.cpp result.c)
target_compile_definitions(demo PRIVATE RESULT=${"${RESULT}"})
`,
    "main.cpp":'#include <cstdio>\nextern "C" int result();\nint main(){ std::printf("preset-%d\\n", result()); }\n',
    "result.c":"int result(void){ return RESULT; }\n",
  };
  await Promise.all(Object.entries(files).map(([name,text])=>fs.writeFile(path.join(root,name),text)));
}
