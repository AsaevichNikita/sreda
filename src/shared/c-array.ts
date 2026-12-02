import samples from "./c-array-examples.json";
import { cDraft, flowIndex } from "./c-flow";
import type { HelpContext } from "./diagnostic-help";

interface Sample {
  ru: string; en: string; before: string; after: string;
  codes: { c?: string; cpp?: string }; cPage?: number; section?: string;
}
const entries = new Map<string, { id: string; sample: Sample; language: "c" | "cpp" }[]>();
export const arrayUrls = new Set<string>();
for (const [id, sample] of Object.entries<Sample>(samples)) {
  if (sample.cPage) arrayUrls.add(cDraft + sample.cPage);
  if (sample.section) arrayUrls.add("https://eel.is/c++draft/" + sample.section);
  for (const language of ["c", "cpp"] as const) {
    const code = sample.codes[language];
    if (!code) continue;
    const group = entries.get(code) ?? [];
    group.push({ id, sample, language });
    entries.set(code, group);
  }
}

type Context = HelpContext & { column?: number; range?: { start: { line: number; character: number } } };

function matches(id: string, code: string, ctx: Context) {
  const message = ctx.message;
  switch (id) {
    case "array-of-void": return /incomplete element type '(?:(?:const|volatile) )*void'/i.test(message);
    case "missing-inner-bound": return /incomplete element type '[^']*\[\]'/.test(message);
    case "return-array": return /cannot return array type/i.test(message);
    case "incomplete-sizeof": return /'sizeof' to an incomplete type '[^']*\[\]'/.test(message);
    case "initializer-overflow": return /excess elements in array initializer/i.test(message);
    case "bitfield-address": return /address of bit-field/i.test(message);
    case "bitfield-sizeof": return /'sizeof' to bit-field/.test(message);
    case "array-field-designator": return /type '[^']*\[[^\]]*\]'/.test(message);
    case "array-delete-stack": return /expression of type '[^']*\[\d+\]'/.test(message);
    case "float-array":
    case "incomplete-element": {
      if (code === "array_size_non_int") return true;
      if (code === "array_incomplete_or_sizeless_type") return /element type '(?:struct|union|class) /.test(message);
      if (!ctx.content) return false;
      const { masked, lineStarts } = flowIndex(ctx.content);
      const line = ctx.range?.start.line ?? ((ctx.line ?? 0) - 1);
      const col = ctx.range?.start.character ?? ((ctx.column ?? 0) - 1);
      if (lineStarts[line] === undefined || col < 0) return false;
      const at = lineStarts[line] + col;
      if (id === "incomplete-element") return /incomplete type/i.test(message) && /^\w+\s*\[/.test(masked.slice(at));
      return /from '(?:double|float|long double)' to '(?:__size_t|std::size_t|unsigned [^']+)'/.test(message) &&
        /\[\s*$/.test(masked.slice(0, at));
    }
    default: return true;
  }
}

export function arrayExample(ctx: Context, locale: "ru" | "en") {
  if (ctx.reference?.provider !== "clang") return;
  const code = ctx.reference.code, group = entries.get(code);
  if (!group) return;
  const cHeader = /\.h$/i.test(ctx.path ?? "");
  const preferC = ctx.path?.endsWith(".c") || (cHeader && !/\b(?:namespace|class|template)\b/.test(ctx.content ?? ""));
  const viable = group.filter(item => matches(item.id, code, ctx));
  const chosen = viable.find(item => item.language === (preferC ? "c" : "cpp")) ?? (cHeader ? viable[0] : undefined);
  if (!chosen) return;
  const { sample, language } = chosen;
  return { explanation: sample[locale], before: sample.before, after: sample.after,
    documentation: language === "c" ? cDraft + sample.cPage : "https://eel.is/c++draft/" + sample.section };
}
