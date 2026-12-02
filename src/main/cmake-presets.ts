import path from "node:path";
import type {Diagnostic} from "../shared/types";
import type {PresetCode} from "../shared/cmake-preset-help";
import {fieldSchemas,findField,lineOf,readPreset,type Field,type PresetDocument} from "./cmake-preset-document";
import {nearName} from "./cmake-link-diagnostics";

export function availablePresets(output:string) {
  return [...new Set([...output.matchAll(/^\s*"(.+?)"(?:\s+-\s+.*)?\s*$/gm)].map(m=>m[1]))];
}
function mismatch(value:unknown,options:unknown[]) {
  if (typeof value!=="string" || value.length>128) return;
  const candidates=[...new Set(options.filter((s):s is string=>typeof s==="string" && s!==value &&
    (nearName(s,value)||s.toLowerCase()===value.toLowerCase())))];
  return candidates.length===1?candidates[0]:undefined;
}
function fieldCode(message:string,f?:Field):PresetCode {
  const key=f?.keys.at(-1), trail=f?.keys.join(".")??"";
  if (/Invalid extra field/.test(message)) return "unknown-key";
  if (/Invalid "version" field/.test(message)) return "version-type";
  if (/Unrecognized "version"/.test(message)) return "version-range";
  if (/cmakeMinimumRequired/.test(message)) return "minimum";
  if (/Invalid "\w+Presets" field/.test(message)) return "collection";
  if (/^Invalid Preset$/.test(message)) return "preset-object";
  if (/Preset Name|required field "name" in Preset/.test(message)) return "name";
  if (/Duplicate key/.test(message)) return "duplicate-key";
  if (/Missing '[,}'\]]|Syntax error|Extra non-whitespace|Bad escape|Missing ':'|Missing '\]'/.test(message)) return "json-syntax";
  if (/expected an unsigned integer/.test(message)) return "unsigned";
  if (/expected an integer/.test(message)) return "integer";
  if (/expected a bool/.test(message)) return "bool";
  if (/expected a string/.test(message)) return "string";
  if (/Invalid condition|in\s+condition for preset/.test(message)) return "condition";
  if (/^Invalid "include" field/.test(message)) return "list";
  if (/Missing required field "steps"/.test(message)) return "workflow-empty";
  if (key==="cacheVariables") return "cache-map";
  if (trail.includes(".cacheVariables.") || /in variable ".+" for preset/.test(message)) return "cache-value";
  if (trail.includes(".environment.")) return "env-value";
  if (trail.startsWith("packagePresets.") && trail.includes(".variables.")) return "package-variable";
  if (key==="strategy") return "architecture-strategy";
  if (trail.endsWith(".trace.mode")) return "trace-mode";
  if (trail.endsWith(".trace.format")) return "trace-format";
  if (key==="verbosity") return "verbosity";
  if (key==="testOutputTruncation") return "truncation";
  if (trail.endsWith(".repeat.mode")) return "repeat";
  if (key==="noTestsAction") return "no-tests";
  if (key==="type" && trail.includes(".steps.")) return "workflow-type";
  if (key==="targets") return "targets";
  if (key==="nativeToolOptions" || key==="generators") return "list";
  return "field";
}
function graphCode(message:string):PresetCode {
  if (/Duplicate preset:/.test(message)) return "duplicate-name";
  if (/inherits preset .*not reachable from/i.test(message)) return "inherit-visibility";
  if (/Could not find inherited preset/.test(message)) return "inherit-missing";
  if (/Cyclic preset inheritance/.test(message)) return "inherit-cycle";
  if (/references unknown configure preset/.test(message)) return "configure-ref";
  if (/must either be hidden or have an associated configure preset/.test(message)) return "configure-required";
  if (/"errors\.\w+" is enabled while "warnings\./.test(message)) return "warnings";
  if (/Invalid macro expansion/.test(message)) return "macro";
  if (/File not found:/.test(message)) return "include-file";
  if (/Cyclic include/.test(message)) return "include-cycle";
  if (/No workflow steps/.test(message)) return "workflow-empty";
  if (/must be (?:a configure|the first) step/.test(message)) return "workflow-order";
  if (/Invalid workflow step of type/.test(message)) return "workflow-ref";
  if (/workflow configure preset is/.test(message)) return "workflow-config";
  if (/File version must be \d+ or higher/.test(message)) return "version-feature";
  return "field";
}
type Site={doc:PresetDocument;f:Field};
function environmentCycle(docs:PresetDocument[],message:string) {
  const name=/Invalid macro expansion in "([^"]+)"/.exec(message)?.[1]??/preset: "([^"]+)"/.exec(message)?.[1];
  if (!name) return;
  const candidates=docs.flatMap(doc=>doc.fields.filter(f=>f.keys.length===3 && f.keys[2]==="name" && f.value===name).map(f=>({doc,f})));
  for (const {doc,f} of candidates) {
    const env=new Map(doc.fields.filter(v=>v.keys.length===4 && v.keys[0]===f.keys[0] && v.keys[1]===f.keys[1] &&
      v.keys[2]==="environment" && typeof v.value==="string").map(v=>[String(v.keys[3]),v]));
    const finished=new Set<string>(),stack:string[]=[];
    function visit(key:string):string[]|undefined {
      if (stack.includes(key)) return [...stack.slice(stack.indexOf(key)),key];
      if (finished.has(key) || !env.has(key) || stack.length>=100) return;
      stack.push(key);
      for (const ref of String(env.get(key)!.value).matchAll(/\$env\{([^}]+)\}/g)) {
        const cycle=visit(ref[1]);if(cycle)return cycle;
      }
      stack.pop();finished.add(key);
    }
    for(const key of env.keys()) {
      const cycle=visit(key);
      if (cycle) return {doc,f:env.get(cycle[0])!,cycle};
    }
  }
}
function graphSite(code:PresetCode,message:string,docs:PresetDocument[]):Site|undefined {
  const quoted=[...message.matchAll(/"([^"]*)"/g)].map(m=>m[1]);
  const sites=docs.flatMap(doc=>doc.fields.map(f=>({doc,f})));
  const names=sites.filter(({f})=>f.keys.length===3 && f.keys[2]==="name");
  if (code==="version-feature") {
    const required=/version must be (\d+) or higher for (configure|build|test|package|workflow) preset support/i.exec(message);
    if (required) {
      const candidates=docs.filter(d=>d.version<Number(required[1]) && d.fields.some(f=>f.keys.length===1 && f.keys[0]===required[2]+"Presets"));
      if(candidates.length===1) return sites.find(s=>s.doc===candidates[0] && s.f.keys.length===1 && s.f.keys[0]==="version");
    }
  }
  if (code==="duplicate-name") {
    const candidates=names.filter(s=>s.f.value===quoted[0]);
    const duplicates=candidates.filter(s=>candidates.some(o=>o!==s && o.f.keys[0]===s.f.keys[0]));
    return duplicates.length===2?duplicates[1]:undefined;
  }
  if (code==="include-file" || code==="include-cycle") {
    const target=message.slice(message.indexOf(": ")+2);
    const matches=sites.filter(({doc,f})=>f.keys[0]==="include" && typeof f.value==="string" && path.resolve(path.dirname(doc.file),f.value)===path.resolve(target));
    return matches.length===1?matches[0]:undefined;
  }
  const kind=/\b(configure|build|test|package|workflow) preset\b/i.exec(message)?.[1].toLowerCase();
  const workflow=code.startsWith("workflow-");
  const selected=names.filter(s=>workflow?s.f.keys[0]==="workflowPresets":
    (!kind || s.f.keys[0]===kind+"Presets") && (s.f.value===quoted[0] || code==="macro" && s.f.value===quoted.at(-1)));
  let matches:Site[]=[];
  for (const n of selected) {
    const fields=n.doc.fields.filter(f=>f.keys[0]===n.f.keys[0] && f.keys[1]===n.f.keys[1]);
    const result=fields.filter(f=>{
      const key=f.keys[2],last=f.keys.at(-1);
      switch(code) {
        case "inherit-missing":case "inherit-visibility":return key==="inherits" && f.value===quoted[1];
        case "inherit-cycle":return key==="inherits" && f.value===quoted[0];
        case "configure-ref":return key==="configurePreset" && f.value===quoted[1];
        case "configure-required":return f===n.f;
        case "warnings":return key==="warnings" && last===quoted[1]?.split(".")[1];
        case "macro":return typeof f.value==="string" && /\$\{[^}]+\}|\$env\{/.test(f.value) && !/^\$\{sourceDir\}\//.test(f.value);
        case "workflow-empty":return key==="steps";
        case "workflow-ref":return key==="steps" && last==="name" && f.value===quoted[1] &&
          fields.some(p=>p.keys[3]===f.keys[3] && p.keys.at(-1)==="type" && p.value===quoted[0]);
        case "workflow-order":return key==="steps" && last==="type" && f.value===quoted[0] &&
          (/^First workflow/.test(message)?f.keys[3]===0:f.keys[3]!==0);
        case "workflow-config":return key==="steps" && last==="name" && f.value===quoted[0];
        default:return false;
      }
    });
    matches.push(...result.map(f=>({doc:n.doc,f})));
  }
  return matches.length===1?matches[0]:undefined;
}
function replacement(code:PresetCode,doc:PresetDocument,f:Field,message:string) {
  const key=f.keys.at(-1),v=f.value, types=fieldSchemas(doc.version,f.keys);
  let value:unknown, isKey=false;
  if (code==="unknown-key" && typeof key==="string") {
    isKey=true;
    const props=fieldSchemas(doc.version,f.keys.slice(0,-1)).flatMap(s=>Object.keys(s.properties??{}));
    value=mismatch(key,props);
    if (value && doc.fields.some(other=>JSON.stringify(other.keys)===JSON.stringify([...f.keys.slice(0,-1),value]))) return;
  } else if (["version-type","integer","unsigned"].includes(code) && typeof v==="string" && /^-?(?:0|[1-9]\d*)$/.test(v) &&
      Number.isSafeInteger(Number(v)) && (code!=="unsigned" || Number(v)>=0)) value=Number(v);
  else if (code==="unsigned" && typeof v==="number" && v<0) value=1;
  else if (code==="bool" && (v==="true" || v==="false")) value=v==="true";
  else if (code==="env-value" && (typeof v==="number" || typeof v==="boolean") ||
      (code==="cache-value" || code==="package-variable") && typeof v==="number") value=String(v);
  else if (code==="list" && typeof v==="string" && types.some(s=>s.type==="array")) value=[v];
  else if (code==="warnings" && v===false) value=true;
  else if (code==="environment-cycle" && typeof key==="string" && typeof v==="string" && v.includes("$env{"+key+"}"))
    value=v.replaceAll("$env{"+key+"}","$penv{"+key+"}");
  else if (code==="macro" && typeof v==="string") {
    const aliases=["sourceDir","sourceParentDir","sourceDirName","presetName","generator","hostSystemName","fileDir","pathListSep","dollar"];
    const unknown=[...v.matchAll(/\$\{(\w+)\}/g)].filter(m=>!aliases.includes(m[1]));
    const corrected=unknown.length===1?mismatch(unknown[0][1],aliases):undefined;
    if(corrected) value=v.replace(unknown[0][0],()=>"${"+corrected+"}");
  }
  else if (["inherit-missing","configure-ref","workflow-ref"].includes(code)) {
    // A same-file spelling correction cannot introduce a dependency on an unreachable include.
    const kind=code==="configure-ref"?"configurePresets":code==="workflow-ref"?/type "(\w+)"/.exec(message)?.[1]+"Presets":f.keys[0];
    const own=doc.fields.filter(n=>n.keys[0]===kind && n.keys.length===3 && n.keys[2]==="name" &&
      !(code==="inherit-missing" && n.keys[1]===f.keys[1]));
    value=mismatch(v,own.map(n=>n.value));
  } else if (code==="version-feature" && key==="version") {
    const minimum=/version must be (\d+) or higher/i.exec(message);
    if (minimum) value=Number(minimum[1]);
  } else value=mismatch(v,types.flatMap(s=>s.enum??[]));
  if (value===undefined || value===v && !isKey) return;
  const from=isKey?f.keyFrom:f.from,to=isKey?f.keyTo:f.to;
  if (from===undefined || to===undefined || lineOf(doc,from)!==lineOf(doc,to-1)) return;
  const replacement=JSON.stringify(value), start=doc.starts[lineOf(doc,from)];
  return {start:from-start,end:to-start,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
}
export async function presetDiagnostics(root:string,log:string,started:number) {
  const lines=log.trimEnd().split(/\r?\n/), docs:PresetDocument[]=[];
  const seen=new Set<string>();
  async function load(name:string) {
    const absolute=path.resolve(root,name);
    if (seen.has(absolute) || seen.size>=96) return docs.find(d=>d.file===absolute);
    seen.add(absolute);
    const doc=await readPreset(root,absolute,started);
    if (doc) docs.push(doc);
    return doc;
  }
  await load("CMakePresets.json");await load("CMakeUserPresets.json");
  for (const doc of docs) for (const f of doc.fields) if (f.keys[0]==="include" && f.keys.length===2 && typeof f.value==="string" && !f.value.includes("$"))
    await load(path.resolve(path.dirname(doc.file),f.value));
  const items:Diagnostic[]=[];
  function add(code:PresetCode,message:string,doc?:PresetDocument,f?:Field,row?:number,col?:number) {
    const edit=doc&&f?replacement(code,doc,f,message):undefined;
    const at=f && (code==="unknown-key"?(f.keyFrom??f.from):f.from);
    const line=doc && at!==undefined?lineOf(doc,at):row??0;
    const column=doc && at!==undefined?at-doc.starts[line]:col??0;
    items.push({code,message,source:"CMake Presets",severity:"error",path:doc?.file??"",line:line+1,column:column+1,
      endColumn:edit?edit.end+1:undefined,reportedSourceLine:doc?.lines[line],buildSourceStamp:doc?.stamp,presetEdit:edit});
  }
  for (let i=0;i<lines.length;i++) {
    const raw=lines[i], msg=raw.trim();
    if (!msg || /^CMake Error: Could not read presets from /.test(msg) || /^\s*\^\s*$/.test(raw)) continue;
    const located=/^(.*\.json):(\d+):\s*(.+)$/i.exec(raw);
    if (located) {
      const doc=await load(located[1]),row=Number(located[2])-1;
      const source=lines[i+1],caret=/^(\s*)\^\s*$/.exec(lines[i+2]??"");
      if (caret) i+=2;
      const current=doc && source===doc.lines[row];
      const col=caret && current?Buffer.from(source).subarray(0,caret[1].length).toString("utf8").length:0;
      const f=current && doc?findField(doc,doc.starts[row]+col):undefined;
      add(fieldCode(located[3],f),located[3],doc,f,row,col);continue;
    }
    const code=graphCode(msg);
    if (code==="field" && items.length || code==="macro" && items.some(d=>d.code==="macro"||d.code==="environment-cycle")) continue;
    const cycle=code==="macro"?environmentCycle(docs,msg):undefined;
    if(cycle) {add("environment-cycle",msg+" · "+cycle.cycle.join(" → "),cycle.doc,cycle.f);continue;}
    const site=graphSite(code,msg,docs);
    const doc=site?.doc??(docs.length===1?docs[0]:undefined);
    const field=site?.f??(code==="version-feature" && doc?doc.fields.find(f=>f.keys.length===1 && f.keys[0]==="version"):undefined);
    add(code,msg,doc,field);
  }
  if (!items.length) add("field",log.trim()||"CMake could not read the preset files");
  return items;
}
