import path from "node:path";
import {exists,fileTree,within} from "./workspace";
import type {PathReference} from "../shared/path-reference";

export function windowsPaths(root:string, platform:string) {
  return platform==="win32" && !/^[/\\]{2}(?:\?[/\\]UNC[/\\])?wsl(?:\$|\.localhost)[/\\]/i.test(root);
}

function contains(root:string, file:string) {
  const relative=path.relative(root,file);
  return relative!==".." && !relative.startsWith(".."+path.sep) && !path.isAbsolute(relative);
}

function representable(name:string, ref:PathReference, atStart:boolean, directory:boolean) {
  if (/[\\\x00-\x1f]/.test(name) || ref.quote && name.includes(ref.quote)) return false;
  if (ref.targetOS==="windows" && /[<>:"|?*]/.test(name)) return false;
  if (ref.base==="workflow" && /[:#]/.test(name)) return false;
  if (ref.valueSyntax==="xml" && /[<&;%]/.test(name)) return false;
  if (ref.valueSyntax==="yaml") {
    if (name.includes("$")) return false;
    if (!ref.quote && (/[\[\]{},:#]/.test(name) || name!==name.trim() ||
        atStart && (/^[*&!>|%@'"\x60?]/.test(name) ||
          !directory && /^(?:~|null|true|false|[-+]?(?:\d[\d.e+-]*|\.(?:inf|nan)))$/i.test(name)))) return false;
  }
  if (ref.valueSyntax) return true;
  if (ref.syntax!=="portable") return /^[\p{L}\p{N}._-]+$/u.test(name) ||
    !!ref.quote && !/[$!&'"\x60%]/.test(name);
  if (ref.targetOS) return (ref.quote?/^[\p{L}\p{N}._ -]+$/u:/^[\p{L}\p{N}._-]+$/u).test(name);
  return true;
}

export async function completePath(root:string,file:string,ref:PathReference,platform:string=process.platform) {
  if (ref.scope) return [];
  const localWindows=windowsPaths(root,platform);
  const nativeWindows=ref.targetOS ? ref.targetOS==="windows" : localWindows;
  if (typeof ref.prefix!=="string" || ref.prefix.length>2048) return [];
  const raw=ref.rootSlash && ref.prefix.startsWith("/")?ref.prefix.slice(1):ref.prefix;
  if (/^[~/\\]|^[a-z]:/i.test(raw) || /[\x00-\x1f:*?{}$]/.test(raw)) return [];
  const back=raw.lastIndexOf("\\"), forward=raw.lastIndexOf("/");
  if (back>=0 && (!nativeWindows || ref.syntax==="shell")) return [];
  if (ref.escaped && Array.from(raw.matchAll(/\\+/g)).some(([run])=>run.length%2!==0)) return [];
  const useBackslash=back>forward || back===-1 && forward===-1 && ref.syntax==="native" && nativeWindows;
  const separator=useBackslash?(ref.escaped?"\\\\":"\\"):"/";
  const split=Math.max(back,forward)+1, leaf=raw.slice(split);
  const localFile = await within(root,file).catch(()=>undefined);
  if (!localFile) return [];
  root = await within(root,".");
  let base=path.dirname(localFile);
  if (ref.base==="workspace" || ref.base==="workflow") base=root;
  if (ref.base==="chart") {
    while (!await exists(path.join(base,"Chart.yaml"))) {
      if (base===root || base===path.dirname(base)) return [];
      base=path.dirname(base);
    }
  }
  const directory=path.resolve(base,ref.directory??".",raw.slice(0,split).replaceAll("\\","/") || ".");
  if (!contains(root,directory)) return [];
  if (ref.base==="chart" && !await within(base,directory).catch(()=>false)) return [];
  const entries=await fileTree(root,directory).catch(()=>[]);
  const prefix=nativeWindows?leaf.toLowerCase():leaf;
  return entries.filter(e=>!ref.directoriesOnly || e.directory)
    .filter(e=>(nativeWindows?e.name.toLowerCase():e.name).startsWith(prefix))
    .filter(e=>representable(e.name,ref,split===0,e.directory))
    .slice(0,150).map(e=>({name:e.name,directory:e.directory,replace:leaf.length,
      insert:e.name+(e.directory?separator:"")}));
}
