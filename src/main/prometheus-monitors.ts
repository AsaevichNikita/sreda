import fs from "node:fs/promises";
import path from "node:path";
import {Ajv} from "ajv";
import {isMap,isNode,isScalar,LineCounter,parseAllDocuments,type Document} from "yaml";
import serviceSchema from "../../resources/schemas/servicemonitors-spec.json";
import podSchema from "../../resources/schemas/podmonitors-spec.json";
import {fileTree,readText} from "./workspace";
import {nearest,yamlValue} from "./yaml-enum-actions";
import {inspectOperator} from "./prometheus-operator";
import type {Diagnostic,DiagnosticLocation} from "../shared/types";
import type {MonitorCode} from "../shared/prometheus-monitor-help";

type Obj=Record<string,unknown>;
type Keys=(string|number)[];
const object=(v:unknown):Obj=>v!==null && typeof v==="object" && !Array.isArray(v)?v as Obj:{};
const ajv=new Ajv({allErrors:true,strict:false,validateFormats:false});
const validators={ServiceMonitor:ajv.compile<Obj>(serviceSchema),PodMonitor:ajv.compile<Obj>(podSchema)};
const api="monitoring.coreos.com/v1";
interface Resource {file:string;doc:Document;positions:LineCounter;kind:string;name:string;namespace:unknown;labels:Obj;ports:Obj[];keys:Set<string>}
function parse(file:string,text:string){
  const positions=new LineCounter();
  return {file,positions,docs:parseAllDocuments(text,{lineCounter:positions,version:"1.1",logLevel:"silent"})};
}
function resources(bundle:ReturnType<typeof parse>){
  const result:Resource[]=[];
  for(const doc of bundle.docs){
    const kind=doc.get("kind"),version=doc.get("apiVersion");
    if(typeof kind!=="string" || doc.errors.length)continue;
    const core=version==="v1" && ["Service","Pod","Secret","ConfigMap"].includes(kind);
    const template=version==="apps/v1" && ["Deployment","StatefulSet","DaemonSet","ReplicaSet"].includes(kind) || version==="batch/v1" && kind==="Job";
    if(!core && !template)continue;
    const name=doc.getIn(["metadata","name"]);if(typeof name!=="string")continue;
    const read=(keys:Keys)=>{const node=doc.getIn(keys,true);return isNode(node)?node.toJS(doc,{maxAliasCount:100}):undefined;};
    try{
      const base=template?["spec","template"]:[],labels=object(read([...base,"metadata","labels"]));
      const ports:Obj[]=[],keys=new Set<string>();
      if(kind==="Service"){
        const values=read(["spec","ports"]);if(Array.isArray(values))ports.push(...values.map(object));
      }else if(template || kind==="Pod"){
        for(const key of ["containers","initContainers"]){
          const containers=read([...base,"spec",key]);if(Array.isArray(containers))for(const c of containers){
            if(Array.isArray(c?.ports))ports.push(...c.ports.map(object));
          }
        }
      }else{
        for(const key of ["data",kind==="Secret"?"stringData":"binaryData"]){
          const fields=doc.get(key,true);if(isMap(fields))for(const pair of fields.items)if(isScalar(pair.key))keys.add(String(pair.key.value));
        }
      }
      result.push({doc,file:bundle.file,positions:bundle.positions,kind,name,labels,namespace:doc.getIn(["metadata","namespace"]),ports,keys});
    }catch{continue;}
  }
  return result;
}
function duration(value:unknown){
  if(typeof value!=="string" || !/^(?:\d+(?:ms|[smhdwy]))+$/.test(value))return;
  const units:Record<string,number>={ms:1,s:1000,m:60000,h:3600000,d:86400000,w:604800000,y:31536000000};
  return [...value.matchAll(/(\d+)(ms|[smhdwy])/g)].reduce((sum,m)=>sum+Number(m[1])*units[m[2]],0);
}
function matches(selector:Obj,labels:Obj){
  if(!Object.entries(object(selector.matchLabels)).every(([k,v])=>labels[k]===v))return false;
  return !Array.isArray(selector.matchExpressions) || selector.matchExpressions.every(requirement=>{
    if(!requirement || typeof requirement.key!=="string" || (requirement.values!==undefined && !Array.isArray(requirement.values)))return false;
    const {key,operator,values}=requirement;
    switch(operator){
      case "In": return Object.hasOwn(labels,key) && values?.includes(labels[key]);
      case "NotIn": return !values?.includes(labels[key]);
      case "Exists": return Object.hasOwn(labels,key);
      case "DoesNotExist": return !Object.hasOwn(labels,key);
      default: return false;
    }
  });
}
function selectedResources(spec:Obj,service:boolean,namespace:unknown,references:Resource[]){
  const selector=object(spec.selector),ns=object(spec.namespaceSelector);
  if(!spec.selector || typeof spec.selector!=="object" || Array.isArray(spec.selector))return [];
  return references.filter(r=>(service?r.kind==="Service":["Pod","Deployment","DaemonSet","StatefulSet","ReplicaSet","Job"].includes(r.kind)) &&
    (ns.any===true || (Array.isArray(ns.matchNames) && ns.matchNames.length?ns.matchNames.includes(r.namespace):r.namespace===namespace)) &&
    matches(selector,r.labels));
}
function portName(value:string,targets:Resource[],service:boolean){
  if(!targets.length)return;
  const names=new Set(targets[0].ports.map(p=>p.name).filter((n): n is string=>typeof n==="string" && !!n));
  const numeric=/^\d+$/.test(value);
  const common=[...names].filter(n=>targets.every(r=>r.ports.some(p=>p.name===n && (!numeric || p[service?"port":"containerPort"]===Number(value)))));
  return numeric?(common.length===1?common[0]:undefined):nearest(value,common);
}
export async function inspectMonitors(root:string,input:string,signal:AbortSignal,promtool:()=>Promise<string>){
  const file=await readText(root,input),bundle=parse(file.path,file.content),lines=file.content.split(/\r?\n/);
  const items:Diagnostic[]=[],references=resources(bundle);
  for(const entry of await fileTree(root,path.dirname(file.path))){
    signal.throwIfAborted();
    if(entry.directory || entry.path===file.path || !/\.ya?ml$/i.test(entry.name))continue;
    const peer=await readText(root,entry.path).catch(()=>null);
    if(peer && /\b(?:Service|Pod|Deployment|DaemonSet|StatefulSet|ReplicaSet|Job|Secret|ConfigMap)\b/.test(peer.content))
      references.push(...resources(parse(peer.path,peer.content)));
  }
  for(const doc of bundle.docs){
    signal.throwIfAborted();
    const kind=doc.get("kind");
    if(doc.get("apiVersion")!==api || kind!=="ServiceMonitor" && kind!=="PodMonitor")continue;
    const namespace=doc.getIn(["metadata","namespace"]),service=kind==="ServiceMonitor";
    function report(code:MonitorCode,keys:Keys,detail:string,proposal?:string|number,related:Resource[]=[],warning=false){
      let node=doc.getIn(keys,true);
      if(!isNode(node))node=doc.getIn(keys.slice(0,-1),true);
      const offset=isNode(node) && node.range?node.range[0]:doc.contents?.range?.[0]??0;
      const {line,col}=bundle.positions.linePos(offset);
      const raw=isScalar(node) && node.range?file.content.slice(node.range[0],node.range[1]):"";
      const replacement=proposal!==undefined && raw && isScalar(node) && !node.anchor && !/[\r\n]/.test(raw)?yamlValue(proposal,raw):undefined;
      const locations:DiagnosticLocation[]=related.map(r=>{
        const key=r.doc.getIn(["metadata","name"],true),p=r.positions.linePos(isScalar(key) && key.range?key.range[0]:0);
        return {path:r.file,relativePath:path.relative(root,r.file).split(path.sep).join("/"),line:p.line,column:p.col,message:r.kind+" "+r.name};
      });
      items.push({path:file.path,source:"Prometheus Operator",code:"monitor/"+code,severity:warning?"warning":"error",line,column:col,endColumn:col+(raw && !raw.includes("\n")?raw.length:1),
        message:kind+" /"+keys.join("/")+" — "+detail,buildSourceStamp:file.stamp,reportedSourceLine:lines[line-1],
        relatedNotes:[...new Set(locations.map(l=>l.message))],relatedLocations:locations,promEdit:replacement===undefined?undefined:
          {start:col-1,end:col-1+raw.length,replacement,ru:"Заменить на "+replacement,en:"Replace with "+replacement}});
    }
    if(doc.errors.length){report("yaml",[],doc.errors[0].message);continue;}
    let spec:unknown;
    try{const node=doc.get("spec",true);spec=isNode(node)?node.toJS(doc,{maxAliasCount:100}):undefined;}
    catch(error){report("yaml",["spec"],String(error));continue;}
    const validate=validators[kind],endpointKey=service?"endpoints":"podMetricsEndpoints";
    if(!validate(spec)){
      const seen=new Set<string>();
      for(const e of validate.errors??[]){
        if(seen.has(e.instancePath))continue;seen.add(e.instancePath);
        const keys=["spec",...e.instancePath.split("/").slice(1).map(s=>s.replaceAll("~1","/").replaceAll("~0","~"))];
        const field=keys.at(-1)!,value=doc.getIn(keys);let code:MonitorCode="structure",fix:string|number|undefined;
        if(field==="port"){
          code="port-type";
          if(typeof value==="number" && Number.isInteger(value))fix=portName(String(value),selectedResources(object(spec),service,namespace,references),service);
        }
        else if(field==="portNumber"){
          code="port-number";if(typeof value==="string" && /^[1-9]\d*$/.test(value) && Number(value)<=65535)fix=Number(value);
        }else if(["interval","scrapeTimeout"].includes(field)){
          code="duration";const m=typeof value==="string"?/^(\d+)(seconds?|secs?|minutes?|mins?|hours?)$/.exec(value):null;
          if(m)fix=m[1]+m[2][0];else if(value===0)fix="0";
        }else if(field==="bodySizeLimit"){code="size";if(value===0)fix="0";}
        else if(keys.includes("scrapeProtocols") || field==="fallbackScrapeProtocol")code="protocol";
        else if(e.keyword==="enum")code="enum";
        if(e.keyword==="enum" && typeof value==="string"){
          const choices=e.params.allowedValues as string[],lower=choices.filter(v=>v===v.toLowerCase());
          fix=nearest(value,field==="scheme"?lower:choices);
        }
        report(code,keys,e.keyword==="enum"?"allowed: "+e.params.allowedValues.join(", "):e.message+" "+(e.params.missingProperty??""),fix);
      }
      continue;
    }
    const selector=object(spec.selector);
    let validSelector=true;
    if(Array.isArray(selector.matchExpressions))for(const [i,r] of selector.matchExpressions.entries()){
      const path=["spec","selector","matchExpressions",i],ops=["In","NotIn","Exists","DoesNotExist"];
      if(!ops.includes(r.operator)){validSelector=false;report("selector-operator",[...path,"operator"],String(r.operator),nearest(r.operator,ops));}
      else if(["In","NotIn"].includes(r.operator)!==!!r.values?.length){
        validSelector=false;report("selector-values",[...path,r.values?"values":"operator"],r.operator);
      }
    }
    const targets=validSelector?selectedResources(spec,service,namespace,references):[];
    const endpoints=spec[endpointKey];
    if(!Array.isArray(endpoints))continue;
    for(const [i,ep] of endpoints.entries()){
      const path=["spec",endpointKey,i],interval=duration(ep.interval),timeout=duration(ep.scrapeTimeout);
      if(interval && timeout && timeout>interval)report("timeout",[...path,"scrapeTimeout"],ep.scrapeTimeout+" > "+ep.interval,ep.interval);
      const auth=["authorization","oauth2","basicAuth","bearerTokenSecret",...(service?["bearerTokenFile"]:[])].filter(k=>ep[k]!=null && ep[k]!=="");
      if(auth.length>1)report("auth",[...path,auth[1]],auth.join(", "));
      if(ep.authorization?.type?.trim().toLowerCase()==="basic")report("auth-basic",[...path,"authorization","type"],"Basic");
      for(const prefix of [[],["oauth2"]] as string[][]){
        const config=prefix.length?ep.oauth2:ep;if(!config)continue;
        if(config.proxyFromEnvironment && (config.proxyUrl || config.noProxy))report("proxy-env",[...path,...prefix,"proxyFromEnvironment"],"proxyFromEnvironment + "+(config.proxyUrl?"proxyUrl":"noProxy"));
        else if(config.noProxy && !config.proxyUrl)report("proxy-bypass",[...path,...prefix,"noProxy"],"noProxy requires proxyUrl");
        if(Object.keys(config.proxyConnectHeader??{}).length && !config.proxyUrl && !config.proxyFromEnvironment)
          report("proxy-headers",[...path,...prefix,"proxyConnectHeader"],"CONNECT");
      }
      for(const prop of ["ca","cert"]){
        const sel=ep.tlsConfig?.[prop];if(sel?.secret && sel?.configMap)report("tls-source",[...path,"tlsConfig",prop],"secret + configMap");
      }
      const tls=ep.tlsConfig;
      if(tls){
        for(const [material,fileField] of [["ca","caFile"],["cert","certFile"],["keySecret","keyFile"]])
          if(tls[material] && tls[fileField])report("tls-file",[...path,"tlsConfig",fileField],material+" + "+fileField);
        const cert=tls.cert || tls.certFile,key=tls.keySecret || tls.keyFile;
        if(!!cert!==!!key)report("tls-pair",[...path,"tlsConfig",cert?(tls.cert?"cert":"certFile"):(tls.keySecret?"keySecret":"keyFile")],"cert + key");
      }
      const bindings=["port",...(!service?["portNumber"]:[]),"targetPort"].filter(k=>ep[k]!=null && ep[k]!=="");
      if(bindings.length>1)report("port-shadow",[...path,bindings[1]],bindings[0]+" takes precedence over "+bindings.slice(1).join(", "),undefined,[],true);
      const field=bindings[0],value=ep[field];
      if(field && (!service || field==="port")){
        const portKey=typeof value==="number"?"containerPort":"name",missing=targets.filter(r=>!r.ports.some(p=>p[portKey]===value));
        if(missing.length){
          const fix=typeof value==="string" && missing.length===targets.length?portName(value,targets,service):undefined;
          const detail=missing.map(r=>r.kind+" "+r.name+" ["+r.ports.map(p=>[p.name,p.port??p.containerPort].filter(v=>v!=null).join(":")).join(", ")+"]").join("; ");
          report(service?"service-port":"pod-port",[...path,field],detail,fix,missing,true);
        }
      }
      function reference(keys:string[],type:"Secret"|"ConfigMap"){
        let sel=ep;for(const k of keys)sel=sel?.[k];
        if(!sel?.name || !sel.key || sel.optional===true)return;
        const objects=references.filter(r=>r.kind===type && r.name===sel.name && r.namespace===namespace);
        if(objects.length===1 && !objects[0].keys.has(sel.key))report("ref-key",[...path,...keys,"key"],type+" "+sel.name+" / "+sel.key,
          nearest(sel.key,[...objects[0].keys]),objects,true);
      }
      for(const keys of [["basicAuth","username"],["basicAuth","password"],["authorization","credentials"],["bearerTokenSecret"],["oauth2","clientSecret"],["tlsConfig","keySecret"]])reference(keys,"Secret");
      for(const keys of [["tlsConfig","ca"],["tlsConfig","cert"],["oauth2","clientId"]]){
        reference([...keys,"secret"],"Secret");reference([...keys,"configMap"],"ConfigMap");
      }
    }
  }
  if(bundle.docs.some(d=>d.get("kind")==="PrometheusRule" && d.get("apiVersion")===api)){
    const rules=await inspectOperator(root,input,await promtool(),signal);if(!rules || rules.stamp!==file.stamp)return null;
    items.push(...rules.items);
  }
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  return {path:file.path,stamp:file.stamp,items};
}
