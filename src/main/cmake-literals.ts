interface Token { value: string; offset: number; listRelative?: string; expression?:string }
export interface CMakeCall {
  command: Token;
  args: Token[];
  topLevel: boolean;
}

// Read complete invocations and preserve offsets. Quoted expressions, bracket arguments
// and escaped values are opaque. They never supply a candidate for a literal edit.
export function cmakeCalls(text: string): CMakeCall[] {
  const result: CMakeCall[] = [];
  const lex = /\s+|#?\[(=*)\[|#[^\r\n]*|"(?:\\[\s\S]|[^"\\])*"|[()]|(?:\\[\s\S]|[^\s()#"\\])+/gy;
  let open = 0, scope = 0, index = 0;
  let pending: Token | undefined, call: CMakeCall | undefined;
  while (index < text.length) {
    lex.lastIndex = index;
    const match = lex.exec(text);
    if (!match) return result;
    const raw = match[0], offset = index;
    index = lex.lastIndex;
    if (match[1] !== undefined) {
      const close = "]" + match[1] + "]";
      const end = text.indexOf(close, index);
      if (end < 0) break;
      index = end + close.length;
      if (raw[0] !== "#" && call) call.args.push({value:"", offset});
    } else if (raw[0] === "#" || /^\s/.test(raw)) continue;
    else if (raw === "(") {
      if (!open && pending) {
        call = { command: pending, args: [], topLevel: scope === 0 };
        pending = undefined;
      } else if (call) call.args.push({ value:"", offset });
      open++;
    } else if (raw === ")") {
      if (!open) break;
      if (--open || !call) continue;
      result.push(call);
      const name = call.command.value;
      if (name === "return" && !scope) break;
      if (/^(?:function|macro|if|foreach|while|block)$/.test(name)) scope++;
      else if (/^end(?:function|macro|if|foreach|while|block)$/.test(name)) scope = Math.max(0, scope - 1);
      call = undefined;
    } else if (!open) {
      if (!/^[a-z_]\w*$/i.test(raw) || pending) break;
      pending = { value:raw.toLowerCase(), offset };
    } else if (call && open === 1) {
      const quoted = raw[0] === '"', bare = quoted ? raw.slice(1,-1) : raw;
      const listRelative = /^\$\{CMAKE_CURRENT_LIST_DIR\}\/([\p{L}\p{N} ._/-]+)$/u.exec(bare)?.[1];
      call.args.push({ value:/^[\w.:/+@-]+$/.test(bare) ? bare : "", offset:offset + Number(quoted),
        ...(bare.includes("$<") && !bare.includes("\\") && {expression:bare}),
        ...(listRelative && {listRelative}) });
    }
  }
  return result;
}
