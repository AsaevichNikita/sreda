import {logstashPlugins,logstashHelp} from "../shared/logstash-rules";
import {nearest} from "./yaml-enum-actions";
import {parseLogstashPipeline,replaceLogstash,
  type LogstashIssue,type LogstashPlugin,type LogstashToken,type LogstashValue} from "./logstash-pipeline";

const dynamic=(value:LogstashValue)=>
  (value.kind==="string"||value.kind==="word") && /\$\{|%\{/.test(String(value.value));
const scalar=(value:LogstashValue)=>value.kind==="word"||value.kind==="string"||value.kind==="number"?value.value:undefined;
function quote(token:LogstashToken,value:string) {
  const delimiter=token.kind==="string"?token.text[0]:'"';
  return delimiter+value.replaceAll(delimiter,"\\"+delimiter)+delimiter;
}
const exactWord=/^[A-Za-z_][A-Za-z0-9_]+$/;
const booleanTypos:Record<string,string>={flase:"false",ture:"true"};

function pluginIssues(plugin:LogstashPlugin, issues:LogstashIssue[]) {
  const profileId=plugin.section+"/"+plugin.name;
  const options=Object.hasOwn(logstashPlugins,profileId)?logstashPlugins[profileId]:undefined;
  const present=new Map<string,number>();
  for(const {key} of plugin.settings)present.set(key,(present.get(key)??0)+1);
  function add(kind:string,key:string,token:LogstashToken,fix?:LogstashIssue["fix"]){
    issues.push({code:kind+"/"+profileId+"/"+key,start:token.start,end:token.end,fix});
  }
  if(options)for(const [key,option] of Object.entries(options))
    if(option.required&&!present.has(key))add("required",key,plugin.token);
  for(const setting of plugin.settings){
    const {value,key,token}=setting;
    if(value.kind==="plugin")pluginIssues(value.plugin,issues);
    if(!options||dynamic(value))continue;
    if(!Object.hasOwn(options,key)){
      if(key.length<3||/[\\$%]/.test(key))continue;
      const match=nearest(key,Object.keys(options).filter(candidate=>!present.has(candidate)&&Math.abs(candidate.length-key.length)<=2));
      if(match)add("unknown",key,token,replaceLogstash(token.start,token.end,
        token.kind==="string"?quote(token,match):match,"Заменить на "+match,"Replace with "+match));
      continue;
    }
    // The compiler combines repeated options into arrays.
    if((present.get(key)??0)>1)continue;
    const option=options[key];
    if(option.type==="other")continue;
    const supplied=value.kind==="array"?value.items:[value];
    if(supplied.some(dynamic))continue;
    if(option.type==="hash"&&!option.list){
      if(value.kind!=="hash"&&supplied.length%2!==0)add(option.type,key,value.token);
      continue;
    }
    if(!option.list&&supplied.length>1){add(option.type,key,value.token);continue;}
    const values=option.list?supplied:supplied.slice(0,1);
    for(const item of values){
      const actual=scalar(item);
      const valid=option.type==="enum"?option.choices?.includes(actual as string|number):
        option.type==="boolean"?actual==="true"||actual==="false":
        option.type==="number"?typeof actual==="number"||
          typeof actual==="string"&&/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(actual):true;
      if(valid||actual===undefined)continue;
      let fix:LogstashIssue["fix"];
      if(typeof actual==="string"&&(option.type==="enum"||option.type==="boolean")){
        const choices=option.type==="enum"?(option.choices??[]).filter((choice):choice is string=>
          typeof choice==="string"&&Math.abs(choice.length-actual.length)<=2):
          ["true","false"];
        const match=option.type==="boolean"&&Object.hasOwn(booleanTypos,actual)?booleanTypos[actual]:nearest(actual,choices);
        if(match){
          const wanted=item.token.kind==="name"&&exactWord.test(match)?match:quote(item.token,match);
          fix=replaceLogstash(item.token.start,item.token.end,wanted,"Заменить на "+match,"Replace with "+match);
        }
      }
      add(option.type,key,item.token,fix);
    }
  }
}

export function logstashIssues(text:string){
  const pipeline=parseLogstashPipeline(text);
  const issues:LogstashIssue[]=pipeline.issue?[pipeline.issue]:[];
  for(const plugin of pipeline.plugins)pluginIssues(plugin,issues);
  const lines=[0];
  for(let at=0;at<text.length;at++)if(text.charCodeAt(at)===10)lines.push(at+1);
  function position(offset:number){
    let low=0,high=lines.length;
    while(low+1<high){
      const mid=(low+high)>>>1;
      if(lines[mid]>offset)high=mid;
      else low=mid;
    }
    return {line:low,character:offset-lines[low]};
  }
  const range=(start:number,end:number)=>({start:position(start),end:position(end)});
  return issues.map(({code,start,end,fix})=>{
    const help=logstashHelp(code,"en");
    const location=code.includes("/")?code.split("/").slice(1).join(" · "):undefined;
    return {code,range:range(start,end),severity:code.startsWith("unknown/")?2:1,
      message:(location?location+" — ":"")+(help?.explanation??code),
      fix:fix?{ru:fix.ru,en:fix.en,edits:[{range:range(fix.start,fix.end),newText:fix.text}]}:undefined};
  });
}
