import { isMap, isScalar, isSeq, parseAllDocuments, type Node, type YAMLMap } from "yaml";
import { infrastructureProfile } from "./infrastructure";

export interface PathReference {
  prefix:string;
  base:"document"|"workspace"|"chart"|"workflow";
  directory?:string;
  directoriesOnly?:boolean;
  rootSlash?:boolean;
  targetOS?:"windows"|"posix"|"portable";
  syntax:"portable"|"native"|"shell";
  scope?:"container"|"build-source"|"volume"|"node"|"remote"|"runtime"|"repository";
  hostMount?:boolean;
  quote:string;
  escaped:boolean;
  valueSyntax?:"yaml"|"xml";
  start?:number;
  end?:number;
}

// Hover and completion can query the same YAML text at many cursor positions.
// Keep one snapshot so opening more documents cannot grow this cache.
let recentYaml: { text: string; documents: ReturnType<typeof parseAllDocuments> } | undefined;

// In short Compose syntax the drive colon belongs to the path, on either side of the mount.
function mountSeparator(value:string,start:number) {
  const pathStart=/^[a-z]:[\\/]/i.test(value.slice(start))?start+2:start;
  let variables=0;
  for (let i=pathStart;i<value.length;i++) {
    if (value.startsWith("${",i)) { variables++; i++; }
    else if (value[i]==="}" && variables) variables--;
    else if (value[i]===":" && !variables) return i;
  }
  return value.length;
}

function platformOS(value:unknown):PathReference["targetOS"] {
  if (typeof value!=="string") return;
  if (/^windows(?:\/|$)/i.test(value)) return "windows";
  if (/^linux(?:\/|$)/i.test(value)) return "posix";
}

function yamlValue(node:Node|null, at:number, keys:(string|number)[]=[], parent?:YAMLMap):
    {start:number;end:number;keys:(string|number)[];parent?:YAMLMap;literal:boolean}|undefined {
  if (!node?.range || at<node.range[0] || at>node.range[1]) return;
  if (isScalar(node) && !node.tag && !node.anchor &&
      ["PLAIN","QUOTE_DOUBLE","QUOTE_SINGLE","BLOCK_LITERAL"].includes(node.type??""))
    return {start:node.range[0],end:node.range[1],keys,parent,literal:node.type==="BLOCK_LITERAL"};
  if (isMap(node)) for (const item of node.items) {
    if (!isScalar(item.key)) continue;
    const found=yamlValue(item.value as Node,at,[...keys,String(item.key.value)],node);
    if (found) return found;
  }
  if (isSeq(node)) for (let i=0;i<node.items.length;i++) {
    const found=yamlValue(node.items[i] as Node,at,[...keys,i],parent);
    if (found) return found;
  }
}

