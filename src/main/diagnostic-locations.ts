import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DiagnosticLocation } from "../shared/types";

interface RelatedInformation {
  message?:string;
  location?:{uri?:string;range?:{start?:{line?:number;character?:number}}};
}

export function diagnosticLocations(root:string, information?:RelatedInformation[]) {
  if (!Array.isArray(information)) return;
  const locations = new Map<string,DiagnosticLocation>();
  for (const item of information) {
    const start = item?.location?.range?.start, uri = item?.location?.uri;
    const row = start?.line, character = start?.character;
    if (typeof item?.message !== "string" || !item.message || typeof uri !== "string" ||
        !uri.startsWith("file:") || typeof row !== "number" || typeof character !== "number" ||
        !Number.isSafeInteger(row) || !Number.isSafeInteger(character) || row < 0 || character < 0) continue;
    let file:string;
    try { file = fileURLToPath(uri); } catch { continue; }
    const relative = path.relative(root,file);
    if (!relative || relative === ".." || relative.startsWith(".."+path.sep) || path.isAbsolute(relative)) continue;
    const line = row+1, column = character+1;
    locations.set(JSON.stringify([file,line,column,item.message]),{
      path:file,relativePath:relative.split(path.sep).join("/"),line,column,message:item.message,
    });
  }
  if (locations.size) return [...locations.values()];
}
