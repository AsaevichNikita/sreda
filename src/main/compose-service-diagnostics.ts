import { isMap, isScalar, isSeq, LineCounter, parseDocument, type YAMLMap } from "yaml";
import { infrastructureProfile } from "../shared/infrastructure";
import { resourcePairs } from "../shared/compose-service-help";
import { nearest } from "./yaml-enum-actions";

type Point = {line:number; character:number};
type Range = {start:Point; end:Point};
type Scalar = {key:string; value:string; raw:string; range:Range};
type Edit = {range:Range; newText:string};
type Action = {ru:string; en:string; edits:Edit[]};
type Issue = {code:string; message:string; range:Range; actions:Action[]; sites:Range[]; desktop?:boolean};

function quantity(field: Scalar, kind: typeof resourcePairs[number]["kind"]) {
  const value = field.value;
  if (kind === "cpu") {
    if (/^\d{1,6}(?:\.\d{1,9})?$/.test(value)) return Math.fround(Number(value));
  } else if (kind === "memory") {
    const match = /^(\d{1,15})\s*(?:([kmgtp])(?:i?b)?|b)?$/i.exec(value);
    if (match) return BigInt(match[1]) * 1024n ** BigInt("kmgtp".indexOf((match[2] ?? " ").toLowerCase())+1);
    if (value === "-1") return -1n;
  } else if (/^-?\d{1,15}$/.test(value)) return BigInt(value);
}

