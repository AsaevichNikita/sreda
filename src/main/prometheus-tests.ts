import fs from "node:fs/promises";
import path from "node:path";
import {isMap,isSeq,isScalar,isNode,parseDocument,LineCounter,type Node,type YAMLMap} from "yaml";
import {execute,killTree} from "./process";
import {readText,within} from "./workspace";
import {nearest} from "./yaml-enum-actions";
import {testCode} from "../shared/prometheus-test-help";
import type {Diagnostic,DiagnosticLocation} from "../shared/types";

const fieldNames:Record<string,string[]>={
  unitTestFile:["rule_files","evaluation_interval","group_eval_order","tests","fuzzy_compare"],
  testGroup:["interval","name","input_series","alert_rule_test","promql_expr_test","external_labels","external_url"],
  series:["series","values"],alertTestCase:["eval_time","alertname","exp_alerts"],alert:["exp_labels","exp_annotations"],
  promqlTestCase:["expr","eval_time","exp_samples"],sample:["labels","value","histogram"],
};
interface Field {key:string;keyNode:Node;node:Node;parent:YAMLMap}
function collect(value:unknown,list:Field[]=[]):Field[]{
  if(isMap(value))for(const {key,value:child} of value.items){
    if(!isScalar(key) || !isNode(child))continue;
    list.push({key:String(key.value),keyNode:key,node:child,parent:value});
    collect(child,list);
  }else if(isSeq(value))for(const child of value.items)collect(child,list);
  return list;
}
// Keep the expected and observed values on the same Problems row.
function messages(log:string){
  const result:string[]=[];
  let current="",group="";
  const flush=()=>{if(current)result.push(current.trim());current="";};
  for(const line of log.split(/\r?\n/)){
    if(!line.trim() || /^(FAILED:|yaml: unmarshal errors:)$/.test(line.trim()))continue;
    if(/^    name: /.test(line)){flush();group=line.trim();continue;}
    if(/^\s*(?:WARNING:|line \d+:|expr: |alertname: |rule: )/.test(line) || /^\S/.test(line)){
      flush();current=(group?group+"\n":"")+line.trim();group="";
    }else current+=(current?"\n":"")+line;
  }
  flush();return result;
}
function diagnostic(message:string,file:Awaited<ReturnType<typeof readText>>,fields:Field[],positions:LineCounter,lines:string[]):Diagnostic{
  const code=testCode(message);
  const scalar=(node:unknown)=>isScalar(node)?String(node.value):"";
  const sequence=(key:string)=>fields.filter(f=>f.key===key && isSeq(f.node)).flatMap(f=>isSeq(f.node)?f.node.items.filter(isNode):[]);
  const unique=<T,>(options:T[])=>options.length===1?options[0]:undefined;
  const source=(n:Node)=>n.range?file.content.slice(n.range[0],n.range[1]):"";
  const lineHint=/\bline (\d+):/.exec(message);
  let at:Node|undefined,offset:number|undefined,length=1,edit:Diagnostic["promEdit"];
  function propose(start:number,token:string,replacement:string){
    if(token.includes("\n") || replacement.includes("\n") || file.content.slice(start,start+token.length)!==token)return;
    const column=positions.linePos(start).col-1;
    edit={start:column,end:column+token.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
    offset=start;length=token.length;
  }
  function replaceToken(node:Node|undefined,token:string,replacement:string){
    if(!isScalar(node)||!node.range||!token)return;
    const raw=source(node),value=String(node.value),quote=node.type==="QUOTE_DOUBLE"?'"':node.type==="QUOTE_SINGLE"?"'":"";
    if(raw!==quote+value+quote || raw.includes("\n") || (quote && replacement.includes(quote)))return;
    const i=value.indexOf(token);
    if(i<0 || value.indexOf(token,i+1)>=0)return;
    propose(node.range[0]+quote.length+i,token,replacement);
  }
  const exprMatch=/\bexpr: ("(?:\\.|[^"\\])*"), time: ([^, ]+)/.exec(message);
  let assertion:YAMLMap|undefined;
  if(exprMatch){
    let expr:string|undefined;
    try{expr=JSON.parse(exprMatch[1]);}catch{}
    const matching=sequence("promql_expr_test").filter(isMap).filter(m=>m.get("expr")===expr);
    assertion=unique(matching.filter(m=>String(m.get("eval_time")??"0s")===exprMatch[2]))??unique(matching);
    at=assertion?.get("expr",true) as Node|undefined;
  }
  if(code==="field"){
    const info=/line (\d+): field (\S+) not found in type main\.(\w+)/.exec(message);
    if(info){
      const f=unique(fields.filter(f=>f.key===info[2] && f.keyNode.range && positions.linePos(f.keyNode.range[0]).line===Number(info[1])));
      at=f?.keyNode;
      const name=nearest(info[2],fieldNames[info[3]]??[]);
      if(name && f && !f.parent.has(name))replaceToken(at,info[2],name);
    }
  }else if(code==="order"){
    const name=message.split("evaluation order: ")[1];
    const seq=fields.find(f=>f.key==="group_eval_order")?.node;
    if(isSeq(seq)){
      const matches=seq.items.filter(isScalar).filter(n=>n.value===name);at=matches[1];
      const prev=seq.items[seq.items.indexOf(at)-1];
      if(isScalar(prev) && prev.range && at?.range && seq.range && seq.flow && !source(seq).includes("\n") &&
          /^[ \t]*,[ \t]*$/.test(file.content.slice(prev.range[1],at.range[0]))){
        const raw=source(seq);
        propose(seq.range[0],raw,raw.slice(0,prev.range[1]-seq.range[0])+raw.slice(at.range[1]-seq.range[0]));
      }
    }
  }else if(code==="unmatched" || code==="glob"){
    const files=sequence("rule_files");
    at=code==="unmatched"?unique(files.filter(n=>path.resolve(path.dirname(file.path),scalar(n))===message.split("no file match pattern ")[1])):unique(files);
  }else if(code==="duration"){
    const token=/in duration "([^"]+)"/.exec(message)?.[1];
    at=unique(fields.filter(f=>["interval","eval_time","evaluation_interval"].includes(f.key)&&scalar(f.node)===token))?.node;
    const amount=/^(\d+)(?:mins?|minutes?)$/.exec(token??"");
    if(token && amount)replaceToken(at,token,amount[1]+"m");
  }else if(code==="alert-name" || code==="alert-result"){
    const name=/alertname: (.*), time: /.exec(message)?.[1],time=/(?:eval_time |, time: )([^,\s]+)/.exec(message)?.[1];
    const group=/(?:^name: (.+),\n|\(in TestGroup (.+)\))/.exec(message);
    const groups=sequence("tests").filter(isMap).filter(g=>!group || g.get("name")===(group[1]??group[2]));
    const cases=groups.flatMap(g=>{const entries=g.get("alert_rule_test",true);return isSeq(entries)?entries.items.filter(isMap):[];})
      .filter(e=>code==="alert-name"?!e.get("alertname"):e.get("alertname")===name);
    const item=unique(cases.filter(e=>String(e.get("eval_time")??"0s")===time))??unique(cases);
    if(item)at=item.get(code==="alert-name"?"alertname":"exp_alerts",true) as Node??item;
  }else if(code==="sample-result")at=assertion?.get("exp_samples",true) as Node??at;
  else if(code==="hist-type" || code==="hist-count" || code==="sample-label"){
    const samples=assertion?.get("exp_samples",true),label=/err: labels ("(?:\\.|[^"\\])*")/.exec(message);
    let expected:string|undefined;
    try{if(label)expected=JSON.parse(label[1]);}catch{}
    const sample=isSeq(samples)?unique(samples.items.filter(isMap).filter(s=>s.get("labels")===expected)):undefined;
    const key=code==="sample-label"?"labels":"histogram";
    const field=fields.find(f=>f.parent===sample && f.key===key);
    if(field){
      at=field.node;
      if(code==="hist-type" && !sample?.has("value") && field.keyNode.range && at.range && /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(scalar(at))){
        const raw=file.content.slice(field.keyNode.range[0],at.range[1]);
        if(/^histogram:[ \t]*['"]?[+\d.-]+['"]?$/.test(raw))propose(field.keyNode.range[0],raw,"value: "+scalar(at));
      }
    }
  }else if(code==="series-values" || code==="series-labels" || code.startsWith("hist-")){
    // promtool synthesizes a load line followed by one line per input series in each group.
    const row=Number(/^(\d+):\d+:/.exec(message)?.[1])-2;
    const entries=fields.filter(f=>f.key==="input_series").map(f=>isSeq(f.node)?f.node.items[row]:undefined).filter(isMap);
    const key=code==="series-labels"?"series":"values";
    at=unique(entries)?.get(key,true) as Node|undefined;
    if(code==="hist-descriptor"){
      const token=/bad histogram descriptor found: "(\w+)"/.exec(message)?.[1];
      if(token){
        const value=scalar(at),hint=value.includes("counter_reset_hint:"+token);
        const options=hint?"unknown reset not_reset gauge":"schema sum count z_bucket z_bucket_w buckets offset n_buckets n_offset counter_reset_hint custom_values";
        const name=nearest(token,options.split(" "));
        if(name && (hint || value.includes(token+":")))replaceToken(at,token,name);
      }
    }else if(code==="hist-buckets"){
      const lists=[...scalar(at).matchAll(/\[[\d.eE+\-,\s]+\]/g)].filter(m=>m[0].includes(","));
      if(lists.length===1 && /^\[\s*[\d.+eE-]+(?:\s*,\s*[\d.+eE-]+)+\s*\]$/.test(lists[0][0]))
        replaceToken(at,lists[0][0],lists[0][0].replace(/\s*,\s*/g," "));
    }
  }
  if(code==="series-labels" || code==="sample-label"){
    const token=/unexpected identifier "(\w+)" in label set, expected string/.exec(message)?.[1];
    if(token && scalar(at).includes("="+token))replaceToken(at,"="+token,'="'+token+'"');
    else if(message.includes("unexpected <op:=~>") && /=~"[a-zA-Z0-9_-]+"/.test(scalar(at)))replaceToken(at,"=~","=");
  }
  const pos=offset??at?.range?.[0],location=pos===undefined?undefined:positions.linePos(pos);
  const line=Math.min(lines.length,Math.max(1,location?.line??Number(lineHint?.[1]??1))),column=location?.col??1;
  return {source:"promtool",code:"test/"+code,path:file.path,line,column,endColumn:column+length,message,
    severity:code==="unmatched"?"warning":"error",promEdit:edit,reportedSourceLine:lines[line-1],buildSourceStamp:file.stamp};
}
async function attachAlertDefinitions(root:string,testFile:string,ruleFiles:unknown,items:Diagnostic[],signal:AbortSignal){
  const alerts=new Map<string,Diagnostic[]>();
  for(const item of items){
    const name=/^alertname: (.+), time: /m.exec(item.message)?.[1];
    if(name && item.code==="test/alert-result")alerts.set(name,[...(alerts.get(name)??[]),item]);
  }
  if(!alerts.size || !isSeq(ruleFiles))return;
  const visited=new Set<string>();
  for(const pattern of ruleFiles.items){
    signal.throwIfAborted();
    if(!isScalar(pattern) || typeof pattern.value!=="string")continue;
    const absolute=path.resolve(path.dirname(testFile),pattern.value);
    const directory=await within(root,path.dirname(absolute)).catch(()=>undefined);
    if(!directory)continue;
    const leaf=path.basename(absolute);
    let names=[leaf];
    if(/[*?\[]/.test(leaf)){
      // Only use glob syntax shared by filepath.Glob and path.matchesGlob.
      if(/[{}()!]/.test(leaf))continue;
      names=(await fs.readdir(directory).catch(()=>[])).filter(name=>path.matchesGlob(name,leaf));
    }
    for(const name of names){
      signal.throwIfAborted();
      const file=await within(root,path.join(directory,name)).catch(()=>undefined);
      if(!file || visited.has(file))continue;
      visited.add(file);
      const source=await readText(root,file).catch(()=>undefined);
      if(!source)continue;
      const positions=new LineCounter(),doc=parseDocument(source.content,{logLevel:"silent",lineCounter:positions});
      const groups=doc.get("groups",true);
      if(!isSeq(groups))continue;
      for(const group of groups.items.filter(isMap)){
        const rules=group.get("rules",true);
        if(!isSeq(rules))continue;
        for(const rule of rules.items.filter(isMap)){
          const alert=rule.get("alert",true);
          if(!isScalar(alert)||!alert.range)continue;
          const {line,col}=positions.linePos(alert.range[0]);
          const loc:DiagnosticLocation={path:file,relativePath:path.relative(root,file).split(path.sep).join("/"),line,column:col,message:String(alert.value)};
          for(const item of alerts.get(loc.message)??[]){
            (item.relatedLocations??=[]).push(loc);
            (item.relatedNotes??=[]).push(loc.message);
          }
        }
      }
    }
  }
}
export async function inspectPromTests(root:string,input:string,tool:string,signal:AbortSignal){
  const file=await readText(root,input);
  signal.throwIfAborted();
  let stop:(()=>void)|undefined;
  const result=await execute(tool,["test","rules",file.path],root,{spawned:child=>{
    stop=()=>{void killTree(child).catch(()=>{});};
    signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
  }}).finally(()=>{if(stop)signal.removeEventListener("abort",stop);});
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  const records=messages(result.stderr).filter(m=>result.code!==0 || m.includes("WARNING:"));
  if(result.code!==0 && !records.length)records.push(result.stdout.trim()||"promtool exited with code "+result.code);
  const positions=new LineCounter(),doc=parseDocument(file.content,{lineCounter:positions,logLevel:"silent"});
  const fields=collect(doc.contents),lines=file.content.split(/\r?\n/);
  const items=records.map(m=>diagnostic(m,file,fields,positions,lines));
  await attachAlertDefinitions(root,file.path,doc.get("rule_files",true),items,signal);
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  return {path:file.path,stamp:file.stamp,items};
}
