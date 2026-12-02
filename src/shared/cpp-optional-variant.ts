import examples from "./cpp-optional-variant-examples.json";
import {cppLibraryRules} from "./cpp-library-rules";
import {cppIncludeAction} from "./cpp-include-edit";
import type {Diagnostic} from "./types";

export const optionalVariant = cppLibraryRules(examples);
type Issue = {source?:string;code?:string;message:string;range:{start:{line:number;character:number}};
  relatedInformation?:{message:string;location?:{uri?:string}}[]};

// A diagnostic may be shared by user methods or by the implementation of tuple and variant.
export function clangCandidateNote(info:{message?:string;location?:{uri?:string}}) {
  const header=/\/include\/c(?:\+\+|%2b%2b)\/(?:v1|[\d.]+)\/(optional|variant)$/i.exec(info.location?.uri ?? "");
  if (header && info.message) return "<"+header[1]+"> — "+info.message;
  return info.message;
}

export function savedOptionalVariantFixes(uri:string,lines:string[],issue:Diagnostic,stamp?:number) {
  if (issue.source!=="C/C++" || issue.reference?.provider!=="clang" || issue.buildSourceStamp===undefined ||
      stamp!==issue.buildSourceStamp || lines[issue.line-1]!==issue.reportedSourceLine) return [];
  return optionalVariantFixes(uri,lines,{source:"clang",code:issue.reference.code,message:issue.message,
    range:{start:{line:issue.line-1,character:issue.column-1}},relatedInformation:issue.relatedNotes?.map(message=>({message}))});
}

