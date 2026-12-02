import rawExamples from "./c-flow-examples.json";
import type { HelpContext } from "./diagnostic-help";

interface FlowExample {
  id: string; ru: string; en: string; before: string; after: string; section: string;
  cPage?: number; cBefore?: string; cAfter?: string; message?: string; note?: string; context?: string; discussion?: string;
}
interface EnumDecl {
  name: string; scoped: boolean; conditional: boolean; definition: boolean; start: number; end: number;
  nameOffset: number; members: {name: string; offset: number}[];
}

export const cDraft = "https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=";
const cppDraft = "https://eel.is/c++draft/";
const entries = new Map(Object.entries<FlowExample[]>(rawExamples));
export const flowUrls = new Set([...entries.values()].flatMap(group => group.flatMap(s =>
  [cppDraft + s.section, ...(s.cPage ? [cDraft + s.cPage] : []), ...(s.discussion ? [s.discussion] : [])])));

// Only simple, visibly declared enums supply additional evidence for otherwise generic clang messages.
function scan(source: string) {
  const blank = (match: string) => match.replace(/[^\r\n]/g," ");
  const clean = source.replace(/(?:u8|[uUL])?R"([^\s()\\"]{0,16})\([\s\S]*?\)\1"|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/g,blank);
  const guards: {at:number; depth:number}[] = [];
  let depth = 0;
  const masked = clean.replace(/^[ \t]*#[ \t]*([A-Za-z_]\w*)(?:[^\r\n]*\\\r?\n)*[^\r\n]*/gm,
    (match,directive,at) => {
      if (/^(?:if|ifdef|ifndef)$/.test(directive)) guards.push({at,depth:++depth});
      if (directive === "endif") { depth=Math.max(0,depth-1); guards.push({at,depth}); }
      return blank(match);
    });
  const lineStarts = [0];
  for (const match of masked.matchAll(/\n/g)) lineStarts.push(match.index + 1);
  const enums: EnumDecl[] = [];
  let guard = -1;
  for (const m of masked.matchAll(/\benum\s+(?:(class|struct)\s+)?([A-Za-z_]\w*)\s*(?::\s*[\w: \t]+)?\s*(?:\{([^{}]*)\}|;)/g)) {
    // A using-enum declaration introduces names, not a new enumeration.
    if (/\busing\s+$/.test(masked.slice(Math.max(0,m.index-20),m.index))) continue;
    const bodyStart = m.index + m[0].indexOf("{") + 1;
    const members = Array.from((m[3] ?? "").matchAll(/(?:^|,)\s*([A-Za-z_]\w*)\s*(?==|,|$)/g),
      n => ({ name:n[1], offset:bodyStart + n.index + n[0].indexOf(n[1]) }));
    const prefixLength = /^enum\s+(?:(?:class|struct)\s+)?/.exec(m[0])![0].length;
    while (guard+1 < guards.length && guards[guard+1].at <= m.index) guard++;
    enums.push({ name:m[2], scoped:!!m[1], conditional:(guards[guard]?.depth ?? 0)>0, definition:m[3] !== undefined,
      start:m.index, end:m.index+m[0].length, nameOffset:m.index+prefixLength, members });
  }
  return {masked,lineStarts,enums};
}
let last: { source: string; index: ReturnType<typeof scan> } | undefined;
export function flowIndex(source: string) {
  if (last?.source !== source) last = { source, index:scan(source) };
  return last.index;
}

type Location = HelpContext & { column?: number; range?: { start: {character: number; line: number} } };
function matchesContext(kind: string, ctx: Location) {
  if (!ctx.content) return false;
  const {lineStarts,masked,enums} = flowIndex(ctx.content);
  const line = (ctx.line ?? ((ctx.range?.start.line ?? -1)+1))-1;
  const start = lineStarts[line];
  if (start === undefined) return false;
  const row = masked.slice(start,lineStarts[line+1]);
  if (kind === "using-enum") return /\busing\s+enum\b/.test(row);
  if (kind === "switch") return /\bswitch\s*\(/.test(row);
  const column = ctx.range?.start.character ?? (ctx.column === undefined ? -1 : ctx.column-1);
  if (column < 0) return false;
  const at = start+column;
  const decl = enums.find(e => at >= e.start && at < e.end);
  const quoted = /'([^']+)'/.exec(ctx.message)?.[1];
  switch (kind) {
    case "enum-name": return decl?.definition && decl.nameOffset === at && decl.name === quoted;
    case "enum-body": return decl?.definition && at > decl.nameOffset + decl.name.length;
    case "duplicate-member": return decl?.members.some(m => m.name === quoted && m.offset < at);
    case "other-member": return decl?.members.some(m => m.name === quoted && m.offset === at) &&
      enums.some(e => !e.scoped && e.end < decl.start && e.members.some(m => m.name === quoted));
    case "later-member": return decl?.members.some(m => m.name === quoted && m.offset > at);
    case "scoped-member": return !decl && enums.some(e => !e.conditional && e.scoped && e.end < at && e.members.some(m => m.name === quoted));
    case "opaque-enum": return enums.some(e => !e.definition && e.name === quoted && e.end <= at);
    case "from-enum":
    case "to-enum": {
      const types = /variable of type '([^']+)' with an? (?:rvalue|lvalue) of type '([^']+)'/.exec(ctx.message);
      return !!types && enums.some(e => e.scoped && e.name === types[kind === "to-enum" ? 1 : 2]);
    }
    case "enum-case": {
      const target = /convertible to '([^']+)'/.exec(ctx.message)?.[1];
      return /\bcase\s/.test(row) && enums.some(e => e.scoped && e.name === target);
    }
  }
  return false;
}

export function flowExample(ctx: Location, locale: "ru" | "en") {
  if (ctx.reference?.provider !== "clang") return;
  const group = entries.get(ctx.reference.code);
  if (!group) return;
  const isC = !!ctx.path && (ctx.path.endsWith(".c") || (/\.h$/i.test(ctx.path) &&
    !/\b(?:namespace|class|template)\b/.test(flowIndex(ctx.content ?? "").masked)));
  const sample = group.find(s => (!isC || s.cPage) && (!s.message || ctx.message.includes(s.message)) &&
    (!s.note || ctx.relatedNotes?.some(n => n.includes(s.note!))) && (!s.context || matchesContext(s.context,ctx)));
  if (!sample) return;
  return { explanation:sample[locale], before:isC ? sample.cBefore ?? sample.before : sample.before,
    after:isC ? sample.cAfter ?? sample.after : sample.after,
    documentation:isC ? cDraft + sample.cPage : cppDraft + sample.section, discussion:sample.discussion };
}
