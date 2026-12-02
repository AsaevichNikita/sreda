import path from "node:path";
import {isAlias,isMap,isScalar,isSeq,parseDocument,LineCounter,type YAMLMap,type Node} from "yaml";
import {exists,readText} from "./workspace";
import type {DiagnosticLocation} from "../shared/types";

export interface WorkflowFinding {message:string; line:number; column:number; end_column?:number; local?:boolean; location?:DiagnosticLocation}

function hasCallEvent(event:unknown){
  return isMap(event)?event.has("workflow_call"):isScalar(event)?event.value==="workflow_call":
    isSeq(event) && event.items.some(value=>isScalar(value) && value.value==="workflow_call");
}

async function contract(base:string,reference:string){
  try{
    const file=await readText(base,path.resolve(base,reference));
    const positions=new LineCounter();
    const doc=parseDocument(file.content,{logLevel:"silent",lineCounter:positions});
    if(doc.errors.length)return;
    const event=doc.get("on",true);
    if(isAlias(event) || isMap(event) && event.has("<<"))return;
    if(!hasCallEvent(event))return {callable:false} as const;
    const declaration=isMap(event)?event.get("workflow_call",true):undefined;
    if(isAlias(declaration) || isMap(declaration) && declaration.has("<<"))return;
    return {callable:true,file:file.path,positions,inputs:isMap(declaration)?declaration.get("inputs",true):undefined,
      secrets:isMap(declaration)?declaration.get("secrets",true):undefined} as const;
  }catch(error){
    if((error as NodeJS.ErrnoException).code==="ENOENT")return {missing:true} as const;
  }
}

// actionlint resolves calls only in Git repositories. A downloaded project can
// still check its own declared inputs and secrets without contacting GitHub.
export async function checkLocalCalls(root:string,file:string,jobs:YAMLMap,positions:LineCounter,findings:WorkflowFinding[],signal:AbortSignal){
  const calls=jobs.items.flatMap(({value})=>{
    if(!isMap(value) || value.has("<<"))return [];
    const uses=value.get("uses",true);
    return isScalar(uses) && typeof uses.value==="string" && /^\.\/\.github\/workflows\/[^/\\:@${}\x00-\x1f]+\.ya?ml$/i.test(uses.value)?
      [{job:value,site:uses,ref:uses.value}]:[];
  });
  if(!calls.length)return;
  let base=path.dirname(file);
  while(true){
    if(await exists(path.join(base,".github/workflows")) || base===root)break;
    const parent=path.dirname(base);if(parent===base)return;base=parent;
  }
  const native=await exists(path.join(base,".git")) && await exists(path.join(base,".github/workflows"));
  const loaded=new Map<string,Awaited<ReturnType<typeof contract>>>();
  function add(node:Node,message:string){
    if(!node.range)return;
    const {line,col}=positions.linePos(node.range[0]);
    findings.push({message,line,column:col,local:true});
  }
  for(const {job,site,ref} of calls){
    signal.throwIfAborted();
    if(native && !findings.some(f=>f.message.includes(JSON.stringify(ref))))continue;
    if(!loaded.has(ref))loaded.set(ref,await contract(base,ref));
    const metadata=loaded.get(ref);
    if(native || !metadata)continue;
    if("missing" in metadata){add(site,`could not read reusable workflow file for "${ref}"`);continue;}
    if(!metadata.callable){add(site,`workflow "${ref}" does not declare workflow_call`);continue;}
    for(const kind of ["input","secret"] as const){
      const definition=metadata[kind==="input"?"inputs":"secrets"];
      const supplied=job.get(kind==="input"?"with":"secrets",true);
      if(isScalar(supplied) && kind==="secret" && supplied.value==="inherit")continue;
      // Aliases and malformed sections require YAML resolution before checking a contract.
      if(definition!=null && !isMap(definition) || supplied!=null && !isMap(supplied))continue;
      if(isMap(supplied) && supplied.has("<<") || isMap(definition) && definition.has("<<"))continue;
      const declared=new Map<string,{name:string;spec:unknown}>();
      if(isMap(definition))for(const {key,value} of definition.items)
        if(isScalar(key) && typeof key.value==="string")declared.set(key.value.toLowerCase(),{name:key.value,spec:value});
      const given=new Set<string>();
      if(isMap(supplied))for(const {key,value} of supplied.items){
        if(!isScalar(key) || typeof key.value!=="string")continue;
        const name=key.value.toLowerCase(),entry=declared.get(name);
        given.add(name);
        if(!entry){
          const names=[...declared.values()].map(e=>JSON.stringify(e.name));
          add(key,`${kind} "${key.value}" is not defined in "${ref}" reusable workflow. defined ${kind}s are ${names.join(", ")}`);
        }else if(kind==="input" && isMap(entry.spec) && isScalar(value)){
          const type=entry.spec.get("type"),literal=value.source?.trim();
          // actionlint infers a constant from its spelling even inside quotes.
          // Leave expressions and uncommon numeric formats to the runner.
          if(literal===undefined || literal.includes("${{"))continue;
          const boolOrNull=/^(?:true|false|null)$/.test(literal);
          const numeric=literal!=="" && (!Number.isNaN(Number(literal.replaceAll("_",""))) ||
            /^(?:[+-]?(?:inf(?:inity)?|0x)|nan$)/i.test(literal));
          if((type==="number" && !numeric) || (type==="string" && boolOrNull))
            add(value,`input "${entry.name}" is typed as ${type} by reusable workflow "${ref}". Check the supplied value.`);
        }
      }
      for(const [name,{name:spelling,spec}] of declared)if(isMap(spec) && spec.get("required")===true && !given.has(name))
        add(site,`${kind} "${spelling}" is required by "${ref}" reusable workflow`);
    }
  }
  for(const finding of findings){
    const target=/^(input|secret) "([^"]+)" (?:is required by |is typed as \w+ by reusable workflow )"([^"]+)"/.exec(finding.message);
    if(!target)continue;
    const metadata=loaded.get(target[3]);
    if(!metadata || !("callable" in metadata) || !metadata.callable)continue;
    const section=target[1]==="input"?"inputs":"secrets";
    const declarations=metadata[section];
    if(!isMap(declarations))continue;
    const key=declarations.items.find(({key})=>isScalar(key) && String(key.value).toLowerCase()===target[2].toLowerCase())?.key;
    if(!isScalar(key) || !key.range)continue;
    const at=metadata.positions.linePos(key.range[0]);
    finding.location={path:metadata.file,relativePath:path.relative(root,metadata.file).split(path.sep).join("/"),line:at.line,column:at.col,
      message:"on.workflow_call."+section+"."+key.value};
  }
}
