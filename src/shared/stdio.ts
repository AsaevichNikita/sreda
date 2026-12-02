import examples from "./stdio-examples.json";
import type { HelpContext } from "./diagnostic-help";

const rules = new Map(Object.entries(examples).map(([code,samples])=>[code,samples.map(sample=>({
  ...sample, message: new RegExp(sample.pattern,"i"),
  line: "linePattern" in sample && sample.linePattern ? new RegExp(sample.linePattern) : undefined,
}))]));
export const stdioDocumentation = new Set(Object.values(examples).flat().flatMap(sample=>
  [sample.documentation,...("discussion" in sample && sample.discussion ? [sample.discussion] : [])]));

export function stdioExample(context: HelpContext, locale: "ru"|"en") {
  const entries = rules.get(String(context.code ?? context.reference?.code));
  if (!entries) return;
  const line = context.reportedSourceLine ?? context.content?.split(/\r?\n/)[(context.line ?? 0)-1];
  const sample = entries.find(s=>s.message.test(context.message) && (!s.line || (line && s.line.test(line))));
  if (sample) return {explanation:sample[locale],before:sample.before,after:sample.after,
    documentation:sample.documentation,discussion:"discussion" in sample ? sample.discussion : undefined};
}
