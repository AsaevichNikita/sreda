import fs from "node:fs/promises";
import path from "node:path";
import {isMap,isScalar,isSeq,parseDocument,type Node,type YAMLMap} from "yaml";
import {execute,killTree} from "./process";
import {within,exists} from "./workspace";
import {nearest} from "./yaml-enum-actions";
import type {HelmCode} from "../shared/helm-chart-help";
import type {Diagnostic} from "../shared/types";

const patterns:[RegExp,HelmCode][]=[
  [/dependencies are not valid in the Chart file|chart type is not valid in apiVersion/,"v2"],
  [/apiVersion .*not valid|apiVersion is required|unsupported chart version/,"api"],
  [/chart(?:\.metadata\.)?name .*invalid|chart name .*invalid|name .*not allowed|metadata.name is required/,"name"],
  [/type must be application or library/,"type"],[/type string but it's of type/,"string"],
  [/less than or equal to "0.0.0-0"/,"minimum"],[/not a valid SemVer|metadata.version .*invalid|version is required/,"semver"],
  [/each maintainer requires a name|maintainer entry is empty|maintainers must not contain/,"maintainer"],
  [/invalid email/,"email"],[/invalid (?:source |icon )?url/i,"url"],[/disallowed characters in the alias/,"alias"],
  [/missing .*dependencies|missing in charts\/ directory/,"dependency"],
  [/function "[^"]+" not defined/,"function"],[/unexpected EOF/,"end"],[/unexpected \{\{end\}\}/,"extra"],
  [/no template .* associated with template|template "[^"]+" not defined/,"include"],
  [/nil pointer evaluating/,"nil"],[/index out of range/,"index"],[/wrong number of args/,"arity"],
  [/expected string; found|wrong type for value/,"argument"],[/undefined variable/,"variable"],
  [/range can't iterate over/,"range"],[/non executable command in pipeline/,"pipeline"],
  [/unclosed left paren|unexpected right paren/,"paren"],[/unclosed action|unexpected "}" in operand/,"delimiter"],
  [/unexpected "=" in operand/,"assignment"],[/parse error at/,"syntax"],[/unable to parse YAML|YAML parse error/,"yaml"],
];
const fields:Partial<Record<HelmCode,string>>={api:"apiVersion",v2:"apiVersion",name:"name",type:"type",minimum:"version",semver:"version",dependency:"dependencies",alias:"dependencies",maintainer:"maintainers",email:"maintainers"};
function metadataSite(text:string,code:HelmCode,message:string){
  const root=parseDocument(text,{logLevel:"silent"}).contents;
  if(!isMap(root))return;
  const key=code==="string"?(/appVersion should/.test(message)?"appVersion":"version"):
    code==="url"?(/icon url/i.test(message)?"icon":/maintainer/i.test(message)?"maintainers":"sources"):fields[code];
  if(!key)return;
  let node=root.get(key,true) as Node|undefined;
  if(isSeq(node)){
    const matching=node.items.flatMap(item=>{
      if(isScalar(item) && (code==="maintainer" && item.value==null || typeof item.value==="string" && message.includes("'"+item.value+"'")))return [item];
      if(!isMap(item))return [];
      if(code==="maintainer" && !item.get("name"))return [item as Node];
      const prop=code==="alias"?"alias":code==="email"?"email":code==="url"?"url":"name";
      const field=item.get(prop,true);
      return isScalar(field) && (message.includes("'"+field.value+"'") || code==="alias" && message.includes('"'+item.get("name")+'"'))?[field]:[];
    });
    if(matching.length===1)node=matching[0];
  }
  if(!node?.range)return;
  const [start,end]=node.range,line=text.slice(0,start).split("\n").length,column=start-text.lastIndexOf("\n",start-1);
  const raw=text.slice(start,end);
  let replace:string|undefined;
  const quote=/^['"]/.exec(raw)?.[0]??"", value=isScalar(node)?String(node.value):"";
  const simple=raw===quote+value+quote;
  const sem=/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(value);
  if(code==="string" && key==="appVersion" && !quote && !/[\r\n]/.test(raw))replace=JSON.stringify(raw);
  if((code==="semver"||code==="string") && key==="version" && sem && sem.slice(1).every(n=>!n||n==="0"||!n.startsWith("0")))
    replace=JSON.stringify([sem[1],sem[2]??"0",sem[3]??"0"].join("."));
  if(simple && (code==="v2" || code==="api"))replace=quote+"v2"+quote;
  if(simple && code==="type"){const s=nearest(value,["application","library"]);if(s)replace=quote+s+quote;}
  return {line,column,length:raw.split(/\r?\n/)[0].length,replace:replace!==raw?replace:undefined};
}
const functions=["upper","lower","quote","squote","include","required","default","toYaml","fromYaml","toJson","nindent","indent","printf","trunc","trimSuffix","dict","list","index","range","replace","tpl"];
export async function inspectHelm(root:string,file:string,helm:string,signal:AbortSignal){
  let dir=path.dirname(await within(root,file));
  while(!await exists(path.join(dir,"Chart.yaml"))){
    if(dir===root || dir===path.dirname(dir))throw Error("Chart.yaml missing");
    dir=path.dirname(dir);
  }
  const chart=await within(root,path.join(dir,"Chart.yaml")),stamp=(await fs.stat(chart)).mtimeMs;
  const text=await fs.readFile(chart,"utf8"),meta=parseDocument(text,{logLevel:"silent"}).contents;
  const metadata:YAMLMap|undefined=isMap(meta)?meta:undefined;
  const chartName=metadata?.get("name");
  const started=Date.now(),items:Diagnostic[]=[],seen=new Set<string>();
  const run=async(args:string[])=>{
    signal.throwIfAborted();
    let stop:(()=>void)|undefined;
    try{return await execute(helm,args,dir,{spawned:child=>{
      stop=()=>{void killTree(child).catch(()=>{});};
      signal.addEventListener("abort",stop,{once:true});
      if(signal.aborted)stop();
    }});}finally{if(stop)signal.removeEventListener("abort",stop);}
  };
  async function add(message:string,severity:Diagnostic["severity"],reported=""){
    message=message.trim();if(!message)return;
    let code=patterns.find(([pattern])=>pattern.test(message))?.[1]??"other";
    const loc=/(?:^|[\s(])([^()\r\n]*?\/(?:templates|charts)\/[^():\r\n]+):(\d+)(?::(\d+))?/.exec(message);
    let target=chart, row=1,column=1,targetStamp=stamp,raw=text,replace:string|undefined,length=1;
    const loader=async(rel:string)=>{
      if(!/^(templates|charts)\//.test(rel) || rel.split(/[\\/]/).includes(".."))return false;
      try{
        const dest=await within(dir,path.join(dir,rel)),st=await fs.stat(dest);
        if(!st.isFile() || st.size>4_000_000 || st.mtimeMs>started)return false;
        const contents=await fs.readFile(dest,"utf8");
        if((await fs.stat(dest)).mtimeMs!==st.mtimeMs)return false;
        target=dest;targetStamp=st.mtimeMs;raw=contents;return true;
      }catch{return false;}
    };
    const logical=loc && typeof chartName==="string" && loc[1].includes(chartName+"/")?
      loc[1].slice(loc[1].indexOf(chartName+"/")):undefined;
    if(logical && logical.split("/")[0]===chartName && await loader(logical.slice(logical.indexOf("/")+1))){
      row=Math.max(1,Math.min(Number(loc![2]),raw.split("\n").length));
      const line=raw.split(/\r?\n/)[row-1]??"";
      column=loc![3]?Buffer.from(line).subarray(0,Number(loc![3])-1).toString().length+1:1;
      if(/execution error at/.test(message)){
        if(/\brequired\s/.test(line))code="required";
        else if(/\bfail\s/.test(line))code="fail";
      }
      const fn=code==="function"?/function "(\w+)" not defined/.exec(message)?.[1]:undefined;
      if(fn){
        const tokens=[...line.matchAll(/\{\{-?\s*(\w+)|\|\s*(\w+)/g)].filter(m=>(m[1]??m[2])===fn);
        if(tokens.length===1){column=tokens[0].index!+tokens[0][0].lastIndexOf(fn)+1;length=fn.length;replace=nearest(fn,functions);}
      }
      const numeric=code==="argument"?/expected string; found (-?\d+(?:\.\d+)?)\b/.exec(message)?.[1]:undefined;
      if(numeric){
        const at=[column-1,column].find(i=>line.slice(i,i+numeric.length)===numeric &&
          !/[\w.]/.test(line[i-1]??"") && !/[\w.]/.test(line[i+numeric.length]??""));
        if(at!==undefined){column=at+1;replace=JSON.stringify(numeric);length=numeric.length;}
      }
    }else if(reported.startsWith("templates/") && reported!=="templates/")await loader(reported);
    else{
      const at=metadataSite(text,code,message);
      if(at){row=at.line;column=at.column;length=at.length;replace=at.replace;}
    }
    const key=JSON.stringify([target,row,column,code,code==="other"?message:""]);
    if(seen.has(key))return;
    seen.add(key);
    const line=raw.split(/\r?\n/)[row-1]??"";
    column=Math.min(column,line.length+1);
    items.push({source:"Helm CLI",code,severity,message,path:target,line:row,column,endColumn:column+length,
      buildSourceStamp:targetStamp,reportedSourceLine:line,
      helmEdit:replace?{start:column-1,end:column-1+length,replacement:replace,ru:"Заменить на "+replace,en:"Replace with "+replace}:undefined});
  }
  const lint=await run(["lint","."]);
  signal.throwIfAborted();
  const log=lint.stdout+"\n"+lint.stderr;
  for(const match of log.matchAll(/^\[(WARNING|ERROR)\] ([^\r\n]*?): ([\s\S]*?)(?=\r?\n(?:\[|==>|\d+ chart|Error:)|$(?![\s\S]))/gm)){
    if(match[3].trim()==="unable to load chart" && items.length)continue;
    await add(match[3],match[1]==="ERROR"?"error":"warning",match[2]);
  }
  if(lint.code!==0 && !items.length)await add(log,"error");
  // Library charts are lintable but are not installable release roots.
  if(metadata?.get("type")!=="library"){
    const render=await run(["template","sreda-preview","."]);
    if(render.code!==0){
      const message=render.stderr.replace(/^Error:\s*/,"").replace(/\r?\n\s*Use --debug flag[\s\S]*/,"").trim();
      if(!items.length || /\/templates\/.+:\d+/.test(message) || !items.some(i=>i.severity==="error"))await add(message,"error");
    }
  }
  if(signal.aborted || (await fs.stat(chart)).mtimeMs!==stamp)return null;
  return {path:chart,stamp,items};
}
