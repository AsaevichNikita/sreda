import {isMap,isScalar,isSeq,LineCounter,parseDocument,type YAMLMap,type Scalar,type Node} from "yaml";
import {execute,killTree} from "./process";
import {readText} from "./workspace";
import fs from "node:fs/promises";
import {nearest} from "./yaml-enum-actions";
import {promRuleCode,type PromRule} from "../shared/prometheus-rule-help";
import path from "node:path";
import type {Diagnostic,DiagnosticLocation} from "../shared/types";

const functions="abs absent absent_over_time avg_over_time ceil changes clamp clamp_max clamp_min count_over_time day_of_month day_of_week days_in_month delta deriv exp floor histogram_avg histogram_count histogram_fraction histogram_quantile histogram_sum hour idelta increase irate label_join label_replace last_over_time ln log10 log2 max_over_time min_over_time minute month pi predict_linear present_over_time quantile_over_time rate resets round scalar sgn sort sort_desc sqrt stddev_over_time stdvar_over_time sum_over_time time timestamp vector year".split(" ");

function editAt(code:PromRule,tail:string,message:string){
  let token:string|undefined,replacement:string|undefined,skip=0;
  if(code==="function"){
    token=/unknown function with name "(\w+)"/.exec(message)?.[1];
    if(token && tail.startsWith(token+"("))replacement=nearest(token,functions);
  }else if(code==="instant-to-range"){
    token=/^([a-zA-Z_:][\w:]*)(?=\s*[,)])/.exec(tail)?.[1];
    if(token)replacement=token+"[5m]";
  }else if(code==="scalar-compare"){
    token=/^(==|!=|<=|>=|[<>])/.exec(tail)?.[0];if(token)replacement=token+" bool";
  }else if(code==="bool-arithmetic"){
    token=/^([+*/%^*-])\s+bool\b/.exec(tail)?.[0];if(token)replacement=token[0];
  }else if(code==="range-expression"){
    token=/^\[(?:\d+(?:ms|[smhdwy]))+\]/.exec(tail)?.[0];if(token)replacement=token.slice(0,-1)+":]";
  }else if(code==="selector-empty"){
    const selector=/^\{\s*[\w:]+\s*=~\s*"\.\*"\s*\}/.exec(tail);
    if(selector){skip=selector[0].indexOf(".*");token=".*";replacement=".+";}
  }else if(code==="metric-repeat"){
    const match=/^([a-zA-Z_:][\w:]*)\{\s*__name__\s*=\s*"\1"\s*\}/.exec(tail);
    if(match){token=match[0];replacement=match[1];}
  }
  if(token && replacement && tail.slice(skip).startsWith(token))return {skip,token,replacement};
}

// Map a PromQL UTF-8 byte column back to the YAML source. Only offer an edit
// if the source actually contains the decoded query at that position.
function querySite(node:Scalar,text:string,lines:string[],positions:LineCounter,row:number,column:number){
  if(!node.range || typeof node.value!=="string")return;
  const queryLine=node.value.split("\n")[row-1];if(queryLine===undefined)return;
  const raw=text.slice(node.range[0],node.range[1]),start=positions.linePos(node.range[0]);
  const bytes=Buffer.from(queryLine);
  if(column<1 || column-1>bytes.length)return;
  const character=bytes.subarray(0,column-1).toString().length;
  let physical=start.line,indent=start.col-1;
  if(node.type==="BLOCK_LITERAL"){
    physical+=row;
    const end=positions.linePos(node.range[1]);
    const line=lines[physical-1];
    if(physical>end.line || !queryLine || !line?.endsWith(queryLine))return;
    indent=line.length-queryLine.length;
  }else if(node.type==="BLOCK_FOLDED"){
    const offset=node.value.split("\n").slice(0,row-1).reduce((n,s)=>n+s.length+1,0)+character;
    let cursor=0;
    for(const [index,source] of raw.split(/\r?\n/).slice(1).entries()){
      const fragment=source.trim();if(!fragment)continue;
      const begin=node.value.indexOf(fragment,cursor);
      if(begin<0 || node.value.slice(cursor,begin).trim())return;
      cursor=begin+fragment.length;
      if(begin<=offset && offset<cursor)
        return {line:start.line+index+1,column:source.indexOf(fragment)+offset-begin+1};
    }
    return;
  }else{
    const quote=node.type==="QUOTE_SINGLE"?"'":node.type==="QUOTE_DOUBLE"?'"':"";
    if(row!==1 || node.value.includes("\n") || raw!==quote+node.value+quote)return;
    indent+=quote.length;
  }
  return {line:physical,column:indent+character+1};
}

