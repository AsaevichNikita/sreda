type Token = {
  kind: "name" | "string" | "newline" | "symbol";
  text: string;
  start: number;
  end: number;
};
export interface AlloyBody {
  attributes: Map<string, {name: Token; assignment: Token}>;
  blocks: AlloyBlock[];
}
export interface AlloyBlock extends AlloyBody {
  name: Token;
  start: number;
  end: number;
  closed: boolean;
}

const identifier = /[\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*/uy;
const pairs: Record<string, string> = {"{":"}", "[":"]", "(":")"};
const closers = new Set(Object.values(pairs));

function tokenize(source: string) {
  const tokens: Token[] = [];
  let offset = 0;
  while (offset < source.length) {
    const start = offset;
    const char = source[offset++];
    if (char === "\n") tokens.push({kind:"newline", text:char, start, end:offset});
    else if (/\s/u.test(char)) continue;
    else if (source.startsWith("//", start)) {
      offset = source.indexOf("\n", offset);
      if (offset < 0) offset = source.length;
    } else if (source.startsWith("/*", start)) {
      const end = source.indexOf("*/", offset+1);
      if (end < 0) break;
      const newline = source.indexOf("\n", offset);
      if (newline >= 0 && newline < end)
        tokens.push({kind:"newline", text:"\n", start:newline, end:newline+1});
      offset = end+2;
    } else if (char === '"' || char === "`") {
      while (offset < source.length) {
        const next = source[offset++];
        if (next === char) break;
        if (char === '"' && next === "\\") offset = Math.min(source.length, offset+1);
        if (char === '"' && next === "\n") { offset--; break; }
      }
      tokens.push({kind:"string", text:source.slice(start, offset), start, end:offset});
    } else {
      identifier.lastIndex = start;
      const name = identifier.exec(source)?.[0];
      if (name) offset = start + name.length;
      tokens.push({kind:name ? "name" : "symbol", text:name ?? char, start, end:offset});
    }
  }
  return tokens;
}

export function alloyBody(source: string) {
  const tokens = tokenize(source);
  let next = 0;
  function expression() {
    const stack: string[] = [];
    while (next < tokens.length) {
      const token = tokens[next], text = token.text;
      if (!stack.length && (token.kind === "newline" || text === "}")) break;
      if (token.kind === "symbol" && Object.hasOwn(pairs, text)) {
        if (stack.length >= 100) return;
        stack.push(pairs[text]);
      } else if (token.kind === "symbol" && closers.has(text) && stack.at(-1) === text) {
        stack.pop();
      }
      next++;
    }
  }
  function body(depth: number): AlloyBody {
    const data: AlloyBody = {attributes:new Map(), blocks:[]};
    while (next < tokens.length) {
      const token = tokens[next];
      if (token.text === "}" && depth) break;
      next++;
      if (token.kind !== "name") continue;
      const label = tokens[next]?.kind === "string";
      const delimiter = tokens[next + Number(label)];
      if (delimiter?.text === "{" && delimiter.kind === "symbol" && depth < 60) {
        next += 1 + Number(label);
        const child = body(depth+1);
        const end = tokens[next];
        const closed = end?.text === "}";
        if (closed) next++;
        data.blocks.push({...child, name:token, start:token.start, end:closed ? end.end : source.length, closed});
      } else if (!label && (delimiter?.text === "=" || delimiter?.text === ":") && delimiter.kind === "symbol") {
        data.attributes.set(token.text, {name:token, assignment:delimiter});
        next++;
        // The top-level statement owns the whole expression, including object keys and function arguments.
        expression();
      } else {
        expression();
      }
    }
    return data;
  }
  return body(0);
}