export function optionalVariantFixes(uri:string,lines:string[],issue:Issue) {
  const {line,character}=issue.range.start, row=lines[line];
  if (issue.source!=="clang" || !row || /^\s*#/.test(row) || /\\\s*$/.test(lines[line-1] ?? "")) return [];
  const notes=issue.relatedInformation?.map(clangCandidateNote).filter((n):n is string=>!!n);
  const sample=optionalVariant.sampleAt(issue.code,issue.message,notes,()=>row,character);
  if (!sample?.action || !sample.actionRu) return [];
  const left=row.slice(0,character), tail=row.slice(character), title=sample.action, ru=sample.actionRu;
  const edit=(start:number,end:number,newText:string,header?:string,enTitle=title,ruTitle=ru,preferred=true)=>{
    const range={start:{line,character:start},end:{line,character:end}};
    const edits=[{range,newText}];
    let include="";
    if (header) {
      const add=cppIncludeAction(uri,lines,line,header,false);
      if (add) { edits.push(...add.edit.changes[uri]); include=add.sredaPreview+"\n"; }
      else if (!lines.slice(0,line).some(l=>new RegExp("^\\s*#\\s*include\\s*<"+header+">").test(l))) return [];
    }
    return [{title:enTitle,sredaTitle:{en:enTitle,ru:ruTitle},isPreferred:preferred,kind:"quickfix",
      sredaPreview:include+row.slice(0,start)+newText+row.slice(end),edit:{changes:{[uri]:edits}}}];
  };
  const init=/^(\w+\s*=\s*)([A-Za-z_]\w*)(?=\s*;)/.exec(tail);
  if (init) {
    const start=character+init[1].length,end=start+init[2].length;
    if (sample.id==="optional-presence") return edit(end,end,".has_value()");
    if (sample.id==="optional-extract") return edit(end,end,".value_or(0)");
    if (sample.id==="variant-bool") return edit(start,end,"!"+init[2]+".valueless_by_exception()");
  }
  // Match a complete local receiver. Rewriting the suffix of a.b.size() would change the wrong object.
  const receiver=/(?:^|[=(,;{]|\breturn)\s*([A-Za-z_]\w*)\s*\.\s*$/.exec(left);
  if (receiver) {
    const start=left.lastIndexOf(receiver[1],left.lastIndexOf(".")-1);
    const call=/^(\w+)\s*\(\s*\)/.exec(tail);
    if (call && sample.id==="optional-empty-method" && call[1]==="empty") return edit(start,character+call[0].length,"!"+receiver[1]+".has_value()");
    if (call && sample.id==="variant-has-value" && call[1]==="has_value") return edit(start,character+call[0].length,"!"+receiver[1]+".valueless_by_exception()");
    if (call && sample.id==="optional-clear" && call[1]==="clear") return edit(character,character+5,"reset");
    if (call && sample.id==="variant-reset" && call[1]==="reset") {
      const types=/variant<([\w:, ]+)>/.exec(issue.message)?.[1].split(",").map(t=>t.trim());
      if (types?.filter(t=>t==="std::monostate").length===1) return edit(character,character+5,"emplace<std::monostate>");
    }
    if (sample.id==="optional-copy-fallback" && /^value_or\s*\(/.test(tail) &&
        new RegExp("^\\s*std::optional\\s*<.+>\\s+"+receiver[1]+"\\s*[;{=(]").test(lines[line-1] ?? ""))
      return edit(start,start+receiver[1].length,"std::move("+receiver[1]+")","utility");
    if (sample.id==="variant-member-get") {
      const get=/^get\s*(<\s*[\w:]+\s*>)\s*\(\s*\)/.exec(tail);
      if (get) return edit(start,character+get[0].length,"std::get"+get[1]+"("+receiver[1]+")");
    }
  }
  if (sample.id==="optional-set" || sample.id==="optional-value-default") {
    const reset=sample.id==="optional-set";
    const onMember=!reset && /^value\s*\(/.test(tail);
    const call=reset ? /\b(\w+)\.\s*(reset)\s*\(\s*$/.exec(left) :
      /^(\w+)\.\s*(value)\s*\(\s*\d+\s*\)/.exec(onMember && receiver ? row.slice(left.lastIndexOf(receiver[1])) : tail);
    if (call && (sample.id!=="optional-set" || /^\d+\s*\)/.test(tail)) &&
        new RegExp("^\\s*std::optional<int>\\s+"+call[1]+"\\s*(?:\\{[^{};]*\\})?\\s*;\\s*$").test(lines[line-1] ?? "")) {
      const at=onMember ? character : (reset ? call.index : character)+call[0].indexOf(call[2],call[1].length);
      return edit(at,at+call[2].length,sample.id==="optional-set"?"emplace":"value_or");
    }
  }
  if (sample.id==="optional-member" && /^\.size\s*\(\s*\)\s*;/.test(tail)) {
    const decl=/^\s*auto\s+\w+\s*=\s*([A-Za-z_]\w*)$/.exec(left);
    if (decl) return edit(character-decl[1].length,character+tail.indexOf(")")+1,decl[1]+" ? "+decl[1]+"->size() : 0");
  }
  if (sample.id==="optional-pointer" && /^=\s*nullptr\b/.test(tail)) {
    const at=character+tail.indexOf("nullptr");
    return edit(at,at+7,"std::nullopt");
  }
  if (sample.id==="optional-nullopt-construct") {
    const tag=/^std::nullopt_t\s*\{\s*\}/.exec(tail);
    if (tag) return edit(character,character+tag[0].length,"std::nullopt");
  }
  if (["variant-get-address","variant-get-pointer","variant-holds-pointer"].includes(sample.id)) {
    const call=/^std::(get_if|get|holds_alternative)\s*<[^<>;()]+>\s*\(\s*(&?)([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (call) {
      const at=character+call[0].indexOf("(",call[0].indexOf(">"))+1;
      const start=at+(row.slice(at).match(/^\s*/)?.[0].length ?? 0);
      if (call[1]==="get_if" && !call[2]) return edit(start,start,"&");
      if (call[1]!=="get_if" && call[2]) return edit(start,start+1,"");
    }
  }
  if (["variant-missing-type","variant-double-type","variant-index-range"].includes(sample.id)) {
    // Limit automatic choices to flat, fully named alternatives. Commas in nested template arguments
    // must never be mistaken for a different variant index.
    const signatures=notes ?? [];
    const choices=sample.id==="variant-index-range" ?
      signatures.map(n=>/variant_alternative<\d+, std::(?:__\w+::)?variant<([\w:, ]+)>>/.exec(n)?.[1]).find(Boolean) :
      signatures.map(n=>/__find_exactly_one_checked<[^,<>]+, ([\w:, ]+)>/.exec(n)?.[1]).find(Boolean);
    const call=/^(?:std::)?get\s*<\s*([\w: ]+?)\s*>\s*\(\s*([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (!choices || !call || !tail.startsWith("std::") && !/\bstd::$/.test(left)) return [];
    const types=choices.split(",").map(t=>t.trim());
    const at=character+call[0].indexOf(call[1],call[0].indexOf("<")+1);
    const previous=lines[line-1] ?? "";
    const explicit=new RegExp("^\\s*(?:const\\s+)?std::variant<[^<>;]+>\\s+"+call[2]+"\\s*[(\\{]\\s*std::in_place_index\\s*<\\s*(\\d+)\\s*>").exec(previous);
    const known=explicit ? Number(explicit[1]) : undefined;
    const options=types.map((type,index)=>({type,index})).filter(x=>sample.id!=="variant-double-type" || x.type===call[1].trim());
    if (known!==undefined) options.sort((a,b)=>Number(b.index===known)-Number(a.index===known));
    return options.flatMap(({type,index})=>edit(at,at+call[1].length,String(index),undefined,
      "Read alternative "+index+" ("+type+")", "Прочитать альтернативу "+index+" ("+type+")",index===known || options.length===1));
  }
  if (sample.id==="variant-narrow") {
    const literal=/^\w+\s*\{\s*(\d+\.\d+)\s*\}/.exec(tail);
    if (literal) { const end=character+literal[0].indexOf(literal[1])+literal[1].length; return edit(end,end,"f"); }
  }
  const declaration=/\bstd::(optional|variant)\s*<([^<>]*)>\s*$/.exec(left);
  if (declaration) {
    const args=declaration[2], from=declaration.index+declaration[0].indexOf("<")+1;
    if (sample.id==="variant-none" && !args.trim()) return edit(from,from+args.length,"std::monostate");
    const isOptional=declaration[1]==="optional";
    const placeholder=isOptional && ["optional-void","optional-tag","optional-inplace-tag"].includes(sample.id) || sample.id==="variant-void";
    const first=placeholder ? /^(\s*)(void|std::nullopt_t|std::in_place_t)\s*(?=,|$)/.exec(args) : null;
    if (first) return edit(from+first[1].length,from+first[1].length+first[2].length,"std::monostate",isOptional?"variant":undefined);
    if (sample.id==="optional-array" || sample.id==="variant-array") {
      const array=/^(\s*)([A-Za-z_]\w*)\s*\[\s*(\d+)\s*\](?=\s*(?:,|$))/.exec(args);
      if (array) return edit(from+array[1].length,from+array[0].length,"std::array<"+array[2]+","+array[3]+">","array");
    }
  }
  return [];
}
