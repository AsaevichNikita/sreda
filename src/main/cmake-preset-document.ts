import fs from "node:fs/promises";
import path from "node:path";
import {isMap,isScalar,isSeq,parseDocument,type Node} from "yaml";
import rawSchema from "../../resources/schemas/cmake-presets.json";
import {within} from "./workspace";

export type JsonPath=(string|number)[];
export type Field={keys:JsonPath;value:unknown;from:number;to:number;keyFrom?:number;keyTo?:number};
export interface PresetDocument {file:string;text:string;stamp:number;lines:string[];starts:number[];fields:Field[];version:number}
export async function readPreset(root:string,name:string,started:number):Promise<PresetDocument|undefined> {
  try {
    const file=await within(root,path.resolve(root,name)),stat=await fs.stat(file);
    if (!stat.isFile() || stat.size>4_000_000 || stat.mtimeMs>started) return;
    const text=await fs.readFile(file,"utf8");
    if ((await fs.stat(file)).mtimeMs!==stat.mtimeMs) return;
    const starts=[0],lines=text.split(/\r?\n/), fields:Field[]=[];
    for (let i=text.indexOf("\n");i>=0;i=text.indexOf("\n",i+1)) starts.push(i+1);
    let version=0;
    try {
      const data=JSON.parse(text.replace(/^\uFEFF/,""));version=data?.version;
      function walk(node:Node|null,keys:JsonPath,value:any,key?:Node) {
        if (!node?.range || keys.length>80) return;
        fields.push({keys,value,from:node.range[0],to:node.range[1],keyFrom:key?.range?.[0],keyTo:key?.range?.[1]});
        if (isMap(node)) for (const p of node.items) {
          if (isScalar(p.key) && typeof p.key.value==="string") walk(p.value as Node,[...keys,p.key.value],value[p.key.value],p.key);
        }
        if (isSeq(node)) node.items.forEach((item,i)=>walk(item as Node,[...keys,i],value[i]));
      }
      walk(parseDocument(text,{logLevel:"silent"}).contents,[],data);
    } catch { /* CMake can still locate JSON syntax errors in the original text. */ }
    return {file,text,stamp:stat.mtimeMs,lines,starts,fields,version};
  } catch { return; }
}
export function lineOf(doc:PresetDocument,at:number) {
  let lo=0, hi=doc.starts.length;
  while (lo+1<hi) {const mid=(lo+hi)>>>1;if(doc.starts[mid]<=at)lo=mid;else hi=mid;}
  return lo;
}
export function findField(doc:PresetDocument,offset:number) {
  return doc.fields.filter(f=>(f.keyFrom??f.from)<=offset && f.to>offset).at(-1);
}
type Shape={type?:string;enum?:unknown[];properties?:Record<string,Shape>;additionalProperties?:Shape|boolean;
  items?:Shape;$ref?:string;oneOf?:Shape[];anyOf?:Shape[];allOf?:Shape[]};
export function fieldSchemas(version:number,keys:JsonPath) {
  const dictionary=rawSchema.definitions as Record<string,Shape>;
  function expand(s:Shape):Shape[] {
    if (s.$ref) {const d=dictionary[s.$ref.slice("#/definitions/".length)];return d?expand(d):[];}
    return [s,...(s.oneOf??s.anyOf??s.allOf??[]).flatMap(expand)];
  }
  const root=rawSchema.oneOf.find(s=>s.properties.version.const===version);
  let options:Shape[]=root?[root as Shape]:[];
  for (const k of keys) options=options.flatMap(s=>{
    const child=typeof k==="number"?s.items:s.properties?.[k]??s.additionalProperties;
    return child && typeof child==="object"?expand(child):[];
  });
  return options;
}
