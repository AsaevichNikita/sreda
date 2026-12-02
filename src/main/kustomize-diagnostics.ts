import {isAlias,isMap,isScalar,isSeq,LineCounter,parseDocument,visit,type Node,type YAMLMap} from "yaml";
import {infrastructureProfile} from "../shared/infrastructure";
import {kustomizeHelp,type KustomizeCode} from "../shared/kustomize-help";
import {nearest} from "./yaml-enum-actions";

type Position={line:number;character:number};
type Range={start:Position;end:Position};
type Fix={range:Range;newText:string;ru:string;en:string};
type Issue={code:KustomizeCode;range:Range;fix?:Fix};
function analyze(file:string,text:string) {
  const issues:Issue[]=[];
  if(infrastructureProfile(file,text)!=="kustomize")return issues;
  const lines=new LineCounter(), doc=parseDocument(text,{lineCounter:lines,logLevel:"silent"});
  if(doc.errors.length || !isMap(doc.contents))return issues;
  const root:YAMLMap=doc.contents;
  let indirect=false;
  visit(doc,(_,n)=>{if(isAlias(n)||isScalar(n)&&n.value==="<<" || n && typeof n==="object" && "tag" in n && n.tag){indirect=true;return visit.BREAK;}});
  if(indirect)return issues;
  const pos=(i:number)=>{const p=lines.linePos(i);return {line:p.line-1,character:p.col-1};};
  const range=(a:number,b:number)=>({start:pos(a),end:pos(b)});
  function report(code:KustomizeCode,node:unknown,replace?:string,drop=false){
    const n=node as Node;if(!n?.range)return;
    const [a,b]=n.range,site=range(a,b),issue:Issue={code,range:site};
    const raw=text.slice(a,b),q=/^["']/.exec(raw)?.[0]??"";
    if(replace && isScalar(n) && !n.anchor && raw===q+n.value+q) {
      const newText=q+replace+q;
      issue.fix={range:site,newText,ru:"Заменить на "+newText,en:"Replace with "+newText};
    }
    if(drop && !n.anchor) {
      const start=text.lastIndexOf("\n",a-1)+1,next=text.indexOf("\n",b),end=next<0?text.length:next+1;
      const before=text.slice(start,a),after=text.slice(b,end);
      if(/^ *- +$/.test(before) && /^[ \t]*(?:#[^\r\n]*)?(?:\r?\n)?$/.test(after) && !/[\r\n]/.test(raw)){
        const newText=after.includes("#")?before.slice(0,before.indexOf("-"))+after.slice(after.indexOf("#")):"";
        issue.fix={range:range(start,end),newText,ru:"Удалить повторную запись",en:"Remove duplicate entry"};
      }
    }
    issues.push(issue);
  }
  function eachMap(key:string,cb:(m:YAMLMap)=>void) {
    const seq=root.get(key,true);
    if(isSeq(seq))for(const n of seq.items)if(isMap(n))cb(n);
  }
  const kind=root.get("kind"),version=root.get("apiVersion");
  if(typeof kind==="string" && kind && !["Component","Kustomization"].includes(kind))
    report("kind",root.get("kind",true),nearest(kind,["Kustomization","Component"]));
  if((!kind || kind==="Kustomization" || kind==="Component") && typeof version==="string" && version) {
    const expected="kustomize.config.k8s.io/"+(kind==="Component"?"v1alpha1":"v1beta1");
    if(version!==expected)report("version",root.get("apiVersion",true),expected);
  }
  const typos:Record<string,string>={nameSufix:"nameSuffix",namePreffix:"namePrefix",ressources:"resources",configmapGenerator:"configMapGenerator"};
  for(const p of root.items)if(isScalar(p.key) && typeof p.key.value==="string" && Object.hasOwn(typos,p.key.value)){
    const key=typos[p.key.value];report("typo",p.key,root.has(key)?undefined:key);
  }
  const sort=root.getIn(["sortOptions","order"],true);
  const sortOptions=root.get("sortOptions",true);
  if(isMap(sortOptions) && !sortOptions.has("order"))report("sort",sortOptions);
  if(isScalar(sort) && sort.value==="fifo" && isMap(root.getIn(["sortOptions","legacySortOptions"],true)))
    report("sortConflict",sort,"legacy");
  if(isScalar(sort) && typeof sort.value==="string" && !["fifo","legacy"].includes(sort.value))
    report("sort",sort,nearest(sort.value,["fifo","legacy"]));
  for(const key of ["configMapGenerator","secretGenerator"])eachMap(key,m=>{
    if(!m.get("name"))report("generatorName",m.get("name",true)??m);
    const literals=m.get("literals",true),seen=new Map<string,string>();
    if(isSeq(literals))for(const n of literals.items){
      if(!isScalar(n) || typeof n.value!=="string")continue;
      const i=n.value.indexOf("=");
      if(i<=0){report("literal",n);continue;}
      const key=n.value.slice(0,i);
      if(seen.has(key))report("duplicate",n,undefined,seen.get(key)===n.value);
      else seen.set(key,n.value);
    }
  });
  const resources=root.get("resources",true),seen=new Set<string>();
  if(isSeq(resources))for(const n of resources.items)if(isScalar(n) && typeof n.value==="string"){
    if(seen.has(n.value))report("resource",n,undefined,true);
    seen.add(n.value);
  }
  eachMap("patches",m=>{
    if(Boolean(m.get("path"))===Boolean(m.get("patch")))report("patch",m.get("patch",true)??m);
  });
  eachMap("replacements",m=>{
    if(m.get("path")){
      const targets=m.get("targets",true);
      if(m.get("source") || m.get("sourceValue")!=null || isSeq(targets) && targets.items.length)report("replacement",m.get("path",true));
    }else{
      const targets=m.get("targets",true);
      if((!m.has("source") && !m.has("sourceValue")) || !isSeq(targets) || !targets.items.length)
        report("endpoints",targets??m);
      else {
        if(m.get("source") && m.get("sourceValue")!=null)report("sourceConflict",m.get("sourceValue",true));
        for(const t of targets.items)if(isMap(t)&&!isMap(t.get("select",true)))report("targetSelect",t);
      }
    }
  });
  return issues;
}
const cache=new WeakMap<{text:string},Issue[]>();
function inspect(file:string,doc:{text:string}){
  let value=cache.get(doc);
  if(!value){value=analyze(file,doc.text);cache.set(doc,value);}
  return value;
}
export function kustomizeMarkers(file:string,doc:{text:string}){
  return inspect(file,doc).map(({code,range})=>({code,range,severity:1,source:"Kustomize",message:kustomizeHelp(code,"en")!.title}));
}
export function kustomizeActions(uri:string,file:string,doc:{text:string},start:number,end:number){
  return inspect(file,doc).flatMap(({range,fix})=>fix && range.start.line<=end && range.end.line>=start?
    [{title:fix.en,sredaTitle:{ru:fix.ru,en:fix.en},isPreferred:true,kind:"quickfix",sredaPreview:fix.newText||fix.en,
      edit:{changes:{[uri]:[{range:fix.range,newText:fix.newText}]}}}]:[]);
}
