import fs from "node:fs/promises";
import path from "node:path";
import type {elfLinkerRules} from "../shared/elf-linker-rules";
import type {Diagnostic} from "../shared/types";
import {nearName} from "./cmake-link-diagnostics";
import {within} from "./workspace";
import {splitCommandLine} from "./compilation";

type Code = keyof typeof elfLinkerRules;
const located: [RegExp, Code][] = [
  [/^unknown directive:/i,"elf-directive"], [/^unknown output format name:/i,"elf-format"],
  [/^cannot find linker script /i,"elf-include"], [/^invalid program header type:/i,"elf-phdr-type"],
  [/^unexpected header attribute:/i,"elf-phdr-attribute"], [/^program header '.+' is not listed in PHDRS/i,"elf-phdr-reference"],
  [/^invalid memory region attribute/i,"elf-memory-attribute"], [/^expected one of: ORIGIN,/i,"elf-memory-origin"],
  [/^expected one of: LENGTH,/i,"elf-memory-length"], [/^symbol not found:/i,"elf-symbol"],
  [/^undefined section /i,"elf-section-reference"], [/^(division|modulo) by zero\b/i,"elf-zero-divisor"],
  [/^malformed number:/i,"elf-number"], [/^unable to move location counter .* backward/i,"elf-backward"],
  [/^unknown language$/i,"elf-version-language"], [/^unknown section type /i,"elf-section-type"],
  [/^\S+ expected, but got /,"elf-token"], [/^section class '.+' already defined/,"elf-class-duplicate"],
  [/^unclosed comment in a linker script/i,"elf-comment"], [/^unclosed quote$/i,"elf-quote"],
  [/^at least one side of the expression must be absolute/i,"elf-absolute"], [/^alignment must be power of 2/i,"elf-alignment"],
  [/^section pattern is expected/i,"elf-pattern"], [/^unknown constant:/i,"elf-constant"], [/^unable to find /i,"elf-input"],
];
const general: [RegExp, Code][] = [
  [/^section type mismatch for /,"elf-section-type-mismatch"],
  [/^(?:memory region (?:'.+' (?:not declared|is not defined)|not defined:))/i,"elf-memory-reference"],
  [/^(?:region '.+' already defined|redefinition of memory region )/i,"elf-memory-duplicate"],
  [/^section '.+' will not fit in region '.+': overflowed by /,"elf-memory-overflow"],
  [/^section .+ virtual address range overlaps with /,"elf-vma-overlap"],
  [/^section .+ load address range overlaps with /,"elf-lma-overlap"],
  [/^version script assignment .+ to symbol .+ failed: symbol not defined/,"elf-version-export"],
  [/^cannot find entry symbol .+; not setting start address/,"elf-entry"],
  [/^undefined section class '/,"elf-class-reference"], [/^OVERWRITE_SECTIONS specifies duplicate /,"elf-overwrite"],
  [/^discarding \.shstrtab section is not allowed/,"elf-shstrtab"],
  [/^ignoring memory region assignment for non-allocatable section /,"elf-nonalloc"],
  [/^(?:<internal> )?cannot redefine linker defined symbol /,"elf-reserved"],
  [/^unable to insert .+ (?:after|before) /,"elf-insert"],
];
// A drive letter can contain a colon. LLD puts the source location before the message.
function location(body:string) { return /^(.+?):(\d+)(?::(\d+))?:\s+(.+)$/.exec(body); }
export function elfLinkerCode(body:string) {
  const hit = location(body), message = hit?.[4] ?? body;
  return (hit && located.find(([pattern])=>pattern.test(message))?.[1]) || general.find(([pattern])=>pattern.test(message))?.[1];
}
// Ninja prints the failing command immediately before its diagnostics. Only use
// a literal script from this invocation. A driver can also pass it via -Wl,.
export function invokedLinkerScript(lines:string[],index:number) {
  for (let i=index-1;i>=0 && i>=index-64;i--) {
    const line=lines[i].trim();
    if (!line || /^(?:>>>|(?:[\w.-]+):\s*(?:warning|error):)/.test(line)) continue;
    const argv=splitCommandLine(line.replace(/^\[\d+\/\d+\]\s*/,""));
    if (!/^(?:[\w.]+-)*(?:ld(?:\.lld|\.bfd|\.gold)?|clang(?:\+\+)?|gcc|g\+\+)(?:\.exe)?$/i.test(path.win32.basename(argv[0]??"")) ||
        argv.some(arg=>["&&","||",";","|"].includes(arg) || arg.startsWith("@"))) return;
    const args=argv.slice(1).flatMap(a=>a.startsWith("-Wl,")?a.slice(4).split(","):[a]), scripts:string[]=[];
    for (let j=0;j<args.length;j++) {
      const arg=args[j];
      const file = arg==="-T" || arg==="--script" ? args[++j] : /^--script=(.+)$/.exec(arg)?.[1] ?? /^-T(?!text|data|bss)(.+)$/.exec(arg)?.[1];
      if (file && !/^[-@$]/.test(file)) scripts.push(file);
    }
    return scripts.length===1 ? scripts[0] : undefined;
  }
}

const vocab:Partial<Record<Code,string[]>> = {
  "elf-directive":"ENTRY EXTERN GROUP INCLUDE INPUT MEMORY OUTPUT OUTPUT_ARCH OUTPUT_FORMAT PHDRS PROVIDE REGION_ALIAS SEARCH_DIR SECTIONS TARGET VERSION".split(" "),
  "elf-phdr-type":"PT_NULL PT_LOAD PT_DYNAMIC PT_INTERP PT_NOTE PT_SHLIB PT_PHDR PT_TLS PT_GNU_EH_FRAME PT_GNU_STACK PT_GNU_RELRO PT_GNU_PROPERTY".split(" "),
  "elf-phdr-attribute":["AT","FLAGS","FILEHDR","PHDRS"],
  "elf-memory-origin":["ORIGIN","org","o"], "elf-memory-length":["LENGTH","len","l"],
  "elf-constant":["MAXPAGESIZE","COMMONPAGESIZE"],
  "elf-section-type":"SHT_PROGBITS SHT_NOBITS SHT_NOTE SHT_INIT_ARRAY SHT_FINI_ARRAY SHT_PREINIT_ARRAY SHT_STRTAB".split(" "),
};
function edit(start:number,end:number,replacement:string,missing=false) {
  return {start,end,replacement,ru:(missing?"Вставить ":"Заменить на ")+replacement,en:(missing?"Insert ":"Replace with ")+replacement};
}
function scriptToken(code:Code, message:string, line:string) {
  if (code === "elf-memory-origin") return /:\s*([a-zA-Z_]\w*)\s*=/.exec(line)?.[1];
  if (code === "elf-memory-length") return /,\s*([a-zA-Z_]\w*)\s*=/.exec(line)?.[1];
  if (code === "elf-phdr-reference") return /^program header '([^']+)'/.exec(message)?.[1];
  if (code === "elf-memory-reference") return /^memory region (?:'([^']+)'|not defined: (\S+))/.exec(message)?.slice(1).find(Boolean);
  return /(?:^unknown section type |:\s+)([-.\w]+)$/.exec(message)?.[1];
}
function names(code:Code, lines:string[]) {
  if (code !== "elf-phdr-reference" && code !== "elf-memory-reference") return vocab[code];
  const section = code === "elf-phdr-reference" ? "PHDRS" : "MEMORY";
  const contents = lines.join("\n").replace(/\/\*[\s\S]*?\*\//g," ");
  const blocks = [...contents.matchAll(new RegExp("\\b"+section+"\\s*\\{([^{}]*)\\}","g"))];
  const declaration = section === "MEMORY" ? /^\s*([\w.]+)\s*(?:\([^)]*\))?\s*:\s*(?:ORIGIN|org|o)\s*=/gm : /(?:^|;)\s*([\w.]+)\s+(?:PT_\w+|0x[\da-fA-F]+|\d+)\b/g;
  return [...new Set(blocks.flatMap(block=>[...block[1].matchAll(declaration)].map(match=>match[1])))];
}
function tokenSite(line:string,token:string) {
  const hits = [...line.matchAll(/[\w.-]+/g)].filter(match=>match[0]===token);
  return hits.length===1 ? hits[0].index : undefined;
}
function impliedSite(code:Code,message:string,lines:string[]) {
  const region=/^memory region '([\w.-]+)' not declared$/.exec(message);
  const overflow=/^section '.+' will not fit in region '([\w.-]+)'/.exec(message);
  const entry=/^cannot find entry symbol ([\w.-]+);/.exec(message);
  const token=region?.[1]??overflow?.[1]??entry?.[1];
  if (!token) return;
  const clean=lines.join("\n").replace(/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*"|#[^\n]*/g,s=>s.replace(/[^\n]/g," "));
  const matches=clean.split("\n").flatMap((line,i)=>[...line.matchAll(/[\w.-]+/g)].flatMap(word=>{
    if (word[0]!==token) return [];
    const column=word.index;
    const before=line.slice(0,column),after=line.slice(column+token.length);
    if (code==="elf-memory-reference" && />\s*$/.test(before) ||
        code==="elf-memory-overflow" && /^\s*$/.test(before) && /^\s*(?:\([^)]*\))?\s*:\s*(?:ORIGIN|org|o)\s*=/.test(after) ||
        code==="elf-entry" && /\bENTRY\s*\(\s*$/.test(before) && /^\s*\)/.test(after)) return [{index:i,column}];
    return [];
  }));
  return matches.length===1 ? matches[0] : undefined;
}
async function readScript(root:string,cwd:string,name:string,started:number) {
  try {
    const file=await within(root,path.resolve(cwd,name));
    const stat=await fs.stat(file);
    if (!stat.isFile() || stat.size>2_000_000 || stat.mtimeMs>=started) return;
    const source=await fs.readFile(file,"utf8");
    if (source.includes("\0") || (await fs.stat(file)).mtimeMs!==stat.mtimeMs) return;
    return {file,stamp:stat.mtimeMs,lines:source.split(/\r?\n/)};
  } catch { /* Generated or external script. Keep the native diagnostic. */ }
}
export async function locateElfScriptIssues(issues:Diagnostic[],root:string,cwd:string,started:number) {
  const cache = new Map<string,ReturnType<typeof readScript>>();
  for (const issue of issues) {
    if (issue.source!=="Linker" || typeof issue.code!=="string" || !issue.code.startsWith("elf-")) continue;
    const body=issue.message.replace(/^.*?\b(?:error|warning):\s*/i,""), hit=location(body);
    const name=hit?.[1]??issue.linkerScriptInput;
    if (!name) continue;
    if (!cache.has(name)) cache.set(name,readScript(root,cwd,name,started));
    const script=await cache.get(name), code=issue.code as Code;
    if (!script) continue;
    const message=hit?.[4]??body, inferred=hit?undefined:impliedSite(code,message,script.lines);
    const index=hit?Number(hit[2])-1:inferred?.index;
    if (index===undefined || !Number.isSafeInteger(index) || index<0 || index>=script.lines.length) continue;
    const line=script.lines[index];
    if (issue.reportedSourceLine!==undefined && issue.reportedSourceLine!==line) continue;
    const token=scriptToken(code,message,line), at=token && tokenSite(line,token);
    Object.assign(issue,{path:script.file,line:index+1,column:typeof at==="number"?at+1:inferred?inferred.column+1:Number(hit?.[3])||issue.column,
      reportedSourceLine:line,buildSourceStamp:script.stamp});
    if (typeof at==="number" && token) {
      issue.endColumn=at+token.length+1;
      const choices=names(code,script.lines)?.filter(name=>name!==token && (name.toLowerCase()===token.toLowerCase() || nearName(token,name)));
      if (choices?.length===1) issue.linkerScriptEdit=edit(at,at+token.length,choices[0]);
    } else if (code==="elf-token" && message===") expected, but got ;") {
      const at=issue.column-1;
      if (line[at]===";" && /\b(?:FLAGS|AT)\(\s*(?:0x[\da-fA-F]+|\d+)\s*$/.test(line.slice(0,at)))
        issue.linkerScriptEdit=edit(at,at,")",true);
    }
  }
}
