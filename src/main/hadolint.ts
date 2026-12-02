import fs from "node:fs/promises";
import {execute,killTree} from "./process";
import {readText} from "./workspace";
import {infrastructureProfile} from "../shared/infrastructure";
import type {Diagnostic} from "../shared/types";
import type {ManifestEdit} from "../shared/manifest-edit";

interface Finding {code:string;message:string;level:string;line:number;column:number}

function dockerfileEdit(code:string,line:string):ManifestEdit|undefined{
  const replacement=(match:RegExpExecArray,replacement:string,ru:string,en:string,start=match.index):ManifestEdit=>
    ({start,end:start+match[0].length,replacement,ru,en});
  if(line.trimEnd().endsWith("\\") || line.trimEnd().endsWith("`"))return;
  if(code==="DL3021"){
    const copy=/^\s*COPY\s+(?:[\w./-]+[ \t]+){2,}([\w./-]+)[ \t]*$/i.exec(line);
    if(copy && !copy[1].endsWith("/")){
      const end=line.trimEnd().length;
      return {start:end,end,replacement:"/",ru:"Обозначить назначение как каталог",en:"Mark the destination as a directory"};
    }
  }
  if(code==="DL3025"){
    const command=/^([ \t]*(?:CMD|ENTRYPOINT)\s+)([a-zA-Z0-9_./-]+(?:[ \t]+[-a-zA-Z0-9_./:=]+)*)[ \t]*$/i.exec(line);
    if(command){
      const text=JSON.stringify(command[2].split(/[ \t]+/)).replaceAll('","','", "');
      return {start:command[1].length,end:command[1].length+command[2].length,replacement:text,
        ru:"Запустить команду напрямую через JSON",en:"Run the command directly in JSON form"};
    }
  }
  if(code==="DL3043"){
    const nested=/^([ \t]*ONBUILD[ \t]+)(ONBUILD[ \t]+)(?=[a-z])/i.exec(line);
    if(nested)return {start:nested[1].length,end:nested[0].length,replacement:"",
      ru:"Удалить внутренний ONBUILD",en:"Remove the inner ONBUILD"};
  }
  const packages:Record<string,[RegExp,string,string,string]> = {
    DL3014:[/\bapt-get install\b/,"-y","Подтверждать установку apt-get","Confirm apt-get installation"],
    DL3015:[/\bapt-get install\b/,"--no-install-recommends","Установить только обязательные зависимости apt","Install only required apt dependencies"],
    DL3019:[/\bapk add\b/,"--no-cache","Отключить кэш apk","Disable the apk cache"],
    DL3030:[/\byum install\b/,"-y","Подтверждать установку yum","Confirm yum installation"],
    DL3042:[/\bpip3? install\b/,"--no-cache-dir","Отключить кэш pip","Disable the pip cache"],
  };
  // Only simple RUN commands separated with && are eligible. A quoted script,
  // variable, heredoc or mount flag needs shell-aware editing.
  const run=/^[ \t]*RUN[ \t]+([a-zA-Z0-9_.=:/\/*+@ -]+(?:&&[a-zA-Z0-9_.=:/\/*+@ -]+)*)$/i.exec(line);
  if(!run)return;
  const commands=run[1].split("&&");
  let offset=run[0].length-run[1].length;
  const found:ManifestEdit[]=[];
  for(const command of commands){
    const start=offset+command.length-command.trimStart().length;
    const trimmed=command.trim();
    if(code==="DL3027"){
      const apt=/^apt(?=\s+install\s)/.exec(trimmed);
      if(apt)found.push(replacement(apt,"apt-get","Использовать apt-get","Use apt-get",start));
    }else if(Object.hasOwn(packages,code)){
      const [pattern,flag,ru,en]=packages[code];
      const match=pattern.exec(trimmed);
      if(match?.index===0 && !trimmed.split(/\s+/).includes(flag)){
        const end=start+match[0].length;
        found.push({start:end,end,replacement:" "+flag,ru,en});
      }
    }
    offset+=command.length+2;
  }
  if(found.length===1)return found[0];
}

export async function inspectDockerfile(root:string,input:string,tool:string,signal:AbortSignal){
  const file=await readText(root,input);
  if(infrastructureProfile(file.path,file.content)!=="dockerfile")throw new Error("Select a Dockerfile or Containerfile");
  signal.throwIfAborted();
  let stop:(()=>void)|undefined;
  const result=await execute(tool,["--no-fail","--format","json","-"],root,{
    input:file.content,spawned:child=>{
      stop=()=>{void killTree(child).catch(()=>{});};
      signal.addEventListener("abort",stop,{once:true});
      if(signal.aborted)stop();
    }
  }).finally(()=>{if(stop)signal.removeEventListener("abort",stop);});
  if(signal.aborted || (await fs.stat(file.path)).mtimeMs!==file.stamp)return null;
  if(result.code!==0)throw new Error(result.stderr.trim() || "Hadolint exited with code "+result.code);
  const findings=JSON.parse(result.stdout) as Finding[];
  const lines=file.content.split(/\r?\n/);
  const items:Diagnostic[]=findings.filter(f=>Number.isInteger(f.line)&&f.line>=1&&f.line<=lines.length)
    .map(({code,line,column,message,level})=>{
      const text=lines[line-1],dockerEdit=dockerfileEdit(code,text);
      const start=dockerEdit?.start??Array.from(text).slice(0,Math.max(0,column-1)).join("").length;
      return {source:"Hadolint",code,path:file.path,line,column:start+1,
        endColumn:Math.max(start+2,(dockerEdit?.end??text.length)+1),message,
        severity:level==="error"?"error":level==="warning"?"warning":"info",
        dockerEdit,reportedSourceLine:text,buildSourceStamp:file.stamp};
    });
  return {path:file.path,stamp:file.stamp,items};
}
