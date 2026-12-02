import fs from "node:fs/promises";
import {isMap,isScalar,isSeq,LineCounter,parseDocument} from "yaml";
import {within} from "./workspace";
import {execute,killTree} from "./process";
import {nearest} from "./yaml-enum-actions";
import {workflowCode,type WorkflowCode} from "../shared/actions-workflow-help";
import {checkLocalCalls,type WorkflowFinding} from "./actions-call";
import type {Diagnostic} from "../shared/types";

function callCorrection(code:WorkflowCode,message:string,line:string,column:number,usedNames:Set<string>){
  let token:string|undefined,replacement:string|undefined;
  if(code==="call-argument" && /is typed as string by reusable workflow/.test(message)){
    const start=column-1,scalar=/^(["']?)(true|false|null)\1(?=\s|[,}\]#]|$)/.exec(line.slice(start));
    if(scalar){
      const value=JSON.stringify("${{ '"+scalar[2]+"' }}");
      return {start,end:start+scalar[0].length,replacement:value,ru:"Заменить на "+value,en:"Replace with "+value};
    }
  }
  if(code==="call-input-name" || code==="call-secret-name"){
    token=/^(?:input|secret) "([\w-]+)"/.exec(message)?.[1];
    const names=message.split(". defined ")[1]?.match(/"[\w-]+"/g)?.map(key=>key.slice(1,-1))??[];
    if(token)replacement=nearest(token,names.filter(name=>!usedNames.has(name.toLowerCase())));
  }else if(code==="call-ref"){
    const local=/^reusable workflow call "(\.\/\.github\/workflows\/[\w.-]+\.ya?ml)@([^"\s]+)"/i.exec(message);
    if(local){token=local[1]+"@"+local[2];replacement=local[1];}
  }else if(code==="call-input-type"){
    token=/invalid value "([\w-]+)"/.exec(message)?.[1];
    if(token)replacement=nearest(token,["boolean","number","string"]);
  }else if(code==="dispatch-choice"){
    token=/^default value "([\w-]+)"/.exec(message)?.[1];
    const names=[...(message.split("in its options ")[1]??"").matchAll(/\\"([\w-]+)\\"/g)].map(m=>m[1]);
    if(token)replacement=nearest(token,names);
  }
  if(!token || !replacement || replacement===token)return;
  const quote=/^["']/.exec(line.slice(column-1))?.[0]??"";
  const start=column-1+quote.length,end=start+token.length;
  if(line.slice(start,end)!==token || (quote?line[end]!==quote:!/^([\s,:}\]#]|$)/.test(line.slice(end))))return;
  return {start,end,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
}
function correction(code:WorkflowCode,message:string,line:string,jobs:string[]){
  let token:string|undefined, names:string[]=[];
  if(code==="needs-ref"){
    const match=/job "([^"]+)" needs job "([^"]+)"/.exec(message);
    token=match?.[2];names=jobs.filter(name=>name.toLowerCase()!==match?.[1].toLowerCase());
  }else if(code==="context" || code==="function"){
    token=/undefined (?:variable|function) "(\w+)"/.exec(message)?.[1];
    names=[...(message.split(". available ")[1]??"").matchAll(/"(\w+)"/g)].map(m=>m[1]);
  }else if(code==="property"){
    token=/property "([\w-]+)"/.exec(message)?.[1];
    // Nested property types may contain unrelated keys. Only inspect this object's own fields.
    const object=message.split("in object type ")[1]??"";
    let depth=0,flat="";
    for(const ch of object){if(ch==="{")depth++;else if(ch==="}")depth--;else if(depth===1)flat+=ch;}
    names=[...flat.matchAll(/(?:^|;)\s*([\w-]+)\s*:/g)].map(m=>m[1]);
  }
  if(!token || !/^[\w-]+$/.test(token))return;
  const replacement=nearest(token,names);
  if(!replacement || replacement===token)return;
  const sites=[...line.matchAll(/[\w-]+/g)].filter(m=>m[0]===token);
  if(sites.length!==1)return;
  const start=sites[0].index!;
  return {start,end:start+token.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
}

export async function inspectWorkflow(root:string,input:string,tool:string,signal:AbortSignal){
  const file=await within(root,input),stamp=(await fs.stat(file)).mtimeMs,text=await fs.readFile(file,"utf8");
  signal.throwIfAborted();
  let stop:(()=>void)|undefined;
  const result=await execute(tool,["-format","{{json .}}","-shellcheck=","-pyflakes=",file],root,{spawned:child=>{
    stop=()=>{void killTree(child).catch(()=>{});};
    signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
  }}).finally(()=>{if(stop)signal.removeEventListener("abort",stop);});
  if(signal.aborted || (await fs.stat(file)).mtimeMs!==stamp)return null;
  if(result.code!==0 && result.code!==1 || !result.stdout.trim())throw Error(result.stderr.trim()||"actionlint: "+result.code);
  const findings:WorkflowFinding[]=JSON.parse(result.stdout)??[];
  if(result.code && !findings?.length)throw Error(result.stderr.trim()||"actionlint: "+result.code);
  const positions=new LineCounter();
  const lines=text.split(/\r?\n/),map=parseDocument(text,{logLevel:"silent",lineCounter:positions}).get("jobs",true);
  if(isMap(map))await checkLocalCalls(root,file,map,positions,findings,signal);
  if(signal.aborted || (await fs.stat(file)).mtimeMs!==stamp)return null;
  const jobs=isMap(map)?map.items.flatMap(({key})=>isScalar(key)&&typeof key.value==="string"?[key.value]:[]):[];
  const items:Diagnostic[]=(findings??[]).map(f=>{
    const code=workflowCode(f.message);
    let row=f.line,col=f.column,end=f.end_column??f.column+1;
    if(code==="needs-ref" && isMap(map)){
      const ref=/job "([^"]+)" needs job "([^"]+)"/.exec(f.message);
      const job=ref && map.items.find(({key})=>isScalar(key) && String(key.value).toLowerCase()===ref[1].toLowerCase())?.value;
      const needs=isMap(job)?job.get("needs",true):undefined;
      const site=(isSeq(needs)?needs.items:[needs]).find(node=>isScalar(node) && String(node.value).toLowerCase()===ref?.[2].toLowerCase());
      if(isScalar(site) && site.range){
        const start=positions.linePos(site.range[0]);row=start.line;col=start.col;end=col+site.range[1]-site.range[0];
      }
    }
    const line=lines[row-1]??"";
    const reportedColumn=f.local?col:Array.from(line).slice(0,col-1).join("").length+1;
    const usedNames=new Set<string>();
    if(isMap(map) && (code==="call-input-name" || code==="call-secret-name")){
      for(const {value:job} of map.items){
        if(!isMap(job))continue;
        const args=job.get(code==="call-input-name"?"with":"secrets",true);
        if(isMap(args) && args.range && positions.linePos(args.range[0]).line<=row && row<=positions.linePos(args.range[1]).line)
          for(const {key} of args.items)if(isScalar(key))usedNames.add(String(key.value).toLowerCase());
      }
    }
    const workflowEdit=callCorrection(code,f.message,line,reportedColumn,usedNames)??correction(code,f.message,line,jobs);
    const column=workflowEdit?workflowEdit.start+1:reportedColumn;
    const endColumn=workflowEdit?workflowEdit.end+1:Array.from(line).slice(0,end-1).join("").length+1;
    return {code,message:f.message,severity:code==="call-default-required"?"warning":"error",source:f.local?"Sreda workflow":"actionlint",path:file,line:row,column,
      endColumn:Math.max(column+1,endColumn),reportedSourceLine:line,buildSourceStamp:stamp,workflowEdit,
      relatedNotes:f.location?[f.location.message]:undefined,relatedLocations:f.location?[f.location]:undefined};
  });
  return {path:file,stamp,items};
}
