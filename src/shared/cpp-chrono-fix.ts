import {chronoSample} from "./cpp-chrono";
import type {Diagnostic} from "./types";

const durationType = /\b(std::chrono::(?:nanoseconds|microseconds|milliseconds|seconds|minutes|hours|days|weeks))\s*$/;
const literalUnits:Record<string,string> = {ns:"nanoseconds",us:"microseconds",ms:"milliseconds",s:"seconds",min:"minutes",h:"hours"};
type Issue = {source?:string;code?:string;message:string;range:{start:{line:number;character:number}};relatedInformation?:{message:string}[]};

export function savedChronoFixes(uri:string,lines:string[],issue:Diagnostic,stamp?:number) {
  if (issue.source !== "C/C++" || issue.reference?.provider !== "clang" || issue.buildSourceStamp === undefined ||
      stamp !== issue.buildSourceStamp || lines[issue.line-1] !== issue.reportedSourceLine) return [];
  return chronoFixes(uri,lines,{source:"clang",code:issue.reference.code,message:issue.message,
    range:{start:{line:issue.line-1,character:issue.column-1}},relatedInformation:issue.relatedNotes?.map(message=>({message}))});
}

export function chronoFixes(uri:string, lines:string[], issue:Issue) {
  const {line,character} = issue.range.start, row = lines[line];
  if (issue.source !== "clang" || !row || /^\s*#/.test(row) || /\\\s*$/.test(lines[line-1] ?? "")) return [];
  const match = chronoSample(issue.code,issue.message,issue.relatedInformation?.map(n=>n.message),()=>row,character);
  if (!match?.action || !match.actionRu) return [];
  const sample = match, left = row.slice(0,character), tail = row.slice(character);
  function edit(start:number,end:number,newText:string,en=sample.action!,ru=sample.actionRu!,preferred=true) {
    const range = {start:{line,character:start},end:{line,character:end}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:preferred,
      sredaPreview:row.slice(0,start)+newText+row.slice(end),edit:{changes:{[uri]:[{range,newText}]}}};
  }
  // The variable being initialized is Clang's diagnostic location. Only edit
  // a simple complete operand: never detach a member, truncate a call or expand a macro.
  const init = /^(\w+)(\s*=\s*)([A-Za-z_]\w*|\d+)(?=\s*;)/.exec(tail);
  if (init) {
    const rhs = init[3], start = character+init[1].length+init[2].length, end = start+rhs.length;
    switch (sample.id) {
      case "ticks-from-duration": return [edit(end,end,".count()")];
      case "time-point-initializer":
      case "duration-from-ticks": return [edit(character+init[1].length,end,"{"+rhs+"}")];
      case "duration-float-to-integer":
      case "duration-coarsening": {
        const type = durationType.exec(left)?.[1];
        if (type) return [edit(start,end,"std::chrono::duration_cast<"+type+">("+rhs+")")];
        break;
      }
      case "point-coarsening":
        if (/\bstd::chrono::sys_seconds\s+$/.test(left))
          return [edit(start,end,"std::chrono::time_point_cast<std::chrono::seconds>("+rhs+")")];
        break;
      case "calendar-day-number":
      case "calendar-month-number":
      case "calendar-year-number": return [edit(start,end,"static_cast<"+(sample.id==="calendar-year-number"?"int":"unsigned")+">("+rhs+")")];
      case "weekday-number": return [edit(end,end,".iso_encoding()"),
        edit(end,end,".c_encoding()","Read the C weekday number (Sunday = 0)","Получить номер дня по C (воскресенье = 0)",false)];
      case "calendar-invalid-bool": return [edit(end,end,".ok()")];
    }
  }
  if (sample.id === "add-duration-number" || sample.id === "compare-zero") {
    const type = /binary expression \('(std::chrono::(?:nanoseconds|microseconds|milliseconds|seconds|minutes|hours|days|weeks))'/.exec(issue.message)?.[1];
    const rhs = /^(?:\+|==)\s*(\d+)\b(?=\s*[;),])/.exec(tail);
    if (type && rhs) {
      const start = character+rhs[0].length-rhs[1].length;
      return [edit(start,start+rhs[1].length,type+(sample.id==="compare-zero"?"::zero()":"{"+rhs[1]+"}"))];
    }
  }
  if (sample.id === "two-time-points") {
    const types = /binary expression \('([^']+)'(?: \(aka '[^']+'\))? and '([^']+)'/.exec(issue.message);
    if (types && types[1]===types[2] && tail.startsWith("+")) return [edit(character,character+1,"-")];
  }
  if (sample.id === "point-number" && /\bstd::chrono::sys_seconds\s+$/.test(left)) {
    const value = /^\w+\s*\{\s*([A-Za-z_]\w*|\d+)\s*\}(?=\s*;)/.exec(tail);
    if (value) {
      const start = character+value[0].lastIndexOf(value[1]);
      return [edit(start,start+value[1].length,"std::chrono::seconds{"+value[1]+"}")];
    }
  }
  if ((sample.id==="point-ticks" || sample.id==="hhmmss-duration") && /^count\s*\(\s*\)/.test(tail))
    return [edit(character,character,sample.id==="point-ticks"?"time_since_epoch().":"to_duration().")];
  if (sample.id === "duration-epoch") {
    const redundant = /^time_since_epoch\s*\(\s*\)\s*\.\s*(?=count\s*\(\s*\))/.exec(tail);
    if (redundant) return [edit(character,character+redundant[0].length,"")];
  }
  if (sample.id === "duration-cast-point" || sample.id === "point-cast-duration") {
    const call = /^(?:std::chrono::)?(duration_cast|time_point_cast)(?=\s*<)/.exec(tail);
    if (call) return [edit(character+call[0].length-call[1].length,character+call[0].length,
      sample.id==="duration-cast-point"?"time_point_cast":"duration_cast")];
  }
  if (sample.id === "abs-unsigned") {
    const call = /^std::chrono::abs\s*\(\s*([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (call) return [edit(character,character+call[0].length,call[1])];
  }
  if (sample.id === "point-to-time-t") {
    const instance = /(?:^|[=(,;]|\breturn)\s*([A-Za-z_]\w*)\s*\.\s*$/.exec(left);
    const call = /^to_time_t\s*\(\s*\)/.exec(tail);
    if (instance && call) return [edit(left.lastIndexOf(instance[1]),character+call[0].length,
      "std::chrono::system_clock::to_time_t("+instance[1]+")")];
  }
  if (sample.id === "duration-literal" && lines.some(l=>/^\s*#\s*include\s*<chrono>/.test(l))) {
    const digits = /(?:^|[^.\w'])(\d+)$/.exec(left), suffix = /^(ns|us|ms|min|s|h)\b/.exec(tail);
    if (digits && suffix && !/^0\d/.test(digits[1])) return [edit(character-digits[1].length,character+suffix[1].length,
      "std::chrono::"+literalUnits[suffix[1]]+"{"+digits[1]+"}")];
  }
  if (sample.id === "clock-zero" && /\b(?:sys_seconds|sys_days)::$/.test(left)) {
    const call = /^zero\s*\(\s*\)/.exec(tail);
    if (call) return [edit(character-2,character+call[0].length,"{}")];
  }
  if (sample.id === "duration-now") {
    const call = /^std::chrono::(?:nanoseconds|microseconds|milliseconds|seconds|minutes|hours)::now\s*\(\s*\)/.exec(tail);
    if (call) return [edit(character,character+call[0].length,"std::chrono::steady_clock::now()"),
      edit(character,character+call[0].length,"std::chrono::system_clock::now()","Read the system clock for a timestamp","Прочитать системные часы для календарной метки",false)];
  }
  return [];
}
