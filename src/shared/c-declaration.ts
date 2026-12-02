import examples from "./c-declaration-examples.json";
import type { HelpContext } from "./diagnostic-help";

interface Example {
  id:string; ru:string; en:string; before:string; after:string; documentation:string;
  linePattern?:string; messagePattern?:string;
}
const rules = new Map(Object.entries<Example[]>(examples).map(([code,items])=>[code,items.map(item=>({
  ...item, lineMatch:item.linePattern ? new RegExp(item.linePattern) : undefined,
  messageMatch:item.messagePattern ? new RegExp(item.messagePattern,"i") : undefined,
}))]));
export const cDeclarationUrls = new Set(Object.values(examples).flat().map(item=>item.documentation));
export function cDeclarationExample(context:HelpContext,locale:"ru"|"en") {
  const code=context.reference?.code;
  if (!code || context.reference?.provider!=="clang" || !rules.has(code) || context.documentLanguage==="cpp") return;
  const row=context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0)-1] ?? "";
  const c = context.documentLanguage==="c" || context.path?.endsWith(".c") ||
    context.path?.endsWith(".h") && (code === "-Watomic-access" || /\b(?:_Alignas|_Atomic|_Generic)\b/.test(row+" "+context.message));
  if (!c) return;
  const item=rules.get(code)!.find(sample=>(!sample.lineMatch || sample.lineMatch.test(row)) &&
    (!sample.messageMatch || sample.messageMatch.test(context.message)));
  if (item) return {explanation:item[locale],before:item.before,after:item.after,documentation:item.documentation};
}
