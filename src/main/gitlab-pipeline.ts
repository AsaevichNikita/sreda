import fs from "node:fs/promises";
import path from "node:path";
import {isMap,isSeq,isScalar,parseDocument,LineCounter,type Node,type Scalar,type YAMLMap} from "yaml";
import {fileTree,readText} from "./workspace";
import {nearest,yamlValue} from "./yaml-enum-actions";
import type {GitLabFinding} from "../shared/gitlab-pipeline-help";
import type {Diagnostic,DiagnosticLocation,FileContent} from "../shared/types";

type Source = FileContent & {positions:LineCounter; lines:string[]};
type Site = {node:Node; source:Source};
type Job = {name:string; key:Site; fields:Map<string,Site>};
type Effective = {fields:Map<string,Site>; depth:number};
const globals=new Set(["include","workflow","default","variables","stages","types","image","services","cache","before_script","after_script","spec"]);
const isName=(node:unknown):node is Scalar<string>=>isScalar(node)&&!node.tag&&typeof node.value==="string";
const asNodes=(node:Node|undefined):Node[]=>isSeq(node)?node.items.filter((item):item is Node=>item!=null):node?[node]:[];
const inheritedFields=["stage","needs","dependencies","parallel","rules"];

function location(root:string,site:Site,message:string):DiagnosticLocation|undefined{
  if(!site.node.range)return;
  const {line,col}=site.source.positions.linePos(site.node.range[0]);
  return {path:site.source.path,relativePath:path.relative(root,site.source.path).split(path.sep).join("/"),line,column:col,message};
}