function shellReference(line:string, shell:"posix"|"powershell"|"cmd"):PathReference|undefined {
  if (/^\s*(?:#|::|rem\s)/i.test(line)) return;
  const p=/(?:^|\s)(?:"([^"]*)|'([^']*)|([^\s"';&|]*))$/.exec(line);
  if (!p) return;
  const prefix=p[1]??p[2]??p[3];
  const before=line.slice(0,line.length-p[0].trimStart().length);
  const command=/^\s*(cd|chdir|Set-Location|Get-Content|cat|source|pushd)\s+(?:\/d\s+)?$/i.exec(before);
  if (!/^\.\.?[\\/]/.test(prefix) && !command) return;
  if ((shell==="cmd" && p[2]!==undefined) || (shell==="posix" && prefix.includes("\\"))) return;
  return {prefix,base:"workspace",quote:p[1]!==undefined?'"':p[2]!==undefined?"'":"",escaped:false,
    syntax:shell==="posix"?"shell":"native",targetOS:shell==="cmd"?"windows":shell==="posix"?"posix":undefined,
    directoriesOnly:!!command && /^(?:cd|chdir|Set-Location|pushd)$/i.test(command[1])};
}

function runnerOS(runsOn:unknown):PathReference["targetOS"] {
  const labels=isMap(runsOn)?runsOn.get("labels",true):runsOn;
  const list=isSeq(labels)?labels.items.map(item=>isScalar(item)?item.value:null):isScalar(labels)?[labels.value]:[];
  const windows=list.some(label=>typeof label==="string" && /^windows(?:-|$)/i.test(label));
  const posix=list.some(label=>typeof label==="string" && /^(?:linux|ubuntu|macos)(?:-|$)/i.test(label));
  return windows===posix?"portable":windows?"windows":"posix";
}

function workflowRunDirectory(value:unknown, os:PathReference["targetOS"]) {
  if (typeof value!=="string" || /^[~\\/]|[:$*?{}\x00-\x1f]/.test(value)) return;
  if (value.includes("\\") && os!=="windows") return;
  return value.replaceAll("\\","/");
}

export function pathReference(file:string,text:string,at:number,language:string):PathReference|undefined {
  const lineStart=text.lastIndexOf("\n",at-1)+1, line=text.slice(lineStart,at);
  const profile=infrastructureProfile(file,text);
  const ref=(prefix:string,base:PathReference["base"],quote="",escaped=false,syntax:PathReference["syntax"]="portable"):PathReference=>
    ({prefix,base,syntax,quote,escaped});
  if (language==="helm") {
    const p=/\.Files\.(?:Get|GetBytes|Glob)\s+"([^"]*)$/.exec(line);
    return p?ref(p[1],"chart",'"',true):undefined;
  }
  if (/\.ya?ml$/i.test(file) || language==="yaml" || profile==="kustomize") {
    if (recentYaml?.text!==text) recentYaml={text,documents:parseAllDocuments(text,{logLevel:"silent"})};
    const document=recentYaml.documents.find(doc=>
      doc.range && at>=doc.range[0] && at<=doc.range[2]);
    if (!document) return;
    const hit=yamlValue(document.contents,at);
    if (!hit) return;
    const [group,,field,index,member]=hit.keys, last=hit.keys.at(-1);
    if (profile==="github-workflow" && group==="jobs" && field==="steps" && typeof index==="number" &&
        member==="run" && hit.keys.length===5) {
      if (hit.literal) {
        if (lineStart<=hit.start) return;
        const firstLine=text.indexOf("\n",hit.start)+1;
        if (text.slice(firstLine,lineStart).split(/\r?\n/).some(previous=>previous.trim() && !previous.trimStart().startsWith("#"))) return;
      } else if (/^['"]/.test(text[hit.start])) return;
      const job=["jobs",hit.keys[1]], runsOn=document.getIn([...job,"runs-on"],true);
      const os=document.hasIn([...job,"container"])?"posix":runnerOS(runsOn);
      const shell=hit.parent?.get("shell")??document.getIn([...job,"defaults","run","shell"])??
        document.getIn(["defaults","run","shell"]);
      const shellType=shell==="cmd"?"cmd":shell==="pwsh" || shell==="powershell"?"powershell":
        shell==="bash" || shell==="sh" || shell===undefined && os!=="windows"?"posix":
        shell===undefined && os==="windows"?"powershell":undefined;
      if (!shellType) return;
      const part=text.slice(Math.max(lineStart,hit.start),at);
      const reference=shellReference(part,shellType);
      const directory=workflowRunDirectory(hit.parent?.get("working-directory")??
        document.getIn([...job,"defaults","run","working-directory"])??
        document.getIn(["defaults","run","working-directory"])??".",os);
      if (!reference || directory===undefined) return;
      return {...reference,base:"workflow",directory,targetOS:reference.targetOS??os};
    }
    if (hit.literal) return;
    const scalar=text.slice(hit.start,hit.end), quote=/^["']/.exec(scalar)?.[0]??"";
    const end=hit.end-(quote && scalar.length>1 && scalar.endsWith(quote)?1:0), start=hit.start+quote.length;
    if (at<start || at>end || /[\r\n]/.test(scalar) || at===hit.start && !/\s/.test(text[at-1]??"")) return;
    const prefix=text.slice(start,at);
    const local={...ref(prefix,"document",quote,quote==='"'),valueSyntax:"yaml" as const,start,end};
    const scoped=(scope:NonNullable<PathReference["scope"]>,targetOS?:PathReference["targetOS"]):PathReference=>
      ({...local,scope,targetOS});
    if (profile==="compose") {
      const service=group==="services" && typeof hit.keys[1]==="string";
      const platform=service?document.getIn(["services",hit.keys[1],"platform"]):undefined;
      const targetOS=platform===undefined?"posix":platformOS(platform);
      if (service && field==="develop" && index==="watch" && typeof member==="number" && hit.keys.length===6) {
        if (last==="path") return local;
        if (last==="target") return scoped("container",targetOS);
      }
      if (service && (field==="working_dir" && hit.keys.length===3 ||
          ["configs","secrets"].includes(String(field)) && typeof index==="number" && member==="target" && hit.keys.length===5))
        return scoped("container",targetOS);
      if (group==="services" && field==="label_file" && (index===undefined || typeof index==="number" && hit.keys.length===4)) return local;
      if (service && ["volumes","devices"].includes(String(field)) && typeof index==="number") {
        if (field==="volumes" && member==="source" && hit.keys.length===5 && hit.parent?.get("type")==="bind")
          return {...local,hostMount:true};
        if (field==="volumes" && member==="target" && hit.keys.length===5) return scoped("container",targetOS);
        if (field==="volumes" && member==="volume" && last==="subpath" && hit.keys.length===6)
          return scoped("volume",targetOS);
        if (member===undefined) {
          const value=text.slice(start,end), sourceEnd=mountSeparator(value,0);
          const hostSource=/^(?:\.\.?[\\/]|[~\\/]|[a-z]:[\\/])/i.test(value);
          if (sourceEnd===value.length) {
            if (/^\.\.?[\\/]/.test(value)) return {...local,hostMount:true};
            if (hostSource && field==="volumes") return scoped("container",targetOS);
          } else if (at<=start+sourceEnd) {
            if (hostSource) return {...local,hostMount:true,end:start+sourceEnd};
          } else {
            const targetStart=sourceEnd+1, targetEnd=mountSeparator(value,targetStart);
            if (at<=start+targetEnd)
              return {...scoped("container",targetOS),start:start+targetStart,end:start+targetEnd,
                prefix:text.slice(start+targetStart,at)};
          }
        }
      }
      if (group==="services" && field==="build" && (index===undefined || index==="context" && hit.keys.length===4))
        return {...local,directoriesOnly:true};
      if (group==="services" && (field==="extends" && index==="file" && hit.keys.length===4 ||
          field==="env_file" && (index===undefined || typeof index==="number" &&
            (hit.keys.length===4 || hit.keys.length===5 && member==="path")))) return local;
      if (group==="services" && field==="build" && index==="dockerfile" && hit.keys.length===4) {
        const directory=hit.parent?.get("context")??".";
        if (typeof directory==="string" && !/[$:{}]/.test(directory) && !/^[~\\/]/.test(directory))
          return {...local,directory};
      }
      if (["configs","secrets"].includes(String(group)) && field==="file" && hit.keys.length===3) return local;
      if (group==="include" && typeof hit.keys[1]==="number") {
        if (hit.keys.length===2 || ["path","env_file"].includes(String(field)) &&
            (index===undefined || typeof index==="number" && hit.keys.length===4))
          return local;
        if (field==="project_directory" && hit.keys.length===3) return {...local,directoriesOnly:true};
      }
      return;
    }
    const kind=document.get("kind"), apiVersion=document.get("apiVersion");
    if (typeof apiVersion==="string" && typeof kind==="string") {
      if (apiVersion.startsWith("argoproj.io/") && kind==="Application" && group==="spec" &&
          (hit.keys[1]==="source" && hit.keys.length===3 || hit.keys[1]==="sources" &&
            typeof field==="number" && hit.keys.length===4) && last==="path") return scoped("repository","portable");
      const podSpec=kind==="Pod"?["spec"]:kind==="CronJob"?["spec","jobTemplate","spec","template","spec"]:
        ["Deployment","StatefulSet","DaemonSet","ReplicaSet","ReplicationController","Job"].includes(kind)?["spec","template","spec"]:[];
      if (/^(?:v1|apps\/v1|batch\/v1)$/.test(apiVersion) && podSpec.length && podSpec.every((key,i)=>hit.keys[i]===key)) {
        const [section,number,property,mountIndex]=hit.keys.slice(podSpec.length);
        const os=platformOS(document.getIn([...podSpec,"os","name"]))??
          platformOS(document.getIn([...podSpec,"nodeSelector","kubernetes.io/os"]));
        if (typeof number==="number" && section==="volumes" && property==="hostPath" && last==="path" &&
            hit.keys.length===podSpec.length+4) return scoped("node",os);
        if (typeof number==="number" && ["containers","initContainers","ephemeralContainers"].includes(String(section)) &&
            (property==="volumeMounts" && typeof mountIndex==="number" && last==="mountPath" && hit.keys.length===podSpec.length+5 ||
             property==="workingDir" && hit.keys.length===podSpec.length+3)) return scoped("container",os??"posix");
        if (typeof number==="number" && ["containers","initContainers","ephemeralContainers"].includes(String(section)) &&
            property==="volumeMounts" && typeof mountIndex==="number" && last==="subPath" && hit.keys.length===podSpec.length+5)
          return scoped("volume",os??"posix");
      }
    }
    if (profile==="github-workflow" && last==="working-directory") {
      const workflowDefault=hit.keys.join(".")==="defaults.run.working-directory";
      const jobDefault=group==="jobs" && hit.keys.slice(2).join(".")==="defaults.run.working-directory";
      const step=group==="jobs" && field==="steps" && typeof index==="number" && hit.keys.length===5 && hit.parent?.has("run");
      if (!(workflowDefault || jobDefault || step)) return;
      const job=["jobs",hit.keys[1]], runsOn=document.getIn([...job,"runs-on"],true);
      const targetOS=workflowDefault?"portable":document.hasIn([...job,"container"])?"posix":
        runnerOS(runsOn);
      return {...local,base:"workspace",syntax:"native",directoriesOnly:true,targetOS};
    }
    if (profile==="github-workflow" && last==="uses" && prefix.startsWith("./") && group==="jobs" &&
        (hit.keys.length===3 || field==="steps" && typeof index==="number" && hit.keys.length===5))
      return {...local,base:"workspace",targetOS:"portable"};
    if (profile==="gitlab-ci" && group==="include" &&
        (hit.keys.length===1 || hit.keys.length===2 && typeof hit.keys[1]==="number" ||
          hit.keys.length===3 && typeof hit.keys[1]==="number" && last==="local"))
      return {...local,base:"workspace",targetOS:"portable",rootSlash:true};
    if (profile==="kustomize" && (["resources","components","bases","configurations","transformers","generators","crds"].includes(String(group)) ||
        ["patches","replacements"].includes(String(group)) && last==="path")) return {...local,targetOS:"portable"};
    if (profile==="helmfile" && (["bases","values"].includes(String(group)) && hit.keys.length===2 && typeof last==="number" ||
        group==="helmfiles" && (hit.keys.length===2 && typeof last==="number" || hit.keys.length===3 && last==="path") ||
        group==="releases" && typeof hit.keys[1]==="number" && (
          ["values","secrets"].includes(String(field)) && typeof index==="number" && hit.keys.length===4 ||
          field==="chart" && hit.keys.length===3 && /^\.\.?\//.test(prefix))))
      return {...local,targetOS:"portable"};
    if (profile==="prometheus-tests" && group==="rule_files" && hit.keys.length===2 && typeof last==="number") return {...local,targetOS:"portable"};
    if (profile==="prometheus" && typeof last==="number" && (hit.keys.length===2 && ["rule_files","scrape_config_files"].includes(String(group)) ||
        group==="scrape_configs" && field==="file_sd_configs" && member==="files" && hit.keys.length===6))
      return {...local,targetOS:"portable"};
    if (profile?.startsWith("ansible")) {
      if (/^(?:ansible\.builtin\.)?(?:import_playbook|include_tasks|import_tasks)$/.test(String(last))) return {...local,targetOS:"portable"};
      const module=String(hit.keys.at(-2));
      const copy=/^(?:(?:ansible\.(?:builtin|windows)|ansible\.legacy)\.)?(win_)?(copy|template)$/.exec(module);
      const remoteSource=hit.parent?.get("remote_src");
      if (copy && (last==="dest" || last==="src" && /^(?:true|yes|on)$/i.test(String(remoteSource))) ||
          /^(?:(?:ansible\.(?:builtin|windows)|ansible\.legacy)\.)?(?:win_)?(?:file|stat)$/.test(module) && last==="path")
        return scoped("remote",module.split(".").at(-1)?.startsWith("win_")?"windows":"posix");
    }
    if (profile==="loki" && ["common.path_prefix", "storage_config.filesystem.directory", "runtime_config.file",
        "common.storage.filesystem.chunks_directory", "common.storage.filesystem.rules_directory"].includes(hit.keys.join(".")))
      return scoped("runtime");
    if (profile==="grafana-dashboards" && group==="providers" && typeof hit.keys[1]==="number" && field==="options" &&
        last==="path" && hit.keys.length===4 || profile==="logstash-settings" && hit.keys.length===1 &&
        ["path.config","path.data","path.logs","path.queue","path.dead_letter_queue"].includes(String(last)) ||
        profile==="logstash-pipelines" && typeof group==="number" && hit.keys.length===2 && last==="path.config") return scoped("runtime");
    if (!profile && /^\.\.?[\\/]/.test(prefix)) return {...local,syntax:"native"};
    return;
  }
  if (profile==="dockerfile") {
    const args=/^\s*(?:COPY|ADD)\s+(.*)$/i.exec(line)?.[1];
    const workdir=/^\s*WORKDIR\s+([^#]*)$/i.exec(line)?.[1];
    if (args===undefined && workdir===undefined) return;
    const tail=text.slice(at).split(/[\r\n]/,1)[0];
    const target=(prefix:string,suffix:string,quote="",scope:PathReference["scope"]="container"):PathReference=>{
      const stages=Array.from(text.slice(0,lineStart).matchAll(/^[ \t]*FROM[ \t]+(?:--platform=(\S+)[ \t]+)?\S+(?:[ \t]+AS[ \t]+(\S+))?/gim));
      const source=/(?:^|\s)--from=(\S+)/i.exec(args??"")?.[1];
      const stage=scope==="container"?stages.at(-1):source===undefined?undefined:
        /^\d+$/.test(source)?stages[Number(source)]:stages.find(entry=>entry[2]?.toLowerCase()===source.toLowerCase());
      return {...ref(prefix,"workspace",quote,quote==='"'),scope,targetOS:platformOS(stage?.[1]),
        start:at-prefix.length,end:at+suffix.length};
    };
    if (workdir!==undefined) return target(workdir,tail);
    const options=/^(?:--[\w-]+=\S+\s+)*/.exec(args!)![0];
    const rest=args!.slice(options.length), otherStage=/(?:^|\s)--from=/i.test(options);
    const localSource=(prefix:string,suffix:string,quote=""):PathReference|undefined=>
      !/^[a-z][\w+.-]*:\/\//i.test(prefix+suffix)?
        {...ref(prefix,"workspace",quote,quote==='"',quote?"portable":"shell"),targetOS:"portable",
          start:at-prefix.length,end:at+suffix.length}:undefined;
    if (rest.startsWith("[")) {
      const m=/(?:\[|,)\s*"([^"]*)$/.exec(rest);
      const suffix=/^([^"]*)"\s*([,\]])/.exec(tail);
      if (m && suffix) {
        if (suffix[2]==="]") return target(m[1],suffix[1],'"');
        return otherStage?target(m[1],suffix[1],'"',"build-source"):localSource(m[1],suffix[1],'"');
      }
    } else {
      const m=/(?:^|\s)([^\s"']*)$/.exec(rest);
      if (m && !rest.startsWith("--")) {
        const suffix=/^\S*/.exec(tail)![0];
        if (/\s/.test(rest) && !tail.slice(suffix.length).trim()) return target(m[1],suffix);
        return otherStage?target(m[1],suffix,"","build-source"):localSource(m[1],suffix);
      }
    }
    return;
  }
  if (language==="markdown") {
    const p=/\]\((<?)([^<>()]*)$/.exec(line);
    return p?{...ref(p[2],"document",p[1]),targetOS:"portable"}:undefined;
  }
  const inc=/^\s*#\s*include\s+"([^"]*)$/.exec(line);
  if (inc && ["c","cpp"].includes(language)) return ref(inc[1],"document",'"');
  const ps=/\.ps(?:1|m1|d1)$/i.test(file), batch=/\.(?:bat|cmd)$/i.test(file);
  if (ps || batch || profile==="bash" || language==="shell" || /(?:\.zsh|[\\/]\.zshrc|^\.zshrc)$/i.test(file)) {
    return shellReference(line,batch?"cmd":ps?"powershell":"posix");
  }
  if (profile) return;
  const name=file.split(/[\\/]/).at(-1)??"";
  if (/^(?:CMakeLists\.txt|.*\.cmake)$/i.test(name)) {
    const source=/^\s*(add_subdirectory|include|configure_file)\s*\(\s*(?:"([^"]*)|([^\s)"]*))$/i.exec(line);
    if (source) {
      const [,command,quoted,unquoted]=source;
      return {...ref(quoted??unquoted,"document",quoted!==undefined?'"':""),
        targetOS:"portable",directoriesOnly:command.toLowerCase()==="add_subdirectory"};
    }
  }
  if (/^go\.(?:mod|work)$/i.test(name)) {
    const p=/(?:=>\s*|^\s*(?:use\s+)?)(?:"([^"\r\n]*)|([^\s()]*))$/.exec(line);
    const prefix=p?.[1]??p?.[2];
    if (prefix && /^\.\.?\//.test(prefix))
      return {...ref(prefix,"document",p?.[1]!==undefined?'"':"",p?.[1]!==undefined),directoriesOnly:true,targetOS:"portable"};
  }
  if (/^pom\.xml$/i.test(name)) {
    const p=/<(?:relativePath|module)>\s*([^<>&]*)$/.exec(line);
    if (p) return {...ref(p[1],"document"),valueSyntax:"xml",targetOS:"portable"};
  }
  if (/\.(?:csproj|fsproj|vbproj)$/i.test(name)) {
    const p=/<(?:ProjectReference|Compile|Content|None|EmbeddedResource)\s[^<>]*?\bInclude\s*=\s*(?:"([^"&;%]*)|'([^'&;%]*))$/.exec(line);
    if (p) return {...ref(p[1]??p[2],"document",p[1]!==undefined?'"':"'",false,"native"),valueSyntax:"xml"};
  }
  const p=/(["'])([^"'<>]*)$/.exec(line);
  if (p && /^\.\.?[\\/]/.test(p[2])) {
    const before=line.slice(0,p.index);
    const literal=language==="xml" || language==="csharp" && before.endsWith("@") ||
      language==="python" && /\br$/i.test(before);
    const modulePath=["javascript","typescript","javascriptreact","typescriptreact"].includes(language) &&
      /(?:\bfrom\s*|^\s*import\s*|\b(?:require|import)\s*\(\s*)$/.test(before);
    const base=modulePath || ["xml","json"].includes(language)?"document":"workspace";
    return {...ref(p[2],base,p[1],!literal,language==="xml"?"native":"portable"),
      targetOS:modulePath?"portable":undefined,valueSyntax:language==="xml"?"xml":undefined};
  }
}
