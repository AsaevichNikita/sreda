import fs from "node:fs/promises";
import {isMap,isSeq,isScalar,isNode,parseDocument,LineCounter,type Node,type YAMLMap} from "yaml";
import {readText} from "./workspace";
import {execute,killTree} from "./process";
import {nearest} from "./yaml-enum-actions";
import {configCode} from "../shared/prometheus-config-help";
import type {Diagnostic} from "../shared/types";

interface Field {key:string; node:Node; parent:YAMLMap; section:string[]}
function fields(node:unknown,section:string[]=[],out:Field[]=[]):Field[] {
  if(isMap(node))for(const {key,value} of node.items){
    if(!isScalar(key) || !isNode(value))continue;
    const name=String(key.value);
    out.push({key:name,node:value,parent:node,section});fields(value,[...section,name],out);
  }else if(isSeq(node))for(const child of node.items)fields(child,section,out);
  return out;
}
const authKeys:Record<string,string[]>={
  "auth-conflict":["basic_auth","oauth2","bearer_token","bearer_token_file"],
  "token-source":["bearer_token","bearer_token_file"],
  "password-source":["password","password_file","password_ref"],
  "username-source":["username","username_file","username_ref"],
  "credential-source":["credentials","credentials_file","credentials_ref"],
  "tls-ca-source":["ca","ca_file","ca_ref"],
};
function locate(code:string,message:string,root:unknown) {
  const all=fields(root),jobs=isMap(root)?root.get("scrape_configs",true):null;
  const jobName=/job name "([^"]+)"/.exec(message)?.[1];
  const named=isSeq(jobs)?jobs.items.filter(job=>isMap(job) && job.get("job_name")===jobName):[];
  const scope=named.length===1?fields(named[0]):all;
  let candidates:Node[]=[],replacement:string|undefined;
  const pick=(test:(f:Field)=>boolean)=>scope.filter(test).map(f=>f.node);
  const exact=(key:string,value:string|undefined)=>pick(f=>f.key===key && isScalar(f.node) && f.node.value===value);
  const entries=(key:string)=>scope.filter(f=>f.key===key && isSeq(f.node)).flatMap(f=>isSeq(f.node)?f.node.items.filter(isNode):[]);
  const val=(node:unknown)=>isScalar(node)?String(node.value):"";
  if(code==="timeout"){
    const global=isMap(root)?root.get("global",true):undefined;
    const job=jobName?named[0]:global;
    if(isMap(job)){
      const timeout=job.get("scrape_timeout",true);
      const interval=job.get("scrape_interval")??(isMap(global)?global.get("scrape_interval"):undefined)??"1m";
      if(isScalar(timeout) && typeof interval==="string" && /^(?:\d+(?:ms|[ywdhms]))+$/.test(interval)){
        candidates=[timeout];replacement=interval;
      }else candidates=[job];
    }
  }else if(code==="dup-job" && isMap(named[1]))candidates=[named[1].get("job_name",true) as Node];
  else if(code==="job-name" && isSeq(jobs)){
    const job=jobs.items.find(j=>isMap(j) && !j.get("job_name"));
    if(isMap(job))candidates=[job.get("job_name",true) as Node??job];
  }else if(code==="target"){
    const addr=/"([^"]+)" is not a valid hostname/.exec(message)?.[1];
    for(const job of isSeq(jobs)?jobs.items:[]){
      if(!isMap(job))continue;
      const targets=fields(job).filter(f=>f.section.join(".")==="static_configs" && f.key==="targets");
      for(const field of targets)if(isSeq(field.node))for(const item of field.node.items){
        if(!isScalar(item) || item.value!==addr)continue;
        candidates.push(item);
        const url=/^(https?):\/\/([\w.-]+(?::\d+)?|\[[a-f\d:]+\](?::\d+)?)$/i.exec(addr??"");
        if(url && url[1]===(job.get("scheme")??"http"))replacement=url[2];
      }
    }
  }else if(code==="duration"){
    const token=/in duration "([^"]+)"/.exec(message)?.[1];
    candidates=pick(f=>/(?:timeout|interval|duration)$/.test(f.key) && val(f.node)===token);
    const amount=/^(\d+)(secs?|seconds?|mins?|minutes?|hours?)$/.exec(token??"");
    if(amount)replacement=amount[1]+amount[2][0];
  }else if(code==="protocol"){
    const token=/unknown scrape protocol ([\w.]+)/.exec(message)?.[1];
    candidates=message.includes("invalid fallback_scrape_protocol")?exact("fallback_scrape_protocol",token):
      entries("scrape_protocols").filter(n=>val(n)===token);
    if(token)replacement=nearest(token,/supported: \[([^\]]+)\]/.exec(message)?.[1].split(" ")??[]);
  }else if(code==="dup-protocol")candidates=pick(f=>f.key==="scrape_protocols" && isSeq(f.node) && new Set(f.node.items.map(val)).size<f.node.items.length);
  else if(code==="action" || code==="role"){
    const token=/"([^"]+)"/.exec(message)?.[1];
    candidates=scope.filter(f=>f.key===code && val(f.node)===token && (code==="action"?f.section.some(s=>s.endsWith("relabel_configs")):f.section.includes("kubernetes_sd_configs"))).map(f=>f.node);
    if(token)replacement=nearest(token,(code==="role"?"node pod service endpoints endpointslice ingress":"replace keep drop keepequal dropequal hashmod labelmap labeldrop labelkeep lowercase uppercase").split(" "));
  }else if(authKeys[code]){
    const keys=authKeys[code];
    const parents=new Set(scope.filter(f=>keys.includes(f.key) && keys.filter(k=>f.parent.has(k)).length>1).map(f=>f.parent));
    candidates=[...parents].map(p=>p.get(keys.find(k=>p.has(k))!,true) as Node);
  }else{
    const matches=(f:Field)=>{
      const {key,parent,section}=f,action=String(parent.get("action")??"replace");
      switch(code){
        case "modulus": return key==="action" && action==="hashmod" && !parent.get("modulus");
        case "relabel-target": return key==="action" && message.includes("for "+action+" action") && !parent.get("target_label");
        case "equal-fields": return message.startsWith(action+" action") && !["action","source_labels","target_label"].includes(key);
        case "label-fields": return message.startsWith(action+" action") && !["action","regex"].includes(key);
        case "case-fields": return key==="replacement" && message.endsWith("for "+action+" action");
        case "regex": return key==="regex" && section.some(s=>s.endsWith("relabel_configs"));
        case "auth-basic": return section.at(-1)==="authorization" && key==="type" && val(f.node).toLowerCase()==="basic";
        case "tls-keypair": return section.at(-1)==="tls_config" && ["cert","cert_file","key","key_file"].includes(key) &&
          !(["key","key_file"].some(k=>parent.has(k)) && ["cert","cert_file"].some(k=>parent.has(k)));
        case "oauth-id": case "oauth-url": return key==="oauth2" && isMap(f.node) && !f.node.get(code==="oauth-id"?"client_id":"token_url");
        case "dns-port": return section.at(-1)==="dns_sd_configs" && key==="type" && val(f.node)!=="SRV" && !parent.get("port");
        case "dns-type": return section.at(-1)==="dns_sd_configs" && key==="type" && message.endsWith(" "+val(f.node));
        case "dns-names": return key==="names" && section.at(-1)==="dns_sd_configs" && isSeq(f.node) && !f.node.items.length;
        case "file-sd": return section.at(-1)==="file_sd_configs" && key==="files" && isSeq(f.node) && f.node.items.some(n=>message.includes('"'+val(n)+'"'));
        case "file-list": return section.at(-1)==="file_sd_configs" && key==="files" && isSeq(f.node) && !f.node.items.length;
        case "http-url": return key==="url" && section.at(-1)==="http_sd_configs" && !/^https?:\/\//i.test(val(f.node));
        case "selector-role": return key==="role" && section.at(-1)==="selectors" && section.includes("kubernetes_sd_configs");
        default: return false;
      }
    };
    candidates=pick(matches);
  }
  return candidates.length===1?{node:candidates[0],replacement}:{};
}
export async function inspectPromConfig(root:string,input:string,tool:string,signal:AbortSignal){
  const file=await readText(root,input);
  signal.throwIfAborted();
  let stop:(()=>void)|undefined;
  const result=await execute(tool,["check","config","--syntax-only",file.path],root,{spawned:child=>{
    stop=()=>{void killTree(child).catch(()=>{});};
    signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
  }}).finally(()=>{if(stop)signal.removeEventListener("abort",stop);});
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  const items:Diagnostic[]=[];
  if(result.code!==0){
    const log=(result.stderr||result.stdout).trim();
    const message=log.slice(log.indexOf("FAILED:")>=0?log.indexOf("FAILED:")+7:0).trim()
      .replace("parsing YAML file "+file.path+": ","") || "promtool exited with code "+result.code;
    const positions=new LineCounter(),doc=parseDocument(file.content,{lineCounter:positions,logLevel:"silent"});
    const kind=configCode(message),{node,replacement}=locate(kind,message,doc.contents);
    let {line,col}=node?.range?positions.linePos(node.range[0]):{line:Number(/\bline (\d+):/.exec(message)?.[1])||1,col:1};
    const lines=file.content.split(/\r?\n/);
    line=Math.max(1,Math.min(line,lines.length));
    let edit:Diagnostic["promEdit"];
    if(replacement && isScalar(node) && node.range){
      const token=String(node.value),raw=file.content.slice(node.range[0],node.range[1]);
      const quote=node.type==="QUOTE_DOUBLE"?'"':node.type==="QUOTE_SINGLE"?"'":"";
      if(raw===quote+token+quote && !raw.includes("\n")){
        col+=quote.length;
        edit={start:col-1,end:col-1+token.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
      }
    }
    items.push({source:"promtool",code:"config/"+kind,path:file.path,message,severity:"error",line,column:col,endColumn:edit?edit.end+1:col+1,
      buildSourceStamp:file.stamp,reportedSourceLine:lines[line-1],promEdit:edit});
  }
  return {path:file.path,stamp:file.stamp,items};
}