export async function inspectGitLabPipeline(root:string,input:string,signal:AbortSignal){
  const entry=await readText(root,input);
  const items:Diagnostic[]=[], jobs=new Map<string,Job>(), loaded=new Map<string,Source>();
  const seen=new Set<string>();
  let complete=true,stages:Site|undefined,visits=0,totalText=0;

  function add(code:GitLabFinding,site:Site,message:string,related?:Site,replacement?:string){
    if(!site.node.range)return;
    const {line,col}=site.source.positions.linePos(site.node.range[0]);
    const original=site.source.content.slice(site.node.range[0],site.node.range[1]);
    const lineText=site.source.lines[line-1];
    const result=related && location(root,related,isName(related.node)?related.node.value:"stages");
    const key=[site.source.path,code,line,col,message].join(":");
    if(seen.has(key))return;
    seen.add(key);
    const workflowEdit=replacement && !/[\r\n]/.test(original) && isName(site.node)?{
      start:col-1,end:col-1+original.length,replacement:yamlValue(replacement,original),
      ru:"Заменить на "+replacement,en:"Replace with "+replacement,
    }:undefined;
    items.push({source:"GitLab CI",code,path:site.source.path,line,column:col,endColumn:col+(/\r|\n/.test(original)?1:Math.max(original.length,1)),
      message,severity:"error",reportedSourceLine:lineText,buildSourceStamp:site.source.stamp,workflowEdit,
      relatedLocations:result?[result]:undefined,relatedNotes:result?[result.message]:undefined});
  }

  async function visit(file:FileContent,ancestors:Set<string>){
    signal.throwIfAborted();
    if(++visits>150 || (totalText+=file.content.length)>8_000_000 || ancestors.has(file.path)){complete=false;return;}
    const positions=new LineCounter();
    const source={...file,positions,lines:file.content.split(/\r?\n/)};
    loaded.set(file.path,source);
    // GitLab supports a separate spec header for inputs. It requires evaluation
    // before job names and paths can be resolved.
    const doc=parseDocument(file.content,{logLevel:"silent",lineCounter:positions,merge:false});
    if(doc.errors.length || !isMap(doc.contents) || doc.contents.has("<<") || doc.contents.has("spec")){
      complete=false;return;
    }
    const ancestry=new Set(ancestors).add(file.path);
    for(const include of asNodes(doc.contents.get("include",true) as Node|undefined)){
      if(visits>=150){complete=false;break;}
      const local=isMap(include) && !include.has("rules") && !include.has("inputs") ? include.get("local",true) :
        isName(include) && !/^(?:https?:|git:|git@)/i.test(include.value) ? include : undefined;
      if(!isName(local) || /[\\$*?\[\]{}:\x00-\x1f]/.test(local.value) ||
        local.value.split("/").includes("..") || /^\/\//.test(local.value)){
        complete=false;continue;
      }
      const relative=local.value.replace(/^\//,"");
      if(!relative){complete=false;continue;}
      try{
        // Always walk repeated includes in their merge order. A file already
        // seen in a sibling branch can repeat a deliberate override.
        const included=await readText(root,path.resolve(root,relative));
        await visit(included,ancestry);
      }catch(error){
        signal.throwIfAborted();
        complete=false;
        if((error as NodeJS.ErrnoException).code==="ENOENT"){
          const directory=path.dirname(path.resolve(root,relative));
          const siblings=await fileTree(root,directory).catch(()=>[]);
          const candidate=nearest(path.posix.basename(relative),siblings.filter(entry=>!entry.directory && /\.ya?ml$/i.test(entry.name))
            .map(entry=>entry.name));
          const prefix=local.value.slice(0,local.value.lastIndexOf("/")+1);
          add("local-include",{source,node:local},local.value,undefined,candidate===undefined?undefined:prefix+candidate);
        }
      }
    }
    for(const entry of doc.contents.items){
      if(!isName(entry.key))continue;
      const name=entry.key.value;
      if(name==="stages" || name==="types"){if(name==="stages" || !stages)stages={source,node:entry.value as Node};continue;}
      if(globals.has(name))continue;
      if(!isMap(entry.value) || entry.value.has("<<") || /\$/.test(name)){
        complete=false;continue;
      }
      const old=jobs.get(name);
      const fields=new Map(old?.fields);
      for(const {key,value} of entry.value.items)
        if(isName(key) && value && typeof value==="object")fields.set(key.value,{source,node:value as Node});
      jobs.set(name,{name,key:{source,node:entry.key},fields});
    }
  }
  await visit(entry,new Set());

  const stageNames=[".pre","build","test","deploy",".post"];
  if(stages){
    const flatten=(node:Node):string[]|undefined=>{
      if(isName(node))return [node.value];
      if(!isSeq(node))return;
      const names=node.items.map(child=>child?flatten(child as Node):undefined);
      if(names.every(list=>list!==undefined))return names.flat();
    };
    const defined=isSeq(stages.node)?flatten(stages.node):undefined;
    if(defined)stageNames.splice(1,3,...defined.filter(name=>name!==".pre" && name!==".post"));
    else complete=false;
  }

  if(complete){
    const effective=new Map<string,Effective|null>(), names=[...jobs.keys()];
    function resolve(job:Job,chain:Set<string>,remaining=12):Effective|null{
      const cached=effective.get(job.name);
      if(cached!==undefined)return cached;
      const parentList=job.fields.get("extends");
      const parents=asNodes(parentList?.node);
      const fields=new Map<string,Site>();
      let depth=0;
      for(const node of parents){
        if(!isName(node) || !parentList)return null;
        const site={node,source:parentList.source}, parent=jobs.get(node.value);
        if(!parent){
          add("extends-missing",site,job.name+" → "+node.value,undefined,nearest(node.value,names.filter(n=>n!==job.name)));
          return null;
        }
        if(chain.has(parent.name) || parent.name===job.name){
          add("extends-cycle",site,[...chain,job.name,parent.name].join(" → "),parent.key);
          return null;
        }
        if(remaining<=1){
          add("extends-depth",site,[...chain,job.name,parent.name].join(" → "),parent.key);
          return null;
        }
        const base=resolve(parent,new Set(chain).add(job.name),remaining-1);
        if(!base)return null;
        depth=Math.max(depth,1+base.depth);
        if(depth>11){
          add("extends-depth",site,job.name+" → "+node.value,parent.key);
          return null;
        }
        for(const [key,value] of base.fields)fields.set(key,value);
      }
      for(const key of inheritedFields){
        const site=job.fields.get(key);if(site)fields.set(key,site);
      }
      const result={fields,depth};
      effective.set(job.name,result);
      return result;
    }
    const runnable=[...jobs.values()].filter(job=>!job.name.startsWith("."));
    const visible=runnable.map(job=>job.name);
    const stageOf=(job:Job)=> {
      const value=effective.get(job.name);
      if(!value)return;
      const stage=value.fields.get("stage");
      if(!stage)return "test";
      if(isName(stage.node) && !stage.node.value.includes("$"))return stage.node.value;
    };
    for(const job of jobs.values())if(!effective.has(job.name))effective.set(job.name,resolve(job,new Set()));
    const parallelJobs=runnable.filter(job=>effective.get(job.name)?.fields.has("parallel")).map(job=>job.name);
    const possiblyGenerated=(name:string)=>parallelJobs.some(job=>name.startsWith(job+": [") || 
      name.startsWith(job+" ") && /^\d+\/\d+$/.test(name.slice(job.length+1)));
    for(const job of runnable){
      signal.throwIfAborted();
      const fields=effective.get(job.name)?.fields;
      if(!fields)continue;
      const stage=stageOf(job),index=stage===undefined?-1:stageNames.indexOf(stage);
      const stageSite=fields.get("stage");
      if(stage!==undefined && index===-1){
        add("stage-missing",stageSite??job.key,job.name+" → "+stage,stages,
          stageSite && nearest(stage,stageNames));
      }
      const needs=fields.get("needs"), extraRules=fields.get("rules");
      const needsGroups:Site[]=[];
      if(needs && isSeq(needs.node))needsGroups.push(needs);
      if(extraRules && isSeq(extraRules.node))for(const rule of extraRules.node.items){
        const field=isMap(rule)?rule.get("needs",true):undefined;
        if(isSeq(field))needsGroups.push({node:field,source:extraRules.source});
      }
      const localNeeds=new Set<string>();
      for(const group of needsGroups)for(const ref of asNodes(group.node)){
        if(isMap(ref) && (ref.has("project") || ref.has("pipeline") || ref.has("<<")))continue;
        const node=isMap(ref)?ref.get("job",true):ref;
        if(!isName(node) || node.value.includes("$"))continue;
        if(group===needs)localNeeds.add(node.value);
        const target=jobs.get(node.value),site={node,source:group.source};
        const optional=isMap(ref) && ref.get("optional")===true;
        if(optional || !target && possiblyGenerated(node.value))continue;
        if(!target || target.name.startsWith(".")){
          add("needs-missing",site,job.name+" → "+node.value,target?.key,
            nearest(node.value,visible.filter(name=>{
              const targetStage=stageOf(jobs.get(name)!);
              return name!==job.name && (index<0 || targetStage!==undefined &&
                stageNames.indexOf(targetStage)>=0 && stageNames.indexOf(targetStage)<=index);
            })));
        }else{
          const targetStage=stageOf(target);
          if(index>=0 && targetStage && stageNames.indexOf(targetStage)>index)
            add("needs-later",site,job.name+" ("+stage+") → "+target.name+" ("+targetStage+")",target.key);
        }
      }
      const deps=fields.get("dependencies");
      if(!deps || !isSeq(deps.node))continue;
      for(const node of deps.node.items){
        if(!isName(node) || node.value.includes("$"))continue;
        const site={node,source:deps.source},target=jobs.get(node.value);
        if(!target || target.name.startsWith(".")){
          if(possiblyGenerated(node.value))continue;
          add("dependencies-missing",site,job.name+" → "+node.value,target?.key,
            nearest(node.value,visible.filter(name=>{
              const targetStage=stageOf(jobs.get(name)!);
              return name!==job.name && (index<0 || targetStage!==undefined &&
                stageNames.indexOf(targetStage)>=0 && stageNames.indexOf(targetStage)<index);
            })));
          continue;
        }
        const targetStage=stageOf(target),targetIndex=targetStage===undefined?-1:stageNames.indexOf(targetStage);
        if(index>=0 && targetIndex>=index && !localNeeds.has(node.value))
          add("dependencies-stage",site,job.name+" ("+stage+") → "+target.name+" ("+targetStage+")",target.key);
        if(needs && isSeq(needs.node) && !extraRules && !localNeeds.has(node.value))
          add("dependencies-subset",site,job.name+" → "+node.value,target.key);
      }
    }
  }
  for(const file of loaded.values()){
    signal.throwIfAborted();
    if((await fs.stat(file.path).catch(()=>null))?.mtimeMs!==file.stamp)return null;
  }
  return {path:entry.path,stamp:entry.stamp,items,partial:!complete};
}
