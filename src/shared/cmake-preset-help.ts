import rules from "./cmake-preset-rules.json";
export type PresetCode=keyof typeof rules;
const manual="https://cmake.org/cmake/help/latest/manual/cmake-presets.7.html";
const discussion="https://stackoverflow.com/questions/76262275/problem-of-visibility-with-cmake-presets-inheritance";
export const presetUrls=[...Object.values(rules).map(r=>manual+"#"+r.chapter),discussion];
export function presetHelp(code:unknown,locale:"ru"|"en") {
  if (typeof code!=="string" || !Object.hasOwn(rules,code)) return;
  const rule=rules[code as PresetCode], [title,explanation]=rule[locale];
  return {id:"cmake-preset/"+code,title,explanation,action:"",matched:true,documentation:manual+"#"+rule.chapter,
    discussion:code==="inherit-missing"||code==="configure-ref"?discussion:undefined};
}
