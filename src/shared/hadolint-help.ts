import rules from "./hadolint-rules.json";
import type {Locale} from "./types";

function ruleUrl(code:string){
  return "https://github.com/hadolint/hadolint/wiki/"+code;
}
export const hadolintUrls=Object.keys(rules).map(ruleUrl);

export function hadolintHelp(code:unknown,locale:Locale){
  const key=String(code);
  if(!Object.hasOwn(rules,key))return;
  const [ru,en,adviceRu,adviceEn]=rules[key as keyof typeof rules];
  return {id:"hadolint/"+key,title:locale==="ru"?ru:en,explanation:locale==="ru"?adviceRu:adviceEn,
    action:"",documentation:ruleUrl(key),matched:true};
}