function change(field: Scalar, value: string): Edit {
  const memoryString = field.key.endsWith(".memory") && /^-?\d+$/.test(value);
  const quote = /^['"]/.exec(field.raw)?.[0] ?? (memoryString ? '"' : "");
  return {range:field.range, newText:quote + value + quote};
}

function inspect(file: string, text: string): Issue[] {
  const issues: Issue[] = [];
  if (infrastructureProfile(file,text) !== "compose") return issues;
  const counter = new LineCounter();
  const doc = parseDocument(text,{lineCounter:counter,logLevel:"silent"});
  if (doc.errors.length || !isMap(doc.contents)) return issues;
  const services = doc.contents.get("services",true);
  if (!isMap(services) || services.tag || services.anchor) return issues;
  function point(offset:number) {
    const {line,col} = counter.linePos(offset);
    return {line:line-1,character:col-1};
  }
  function scalar(map: YAMLMap, key: string): Scalar | undefined {
    let node: unknown = map;
    for (const segment of key.split(".")) {
      if (isMap(node) && !node.tag && !node.anchor) node = node.get(segment,true);
      else if (isSeq(node) && !node.tag && !node.anchor && segment === "0") node = node.items[0];
      else return;
    }
    if (!isScalar(node) || !node.range || node.tag || node.anchor || !["PLAIN","QUOTE_DOUBLE","QUOTE_SINGLE"].includes(node.type ?? "") ||
        (typeof node.value !== "string" && typeof node.value !== "number")) return;
    const raw = text.slice(node.range[0],node.range[1]), value = String(node.value);
    if (!value || /[\r\n$\\]/.test(raw) || /[\r\n]/.test(value)) return;
    if (typeof node.value === "number" && !/^-?\d+(?:\.\d+)?$/.test(raw)) return;
    return {key,raw,value,range:{start:point(node.range[0]),end:point(node.range[1])}};
  }
  for (const {key:name,value:service} of services.items) {
    if (!isScalar(name) || !isMap(service) || service.tag || service.anchor) continue;
    const mounts=service.get("volumes",true);
    if (isSeq(mounts) && !mounts.tag && !mounts.anchor) for (const mount of mounts.items) {
      const long=isMap(mount) && !mount.tag && !mount.anchor && mount.get("type")==="bind";
      const node=long?mount.getIn(["bind","propagation"],true):mount;
      if (!isScalar(node) || !node.range || node.tag || node.anchor || typeof node.value!=="string") continue;
      const raw=text.slice(node.range[0],node.range[1]),quote=/^["']/.exec(raw)?.[0]??"";
      if (raw!==quote+node.value+quote || /[\r\n$]/.test(raw)) continue;
      const range={start:point(node.range[0]),end:point(node.range[1])};
      const set=(code:string,before:string,after:string,desktop=false)=>{
        const index=raw.lastIndexOf(before), replacement=raw.slice(0,index)+after+raw.slice(index+before.length);
        issues.push({code,desktop,range,sites:[range],message:name.value+" · "+raw,actions:[{
          ru:"Заменить на "+replacement,en:"Replace with "+replacement,edits:[{range,newText:replacement}]}]});
      };
      if (long) {
        if (/^r?(slave|shared)$/.test(node.value)) set("desktop-propagation",node.value,"rprivate",true);
      } else {
        // Consume the drive colon before splitting source, target and mode.
        const m=/^((?:[a-z]:)?[^:]+):((?:[a-z]:)?[^:]+):([^:]*)$/i.exec(node.value);
        if (!m) continue;
        if (!m[3]) {set("empty-mount-mode",":","");continue;}
        if (!/^(?:\/|\.{1,2}[\\/]|[a-z]:[\\/]|\\\\)/i.test(m[1])) continue;
        const modes=m[3].split(",");
        if (modes.filter(v=>/^r?(slave|shared)$/.test(v)).length===1) {
          const value=modes.map(v=>/^r?(slave|shared)$/.test(v)?"rprivate":v).join(",");
          set("desktop-propagation",":"+m[3],":"+value,true);
        }
      }
    }
    for (const pair of resourcePairs) {
      const first = scalar(service,pair.key), second = scalar(service,pair.other);
      if (!first || !second) continue;
      const local = quantity(first,pair.kind), deployed = quantity(second,pair.kind);
      if (local === undefined || deployed === undefined || local === deployed || (pair.key !== "scale" && !local)) continue;
      // Compose accepts digits in memory strings and numbers in either CPU field.
      // Preserve scalar quoting and comments at the destination.
      const actions = [[second,first],[first,second]].map(([target,source]) => ({
        ru:"Установить " + target.key + " = " + source.value,
        en:"Set " + target.key + " = " + source.value,
        edits:[change(target,source.value)],
      }));
      issues.push({code:pair.key,range:second.range,sites:[first.range,second.range],actions,
        message:name.value + ": " + first.key + " = " + first.value + ", " + second.key + " = " + second.value});
    }
    const container = scalar(service,"container_name");
    if (container) {
      const scale = scalar(service,"scale"), replicas = scalar(service,"deploy.replicas");
      const counts = [scale,replicas].filter((v):v is Scalar => !!v);
      if (counts.length && counts.every(f => /^\d+$/.test(f.value) && Number(f.value) > 1)) {
        issues.push({code:"named-replicas",message:name.value + ": container_name = " + container.value,
          range:counts[0].range,sites:[container.range,...counts.map(f=>f.range)],
          actions:[{ru:"Оставить одну реплику",en:"Use a single replica",edits:counts.map(f=>change(f,"1"))}]});
      }
    }
    const mode = scalar(service,"healthcheck.test.0");
    const modes = ["CMD","CMD-SHELL","NONE"];
    if (mode && !modes.includes(mode.value)) {
      const suggested = nearest(mode.value,modes);
      issues.push({code:"health-command",message:name.value + ": healthcheck.test[0] = " + mode.value,
        range:mode.range,sites:[mode.range],actions:suggested ? [{ru:"Заменить на " + suggested,en:"Replace with " + suggested,edits:[change(mode,suggested)]}] : []});
    }
  }
  return issues;
}

const cache = new WeakMap<{text:string},Issue[]>();
function analysis(file:string, doc:{text:string}) {
  const cached = cache.get(doc);
  if (cached) return cached;
  const issues = inspect(file,doc.text);
  cache.set(doc,issues);
  return issues;
}
export function needsDockerContext(file:string,doc:{text:string}) {
  return analysis(file,doc).some(issue=>issue.desktop);
}
export function composeMarkers(file:string, doc:{text:string}, desktop=false) {
  return analysis(file,doc).filter(i=>!i.desktop || desktop).map(({code,range,message,desktop})=>({code,range,message,source:"Docker Compose",severity:desktop?2:1}));
}
export function composeActions(uri:string, file:string, doc:{text:string}, start:number, end:number,desktop=false) {
  return analysis(file,doc).filter(issue=>(!issue.desktop || desktop) && issue.sites.some(range=>range.start.line<=end && range.end.line>=start))
    .flatMap(issue=>issue.actions.map(({ru,en,edits})=>({title:en,sredaTitle:{ru,en},isPreferred:issue.actions.length===1,
      kind:"quickfix",sredaPreview:edits.map(e=>e.newText).join(", "),edit:{changes:{[uri]:edits}}})));
}
