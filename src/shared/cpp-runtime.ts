import examples from "./cpp-runtime-examples.json";
import type {Diagnostic} from "./types";

const byId = new Map(examples.map(example=>[example.id,example]));
const rules = examples.map(example=>({example,description:example.detail && new RegExp(example.detail,"i")}));
const draft = "https://eel.is/c++draft/";
export const cppRuntimeUrls = new Set(examples.map(example=>draft+example.section));

// The runtime prints the exception to stderr on termination. The numeric exit code alone is shared
// by unrelated faults, and a caught exception may have been logged earlier in a successful run.
export function cppRuntimeDiagnostic(stderr:string,code:number|null,signal:string|null):Diagnostic|undefined {
  if (code===0 || (code===null && signal!=="SIGABRT")) return;
  const lines=stderr.trimEnd().split(/\r?\n/), last=lines.at(-1) ?? "";
  const libcxx=/^libc\+\+abi(?:\.dylib)?: terminating (?:due to|with) uncaught exception of type (std::[\w:]+):\s*(.*)$/.exec(last);
  const gnu=/^terminate called after throwing an instance of '(std::[\w:]+)'$/.exec(lines.at(-2) ?? "");
  const name=libcxx?.[1] ?? gnu?.[1];
  const what=libcxx?.[2] ?? (gnu && /^\s*what\(\):\s*(.*)$/.exec(last)?.[1]);
  if (!name || typeof what!=="string") return;
  const type=name.replace(/^std::(?:__\d+::)?/,"").replace(/^__bad_variant_access_with_msg$/,"bad_variant_access");
  const row=rules.find(({example,description})=>example.type===type && (!description || description.test(what)));
  if (!row) return;
  return {source:"C++ runtime",code:row.example.id,severity:"error",path:"",line:1,column:1,
    message:libcxx ? last : lines.slice(-2).join("\n")};
}
export function cppRuntimeExample(code:unknown,locale:"ru"|"en") {
  const rule=typeof code==="string" && byId.get(code);
  if (rule) return {explanation:rule[locale],before:rule.before,after:rule.after,documentation:draft+rule.section};
}
export function cppRuntimeHelp(code:unknown,locale:"ru"|"en") {
  const rule=typeof code==="string" && byId.get(code);
  if (rule) return {id:"cpp-runtime/"+rule.id,title:"std::"+rule.type,explanation:rule[locale],action:"",
    documentation:draft+rule.section,matched:true};
}
