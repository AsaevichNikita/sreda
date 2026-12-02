import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import path from "node:path";
import type { Readable } from "node:stream";

let legacyDecoder: TextDecoder | null | undefined;
function oemDecoder() {
  if (legacyDecoder !== undefined) return legacyDecoder;
  try {
    const reg = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
    const result = execFileSync(reg, ["query", "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage", "/v", "OEMCP"],
      { encoding: "ascii", windowsHide: true, timeout: 1000 });
    const page = /OEMCP\s+REG_SZ\s+(\d+)/i.exec(result)?.[1] ?? "";
    const names: Record<string,string> = {"866":"ibm866","874":"windows-874","932":"shift_jis","936":"gbk","949":"euc-kr","950":"big5"};
    legacyDecoder = new TextDecoder(names[page] || "windows-"+page);
  } catch { legacyDecoder = null; }
  return legacyDecoder;
}

// A single Ninja stream can mix UTF-8 commands and OEM-encoded MSVC records.
// Keep incomplete lines until the next chunk so a split UTF-8 character stays intact.
export function readWindowsBuildOutput(stream: Readable, emit: (text:string)=>void) {
  let pending = Buffer.alloc(0);
  function decode(line: Buffer) {
    if (!isUtf8(line) && /\b(?:LNK|[CD])\d{4}\s*:/.test(line.toString("latin1"))) {
      const decoder = oemDecoder();
      if (decoder) return decoder.decode(line);
    }
    return line.toString("utf8");
  }
  stream.on("data", (chunk:Buffer) => {
    const data = pending.length ? Buffer.concat([pending,chunk]) : chunk;
    let text = "";
    let start = 0;
    for (let i=0; i<data.length; i++) {
      if (data[i] !== 10 && data[i] !== 13) continue;
      text += decode(data.subarray(start,i+1));
      start = i+1;
    }
    pending = Buffer.from(data.subarray(start));
    if (pending.length > 256 * 1024) { text += decode(pending); pending = Buffer.alloc(0); }
    if (text) emit(text);
  });
  stream.on("end",()=>{ if (pending.length) emit(decode(pending)); });
}
