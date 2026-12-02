import rules from "./shell-portability-rules.json";
import type {Locale} from "./types";
import {manifestFix} from "./manifest-edit";

export function shellPortabilityHelp(code:unknown,locale:Locale){
  const key=String(code);
  if(!Object.hasOwn(rules,key))return;
  const rule=rules[key as keyof typeof rules];
  return {id:"shell/"+rule.cause,title:key,explanation:rule[locale],action:"",
    documentation:"https://www.shellcheck.net/wiki/"+key,matched:true};
}

// Match only at ShellCheck's reported start in the current document version.
// Restrict structural rewrites to complete, single-line forms with literal delimiters.
function portableEdit(code:string,tail:string){
  const change=(pattern:RegExp,rewrite:(...args:string[])=>string)=>{
    const match=pattern.exec(tail);
    if(match)return {length:match[0].length,replacement:rewrite(...match)};
  };
  switch(code){
    case "SC3007": return change(/^\$\[([a-zA-Z0-9_ +*/%()-]+)\]/,(_,expr)=>"$(("+expr+"))");
    case "SC3010": return change(/^\[\[([ \t]+!?[ \t]*-[defrswx][ \t]+"\$(?:[a-zA-Z_]\w*|[1-9])"[ \t]+)\]\]/,(_,expr)=>"["+expr+"]");
    case "SC3014": return change(/^==(?=[ \t])/,()=>"=");
    case "SC3016": return change(/^-v[ \t]+([a-zA-Z_]\w*)(?=[ \t]+\])/,(_,name)=>'-n "${'+name+'+x}"');
    case "SC3017": return change(/^-a(?=[ \t])/,()=>"-e");
    case "SC3020":
    case "SC3021": return change(/^(?:&>|>&)([ \t]*)([a-zA-Z_./][a-zA-Z0-9_./#-]*)(?=[ \t]*(?:;|$)|[ \t]+#)/,(_,gap,file)=>">"+gap+file+" 2>&1");
    case "SC3024": return change(/^([a-zA-Z_]\w*)\+="([a-zA-Z0-9_./ -]*)"(?=[ \t]*(?:#|;|$))/,(_,name,suffix)=>name+'="${'+name+"}"+suffix+'"');
    case "SC3026": return change(/^\[\^(?=[a-zA-Z0-9_-]+\])/,()=>"[!");
    case "SC3029": return change(/^\|&/,()=>"2>&1 |");
    case "SC3034": return change(/^\$\(<(?=[ \t]*(?:[a-zA-Z0-9._/-]+|"[^"\\$`\n]+")\))/,()=>"$(cat <");
    case "SC3046": return change(/^source(?=[ \t]+(?:\.\.?\/|\/)[a-zA-Z0-9_./-]+[ \t]*(?:#|;|$))/,()=>".");
    case "SC3048":
    case "SC3049": return change(/^(?:SIG)?(HUP|INT|QUIT|TERM|USR1|USR2|PIPE|ALRM|CHLD|CONT|TSTP|TTIN|TTOU)(?=[ \t;]|$)/i,(_,signal)=>signal.toUpperCase());
    case "SC3061": return change(/^read(?:[ \t]+-r)?(?=[ \t]*(?:#|;|$))/,token=>"IFS= "+token+" REPLY");
  }
}

export function shellPortabilityActions(uri:string,text:string,issues:{source?:string;code?:unknown;range:{start:{line:number;character:number}}}[]){
  const lines=text.split(/\r?\n/);
  return issues.flatMap(issue=>{
    if(issue.source?.toLowerCase()!=="shellcheck")return [];
    const {line,character}=issue.range.start,row=lines[line];
    if(row===undefined || character<0 || character>=row.length)return [];
    const code=String(issue.code),prefix=row.slice(0,character);
    if(code==="SC3061" && !/^\s*(?:while\s+)?$/.test(prefix))return [];
    const edit=portableEdit(code,row.slice(character));
    if(!edit)return [];
    if(["SC3020","SC3021","SC3029"].includes(code) && prefix && !/\s$/.test(prefix))edit.replacement=" "+edit.replacement;
    const action=manifestFix({start:character,end:character+edit.length,replacement:edit.replacement,
      ru:"Использовать переносимую запись sh",en:"Use portable sh syntax"},row,line+1,uri);
    return action?[action]:[];
  });
}