export async function inspectPrometheus(root:string,input:string,tool:string,signal:AbortSignal){
  const file=await readText(root,input),text=file.content;
  signal.throwIfAborted();
  let stop:(()=>void)|undefined;
  const result=await execute(tool,["check","rules","--lint-fatal",file.path],root,{spawned:child=>{
    stop=()=>{void killTree(child).catch(()=>{});};
    signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
  }}).finally(()=>{if(stop)signal.removeEventListener("abort",stop);});
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  const items:Diagnostic[]=[];
  if(result.code===0)return {path:file.path,stamp:file.stamp,items};
  const positions=new LineCounter(),lines=text.split(/\r?\n/);
  const groups=parseDocument(text,{logLevel:"silent",lineCounter:positions}).get("groups",true);
  const entries=isSeq(groups)?groups.items.filter(isMap) as YAMLMap[]:[];
  const log=result.stderr.trim() || result.stdout.trim();
  const messages=log.split(/\r?\n/).map(s=>s.trim()).filter(s=>s && s!=="FAILED:" && !s.startsWith("Checking "));
  // A field decoding error and a duplicate rule report each span several lines.
  const records:string[]=[];
  for(const line of messages){
    if(line.startsWith(file.path+":"))records.push(line.slice(file.path.length+1).trim());
    else if(records.length)records[records.length-1]+="\n"+line;
    else records.push(line);
  }
  for(const message of new Set(records.length?records:[log||"promtool exited with code "+result.code])){
    const code=promRuleCode(message),header=/group ("(?:\\.|[^"\\])*"), rule (\d+),/.exec(message);
    const duplicate=/groupname: ("(?:\\.|[^"\\])*") is repeated/.exec(message);
    let group=entries.find(item=>JSON.stringify(item.get("name"))===header?.[1]);
    if(duplicate)group=entries.filter(item=>JSON.stringify(item.get("name"))===duplicate[1])[1];
    if(code==="group-empty")group=entries.find(item=>!item.get("name"));
    const rules=group?.get("rules",true),rule=header && isSeq(rules)?rules.items[Number(header[2])-1]:undefined;
    const expr=isMap(rule)?rule.get("expr",true):undefined;
    const coords=/^(\d+):(\d+):/.exec(message),yamlLine=/\bline (\d+):/.exec(message);
    let row=Number(coords?.[1])||Number(yamlLine?.[1])||1,col=Number(coords?.[2])||1;
    function anchor(node:unknown){
      const range=(node as Node|undefined)?.range;if(!range)return;
      const start=positions.linePos(range[0]);row=start.line;col=start.col;
    }
    if(!coords || !Number(coords[1]))anchor(rule??group?.get("name",true)??group);
    const related:DiagnosticLocation[]=[];
    if(code==="duplicate"){
      const names=new Set([...message.matchAll(/^Metric:\s*(.+)$/gm)].map(m=>m[1].trim()));
      const sets=new Map<string,Scalar[]>();
      for(const entry of entries){
        const members=entry.get("rules",true);if(!isSeq(members))continue;
        for(const member of members.items){
          if(!isMap(member))continue;
          const name=member.get("record",true)??member.get("alert",true);
          if(!isScalar(name) || !names.has(String(name.value)))continue;
          const labels=new Map<string,string>();
          for(const scope of [entry,member]){
            const fields=scope.get("labels",true);
            if(isMap(fields))for(const {key,value} of fields.items)labels.set(String(key),String(value));
          }
          const key=JSON.stringify([name.value,[...labels].sort()]);
          const matches=sets.get(key)??[];matches.push(name);sets.set(key,matches);
        }
      }
      for(const matches of sets.values())if(matches.length>1){
        anchor(matches[1]);
        for(const item of matches)if(item.range){
          const at=positions.linePos(item.range[0]);
          related.push({path:file.path,relativePath:path.relative(root,file.path),line:at.line,column:at.col,message:String(item.value)});
        }
      }
    }
    let edit:ReturnType<typeof editAt>;
    const query=/could not parse expression: (\d+):(\d+): parse error:/.exec(message);
    if(query && isScalar(expr)){
      anchor(expr);
      const site=querySite(expr,text,lines,positions,Number(query[1]),Number(query[2]));
      if(site){row=site.line;col=site.column;edit=editAt(code,lines[row-1].slice(col-1),message);}
    }else if(isMap(rule)){
      const field=/invalid field '([^']+)' in recording rule/.exec(message)?.[1];
      if(field)anchor(rule.items.find(({key})=>isScalar(key)&&key.value===field)?.key);
      if(code==="reserved-label")anchor(rule.getIn(["labels","__name__"],true));
      const annotation=/(annotation|label) "([^"]+)": template:/.exec(message);
      if(annotation){
        const scalar=rule.getIn([annotation[1]+"s",annotation[2]],true);
        anchor(scalar);
        const variable=/undefined variable "(\$\w+)"/.exec(message)?.[1];
        if(variable && isScalar(scalar) && scalar.range){
          const original=text.slice(scalar.range[0],scalar.range[1]);
          const at=original.indexOf(variable),replacement=nearest(variable,["$labels","$value","$externalLabels","$externalURL"]);
          if(at>=0 && original.indexOf(variable,at+1)<0 && !original.includes("\n") && replacement){
            col+=at;edit={skip:0,token:variable,replacement};
          }
        }
      }
    }
    row=Math.max(1,Math.min(lines.length,row));col=Math.max(1,Math.min(lines[row-1].length+1,col+(edit?.skip??0)));
    const start=col-1,replacement=edit?.replacement;
    items.push({code,source:"promtool",path:file.path,message,severity:code==="duplicate"?"warning":"error",line:row,column:col,
      endColumn:col+(edit?.token.length??1),buildSourceStamp:file.stamp,reportedSourceLine:lines[row-1],
      relatedNotes:related.map(item=>item.message),relatedLocations:related,
      promEdit:edit && replacement?{start,end:start+edit.token.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement}:undefined});
  }
  return {path:file.path,stamp:file.stamp,items};
}
