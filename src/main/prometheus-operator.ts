import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {Ajv,type ErrorObject} from "ajv";
import {isAlias,isMap,isNode,isScalar,isSeq,LineCounter,parseAllDocuments,parseDocument,stringify,type Document,type Node} from "yaml";
import schema from "../../resources/schemas/prometheus-operator.json";
import type {Diagnostic,FileContent} from "../shared/types";
import {extraRuleCode,type OperatorCode} from "../shared/prometheus-operator-help";
import {inspectPrometheus} from "./prometheus-inspection";
import {nearest} from "./yaml-enum-actions";
import {readText} from "./workspace";

type Keys=(string|number)[];
type RuleSpec={groups?:{partial_response_strategy?:string;rules?:{expr:string|number}[]}[]};
const validate=new Ajv({allErrors:true,strict:false}).compile<RuleSpec>(schema.then.properties.spec);
function atPath(doc:Document,keys:Keys,keyNode=false){
  let node:unknown=doc.contents,alias=false;
  for(const [i,key] of keys.entries()){
    if(isAlias(node)){node=node.resolve(doc);alias=true;}
    if(isMap(node)){
      const pair=node.items.find(p=>isScalar(p.key) && String(p.key.value)===String(key));
      node=i===keys.length-1 && keyNode?pair?.key:pair?.value;
    }else if(isSeq(node))node=node.items[Number(key)];
    else break;
  }
  if(isAlias(node))return {node,alias:true};
  return {node:isNode(node)?node:undefined,alias};
}
function pathAt(node:unknown,offset:number,keys:Keys=[]):{keys:Keys;node:Node;keyNode?:boolean}|undefined{
  if(!isNode(node) || !node.range || offset<node.range[0] || offset>=node.range[1])return;
  if(isMap(node)){
    for(const pair of node.items){
      if(!isScalar(pair.key))continue;
      const child=[...keys,String(pair.key.value)];
      if(pair.key.range && offset>=pair.key.range[0] && offset<pair.key.range[1])return {keys:child,node:pair.key,keyNode:true};
      const next=pathAt(pair.value,offset,child);if(next)return next;
    }
  }else if(isSeq(node)){
    for(let i=0;i<node.items.length;i++){const next=pathAt(node.items[i],offset,[...keys,i]);if(next)return next;}
  }
  return {keys,node};
}
function schemaIssue(error:ErrorObject,keys:Keys,value:unknown,raw:string){
  const field=keys.at(-1),parent=keys.at(-2);
  let code:OperatorCode="structure",replacement:string|undefined;
  if(field==="partial_response_strategy"){
    code="strategy";if(typeof value==="string")replacement=nearest(value,["warn","abort"]);
  }else if(field==="expr"){
    code="expr";if(typeof value==="number" && Number.isFinite(value))replacement=JSON.stringify(raw);
  }else if(parent==="labels" || parent==="annotations"){
    code="text";if(typeof value==="number" || typeof value==="boolean")replacement=JSON.stringify(raw);
  }else if(field==="limit"){
    code="limit";if(typeof value==="string" && /^(?:0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value)))replacement=value;
  }else if(["for","keep_firing_for","query_offset","interval"].includes(String(field))){
    code="duration";
    if(value===0)replacement='"0"';
    if(typeof value==="string"){
      const m=/^(\d+)(seconds?|secs?|minutes?|mins?|hours?)$/.exec(value);
      if(m)replacement=m[1]+m[2][0];
    }
  }else if(field==="name" || error.params.missingProperty==="name")code="group";
  return {code,replacement};
}
export async function inspectOperator(root:string,input:string,tool:string,signal:AbortSignal){
  const file:FileContent=await readText(root,input),lines=file.content.split(/\r?\n/),positions=new LineCounter();
  const docs=parseAllDocuments(file.content,{lineCounter:positions,version:"1.1",logLevel:"silent"});
  const items:Diagnostic[]=[];
  function report(code:OperatorCode,message:string,offset:number,raw="",replacement?:string){
    const {line,col}=positions.linePos(offset);
    const canEdit=replacement!==undefined && raw.length>0 && !/[\n\r]/.test(raw) && lines[line-1]?.slice(col-1,col-1+raw.length)===raw;
    items.push({path:file.path,line,column:col,endColumn:col+(canEdit?raw.length:1),code:"operator/"+code,source:"Prometheus Operator",severity:"error",
      message,buildSourceStamp:file.stamp,reportedSourceLine:lines[line-1],
      promEdit:canEdit?{start:col-1,end:col-1+raw.length,replacement:replacement!,ru:"Заменить на "+replacement,en:"Replace with "+replacement}:undefined});
  }
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-rule-"));
  try{
    for(const [i,doc] of docs.entries()){
      signal.throwIfAborted();
      if(doc.get("kind")!=="PrometheusRule" || doc.get("apiVersion")!=="monitoring.coreos.com/v1")continue;
      if(doc.errors.length){for(const error of doc.errors)report("yaml",error.message,error.pos[0]);continue;}
      const spec=doc.get("spec",true);
      if(!isNode(spec)){report("structure","PrometheusRule requires spec",doc.contents?.range?.[0]??0);continue;}
      const specNode:Node=spec;
      let value;
      try{value=spec.toJS(doc,{maxAliasCount:100});}catch(error){report("yaml",String(error),spec.range?.[0]??0);continue;}
      if(!validate(value)){
        const seen=new Set<string>();
        for(const error of validate.errors??[]){
          if(seen.has(error.instancePath))continue;seen.add(error.instancePath);
          const keys=["spec",...error.instancePath.split("/").slice(1).map(s=>s.replaceAll("~1","/").replaceAll("~0","~"))];
          const {node,alias}=atPath(doc,keys);
          const range=node?.range??spec.range;
          const raw=isScalar(node) && range?file.content.slice(range[0],range[1]):"";
          const {code,replacement}=schemaIssue(error,keys,isScalar(node)?node.value:undefined,raw);
          const detail=error.params.missingProperty?"missing "+error.params.missingProperty:error.message??error.keyword;
          report(code,"PrometheusRule /spec"+error.instancePath+" — "+detail,range?.[0]??0,raw,alias?undefined:replacement);
        }
        continue;
      }
      // This field configures Thanos Ruler. Prometheus Operator omits it from the
      // Prometheus rule file, even though it is a valid field of the CRD.
      for(const group of value.groups??[]){
        delete group.partial_response_strategy;
        for(const rule of group.rules??[])if(typeof rule.expr==="number")rule.expr=String(rule.expr);
      }
      const projection=stringify(value,{lineWidth:0}),projected=parseDocument(projection);
      const starts=[0];for(const m of projection.matchAll(/\n/g))starts.push(m.index+1);
      const generated=path.join(temp,"rules-"+i+".yaml");
      await fs.writeFile(generated,projection);
      const result=await inspectPrometheus(temp,generated,tool,signal);if(!result)return null;
      function locate(line:number,column:number){
        const start=starts[line-1]??0;
        const indent=/^[ \t]*/.exec(projection.slice(start))![0].length;
        const offset=start+Math.max(column-1,indent);
        const hit=pathAt(projected.contents,offset);
        const bound=hit?atPath(doc,["spec",...hit.keys],hit.keyNode):{node:specNode,alias:false};
        return {...bound,hit,offset,at:bound.node?.range?.[0]??specNode.range?.[0]??0};
      }
      for(const issue of result.items){
        const {node,alias,hit,offset,at}=locate(issue.line,issue.column);
        let position=at,edit:Diagnostic["promEdit"];
        if(isScalar(node) && node.range && hit && isScalar(hit.node) && hit.node.range){
          const original=file.content.slice(node.range[0],node.range[1]);
          const printed=projection.slice(hit.node.range[0],hit.node.range[1]);
          const delta=offset-hit.node.range[0];
          if(original===printed)position=at+delta;
          if(issue.promEdit && !alias){
            const token=projection.slice(offset,offset+issue.promEdit.end-issue.promEdit.start);
            const first=original.indexOf(token);
            const local=original===printed?delta:token && first>=0 && original.lastIndexOf(token)===first && printed.indexOf(token)===delta && printed.lastIndexOf(token)===delta?first:-1;
            if(local>=0 && original.slice(local,local+token.length)===token){
              position=at+local;
              const start=positions.linePos(position).col-1;
              edit={...issue.promEdit,start,end:start+token.length};
            }
          }
        }
        const extra=extraRuleCode(issue.message);
        if(!edit && extra && !alias && isScalar(node) && node.range && hit?.keys.at(-1)==="expr" && typeof node.value==="string"){
          const expr=node.value,raw=file.content.slice(node.range[0],node.range[1]);
          let replacement:string|undefined;
          if(extra==="matching" && /^(?:\d+(?:\.\d+)?\s*[+*/-]\s*(?:on|ignoring)\([\w, ]*\)\s*[\w:]+|[\w:]+\s*[+*/-]\s*(?:on|ignoring)\([\w, ]*\)\s*\d+(?:\.\d+)?)$/.test(expr))
            replacement=expr.replace(/(?:on|ignoring)\([\w, ]*\)\s*/,"");
          if(extra==="timestamp-form"){
            const name=/^[\w:]+\s*@\s*([a-zA-Z_]+)\(\)$/.exec(expr)?.[1],choice=name && nearest(name,["start","end"]);
            if(choice)replacement=expr.replace(name+"()",choice+"()");
          }
          if(extra==="matcher" && /^[\w:]+\{\w+!=~"[^"\\]*"\}$/.test(expr))replacement=expr.replace("!=~","!~");
          if(extra==="matcher" && /^[\w:]+\{\w+=[0-9]+\}$/.test(expr))replacement=expr.replace(/=(\d+)\}/,'="$1"}');
          const quote=node.type==="QUOTE_SINGLE"?"'":node.type==="QUOTE_DOUBLE"?'"':"";
          if(replacement && raw===quote+expr+quote && !(quote && replacement.includes(quote))){
            position=node.range[0]+quote.length;
            const start=positions.linePos(position).col-1;
            edit={start,end:start+expr.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement};
          }
        }
        const pos=positions.linePos(position);
        const relatedLocations=issue.relatedLocations?.map(loc=>{
          const point=positions.linePos(locate(loc.line,loc.column).at);
          return {...loc,path:file.path,relativePath:path.relative(root,file.path),line:point.line,column:point.col};
        });
        items.push({...issue,code:extra?"operator/"+extra:issue.code,path:file.path,line:pos.line,column:pos.col,endColumn:edit?edit.end+1:pos.col+1,promEdit:edit,
          message:issue.message.replace(/^\d+:\d+:\s*/,""),relatedLocations,buildSourceStamp:file.stamp,reportedSourceLine:lines[pos.line-1]});
      }
    }
  }finally{
    // Remove only the generated files in this private, freshly created directory.
    for(const name of await fs.readdir(temp))await fs.unlink(path.join(temp,name));
    await fs.rmdir(temp);
  }
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  return {path:file.path,stamp:file.stamp,items};
}
