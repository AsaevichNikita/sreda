import { isIP } from "node:net";
import { isMap, isScalar, isSeq, type Node, type Scalar, type YAMLMap } from "yaml";
import { mountOptions } from "../shared/ansible-container";
import { nearest, yamlValue } from "./yaml-enum-actions";

type Span = readonly [number,number];
type Repair = {span:Span;text:string;remove?:string};
type Finding = {rule:string;span:Span;repair?:Repair};
type Argument = {key:Node;value:Node|null};

const types = new Set(["bind","volume","tmpfs","npipe","cluster","image"]);
const volumeModes = ["rw","ro","z","Z","consistent","delegated","cached","rprivate","private",
  "rshared","shared","rslave","slave","nocopy"];
const sizeNames:Record<string,string> = {
  y:"yotta",z:"zetta",e:"exa",p:"peta",t:"tera",g:"giga",m:"mega",k:"kilo",b:"",
};
const durations: Record<string,string> = {
  hour:"h",minute:"m",second:"s",millisecond:"ms",microsecond:"us",
};
const literal = (node:unknown):node is Scalar => isScalar(node) && !node.tag &&
  !["BLOCK_FOLDED","BLOCK_LITERAL"].includes(node.type??"") &&
  !(typeof node.value==="string" && /[\r\n]|{{|{%|{#/.test(node.value));
const fields = (node:unknown) => isMap(node) && !node.tag ? node : undefined;
const list = (node:unknown) => isSeq(node) && !node.tag ? node.items : [];
const read = (map:YAMLMap,key:string)=>map.get(key,true);
const string = (node:unknown)=>literal(node) && typeof node.value==="string"?node.value:undefined;
const integer = (value:string)=>/^[+-]?[0-9](?:_?[0-9])*$/.test(value.trim());
const interval = (value:string)=>/^(?:\d+h)?(?:\d+m)?(?:\d+s)?(?:\d+ms)?(?:\d+us)?$/.test(value);

function validSize(value:string) {
  const m=/^(?:[0-9]*\.)?[0-9]+(?:\s*([A-Za-z]+))?\s*$/.exec(value);
  if (!m) return false;
  const unit=m[1];
  if (!unit) return true;
  const prefix=unit[0].toLowerCase();
  return Object.hasOwn(sizeNames,prefix) && (unit.length===1 || unit.toLowerCase()===sizeNames[prefix]+"byte" ||
    unit===prefix.toUpperCase()+"B");
}

function numberRange(value:string) {
  const parts=value.split("-");
  if (parts.length===1) return integer(value)?{count:1}:undefined;
  if (parts.length!==2 || !parts.every(integer)) return;
  const [low,high]=parts.map(part=>BigInt(part.trim().replaceAll("_","")));
  if (low>high) return {count:0,order:parts[1]+"-"+parts[0]};
  return {count:low===high?1:2};
}

function splitPorts(value:string) {
  const parts:string[]=[];
  let start=0, inAddress=false;
  for (let i=0;i<value.length;i++) {
    if (value[i]==="[") inAddress=true;
    else if (value[i]==="]") inAddress=false;
    else if (value[i]===":" && !inAddress) {parts.push(value.slice(start,i));start=i+1;}
  }
  return inAddress?undefined:[...parts,value.slice(start)];
}

export function inspectContainer(args:ReadonlyMap<string,Argument>,text:string,complete:boolean) {
  const findings:Finding[]=[];
  const root=(key:string)=>args.get(key)?.value;
  const span=(value:unknown):Span|undefined=>{
    if (!isScalar(value) && !isMap(value) && !isSeq(value) || !value.range) return;
    return [value.range[0],value.range[1]];
  };
  function add(rule:string,node:unknown,replacement?:string,remove?:string) {
    const at=span(node);
    if (!at) return;
    let repair:Repair|undefined;
    if (replacement!==undefined && literal(node) && !node.anchor)
      repair={span:at,text:yamlValue(replacement,text.slice(...at))};
    if (remove && literal(node) && !node.anchor) {
      const start=text.lastIndexOf("\n",at[0]-1)+1, newline=text.indexOf("\n",at[1]);
      const field=text.slice(start,at[0]), rest=text.slice(at[1],newline<0?undefined:newline);
      if (field.trimStart().startsWith(remove+":") && /^[ \t]+[\w-]+:[ \t]+$/.test(field) && !rest.trim())
        repair={span:[start,newline<0?text.length:newline+1],text:"",remove};
    }
    findings.push({rule,span:at,repair});
  }
  const raw=(node:Scalar)=>node.range?text.slice(node.range[0],node.range[1]):"";
  function textValue(node:unknown) {
    if (!literal(node)) return;
    if (typeof node.value==="boolean" || typeof node.value==="number") return raw(node);
    if (node.type==="PLAIN" && typeof node.value==="string" && /^(?:yes|no|on|off)$/i.test(node.value)) return node.value;
  }
  for (const key of ["env","log_options"]) {
    if (key==="log_options" && string(root("log_driver"))===undefined) continue;
    const rule=key==="env"?"env-string":"log-option-string";
    const map=fields(root(key));
    if (!map) continue;
    for (const pair of map.items) {
      const value=pair.value;
      if (!literal(pair.key) || typeof pair.key.value!=="string" || pair.key.value==="<<") continue;
      const replacement=textValue(value);
      if (replacement!==undefined || key==="env" && (literal(value) && value.value===null || fields(value) || isSeq(value)&&!value.tag))
        add(rule,value,replacement);
    }
  }
  const targets=new Map<string,"mounts"|"volumes">();
  for (const item of list(root("mounts"))) {
    const map=fields(item);
    if (!map) continue;
    const targetNode=read(map,"target"), target=string(targetNode);
    const typeNode=read(map,"type"), knownType=string(typeNode);
    const type=knownType??(complete && !map.has("<<") && !typeNode?"volume":undefined);
    if (target!==undefined) {
      if (targets.has(target)) add("mount-target-duplicate",targetNode);
      targets.set(target,"mounts");
    }
    if (type===undefined || !types.has(type)) continue;
    const source=read(map,"source");
    if ((type==="bind" || type==="npipe") && complete && !map.has("<<") &&
        (!source || literal(source) && source.value===null)) add("mount-source",typeNode??targetNode);
    for (const [key,allowed] of Object.entries(mountOptions)) {
      const value=read(map,key);
      if (value && (literal(value) && value.value!==null || fields(value) || isSeq(value) && !value.tag) && !allowed.includes(type))
        add("mount-option-"+key,value,undefined,key);
    }
    if (type!=="tmpfs") continue;
    const size=read(map,"tmpfs_size"), mode=read(map,"tmpfs_mode");
    if (literal(size) && size.value!==null && !validSize(String(size.value))) add("mount-tmpfs-size",size);
    if (literal(mode) && mode.value!==null && !/^[+-]?(?:0[oO]_?)?[0-7](?:_?[0-7])*$/.test(String(mode.value).trim())) {
      const symbolic=/^(?:[r-][w-][x-]){3}$/.exec(String(mode.value));
      const octal=symbolic?.[0].match(/.{3}/g)?.map(group=>
        Number(group[0]==="r")*4+Number(group[1]==="w")*2+Number(group[2]==="x")).join("");
      add("mount-tmpfs-mode",mode,octal===undefined?undefined:"0"+octal);
    }
    for (const candidate of list(read(map,"tmpfs_options"))) {
      const option=fields(candidate);
      if (!option || option.has("<<")) continue;
      if (option.items.length!==1) {add("mount-tmpfs-count",option);continue;}
      const [{key,value}]=option.items;
      if (literal(key) && typeof key.value!=="string") add("mount-tmpfs-key",key);
      const replacement=textValue(value);
      if (replacement!==undefined || fields(value) || isSeq(value)&&!value.tag)
        add("mount-tmpfs-value",value,replacement);
    }
  }
  for (const item of list(root("volumes"))) {
    const volume=string(item);
    if (volume===undefined || /^[a-z]:[\\/]|:\\\\|:[a-z]:[\\/]/i.test(volume)) continue;
    const parts=volume.split(":"), target=parts[Math.min(1,parts.length-1)];
    if (parts.length>3) continue;
    if (parts.length===3) {
      const modes=parts[2].split(","), invalid=modes.filter(mode=>!volumeModes.includes(mode));
      if (invalid.length) {
        const fixed=invalid.length===1?nearest(invalid[0],volumeModes):undefined;
        add("volume-mode",item,fixed===undefined?undefined:[...parts.slice(0,2),
          modes.map(mode=>mode===invalid[0]?fixed:mode).join(",")].join(":"));
        continue;
      }
    }
    const first=targets.get(target);
    if (first) add(first==="mounts"?"mount-target-legacy-duplicate":"volume-target-duplicate",item);
    targets.set(target,"volumes");
  }
  for (const item of list(root("published_ports"))) {
    const value=string(item);
    if (value===undefined || /[^\x20-\x7e]/.test(value)) continue;
    if (value==="all") {add("publish-all",item);continue;}
    const parts=splitPorts(value);
    if (!parts) {add("publish-bracket",item);continue;}
    const last=parts.length-1, destination=parts[last].split("/");
    if (destination.length>2) {
      const [port,...protocols]=destination;
      const fixed=protocols[0] && protocols.every(prot=>prot===protocols[0])?
        [...parts.slice(0,last),port+"/"+protocols[0]].join(":"):undefined;
      add("publish-protocol",item,fixed);
      continue;
    }
    const [port,protocol]=destination;
    const target=numberRange(port);
    if (!target || target.count===0) {
      const fix=target?.order===undefined?undefined:[...parts.slice(0,last),
        target.order+(protocol===undefined?"":"/"+protocol)].join(":");
      add(port.includes("-")?"publish-target-range":"publish-target",item,fix);
      continue;
    }
    if (parts.length>3) {
      const ip=parts.slice(0,-2).join(":"), host=parts.at(-2)!;
      const fixed=isIP(ip)===6 && integer(host)?["["+ip+"]",host,parts[last]].join(":"):undefined;
      add("publish-parts",item,fixed);
      continue;
    }
    if (parts.length===3 && !/^(?:[0-9]+\.){3}[0-9]+$|^\[[0-9a-fA-F:]+(?:%[^\]/]+)?\]$/.test(parts[0])) {
      const fixed=parts[0].toLowerCase()==="localhost"?["127.0.0.1",...parts.slice(1)].join(":"):undefined;
      add("publish-addr",item,fixed);
      continue;
    }
    if (target.count>1 && parts.length>1 && (parts.length===2 || parts[last-1])) {
      const host=numberRange(parts[last-1]);
      if (!host || host.count===0)
        add("publish-source-range",item,host?.order===undefined?undefined:[...parts.slice(0,last-1),host.order,parts[last]].join(":"));
    }
  }
  for (const item of list(root("exposed_ports"))) {
    const value=string(item);
    if (value===undefined || /[^\x20-\x7e]/.test(value)) continue;
    const slash=value.indexOf("/"), port=slash<0?value.trim():value.slice(0,slash).trimStart();
    const target=numberRange(port);
    if (!target || target.count===0)
      add(port.includes("-")?"expose-range":"expose-scalar",item,
        target?.order===undefined?undefined:target.order+(slash<0?"":value.slice(slash)));
  }
  const health=fields(root("healthcheck"));
  if (health) for (const key of ["interval","timeout","start_period","start_interval"]) {
    const field=read(health,key);
    if (!literal(field) || field.value===null) continue;
    const value=String(field.value);
    if (/[^\x20-\x7e]/.test(value) || interval(value)) continue;
    const words=/^(\d+)\s+(hour|minute|second|millisecond|microsecond)s?$/i.exec(value.trim());
    add("health-duration-"+key,field,words?words[1]+durations[words[2].toLowerCase()]:undefined);
  }
  return findings;
}
