import fs from "node:fs";
import path from "node:path";
import type { LinkerCode } from "../shared/linker-diagnostics";
import { msvcLinkerRules } from "../shared/msvc-linker-rules";
import { diagnosticHint } from "../shared/diagnostic-hints";
import { elfLinkerCode, invokedLinkerScript } from "./elf-linker-diagnostics";
import type { Diagnostic, DiagnosticLocation } from "../shared/types";

const driver = /^(?:(?:[A-Za-z]:[\\/]|\/|\.\.?[\\/]).*[\\/])?(?:(?:[\w.]+-)+)?(?:ld(?:\.lld|\.gold|\.bfd|64\.lld)?|lld(?:-link)?|mold)(?:\.exe)?:\s*(?:(fatal error|error|warning):\s*)?(.*)$/i;
const entryName = /^[_']*(?:main|wmain|winmain|wwinmain)(?:@\d+)?['`]?$/i;
const patterns: [RegExp, LinkerCode][] = [
  [/^(?:unable to find library\s+-l|(?:cannot find|library not found for)\s+-l)/i, "missing-library"],
  [/^(?:cannot open output file|could not write output file|cannot write output file)\b/i, "output-unavailable"],
  [/^(?:could not open|cannot open|cannot find)\b.*(?:No such file|file not found|cannot find the file)/i, "missing-input"],
  [/(?:machine type .+ conflicts with|file is incompatible with|is incompatible with .+ output)\b/i, "incompatible-architecture"],
  [/(?:unknown file type|file format not recognized|not a valid .+ object file)\b/i, "invalid-input-format"],
  [/^(?:unknown argument|unrecognized (?:command.line )?option|unknown option)\b/i, "unknown-option"],
  [/^unknown subsystem:/i, "unknown-subsystem"],
  [/^\/(?:filealign|align): not a power of two:/i, "alignment"],
  [/^invalid number:/i, "invalid-number"],
];

function classify(message: string): LinkerCode | undefined {
  const missing = /(?:^|:\s*)(?:undefined symbol:\s*|undefined reference to\s+)(.+)$/i.exec(message);
  if (missing) {
    const symbol = missing[1].trim().replace(/^[`'"]|['"]$/g, "");
    if (/^vtable for\s+/.test(symbol)) return "missing-vtable";
    return entryName.test(symbol) ? "missing-entry" : "missing-definition";
  }
  const duplicate = /(?:^|:\s*)(?:duplicate symbol:\s*|multiple definition of\s+)(.+)/i.exec(message);
  if (duplicate) {
    const symbol = duplicate[1].split(";")[0].trim().replace(/^[`'"]|['"]$/g,"");
    return entryName.test(symbol) ? "duplicate-entry" : "duplicate-definition";
  }
  return patterns.find(([pattern]) => pattern.test(message))?.[1];
}

const sourcePosition = /^(.+\.(?:c|cc|cpp|cxx|c\+\+|h|hpp|hxx|hh|ipp|tpp|inl|ixx|cppm|s|asm)):(\d+)(?::(\d+))?$/i;

function projectRelative(base: string, file: string) {
  const relative = path.relative(base, file);
  if (relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)) return relative;
}

function sourceLocations(notes: string[], root: string): DiagnosticLocation[] {
  const locations: DiagnosticLocation[] = [];
  let realRoot: string | undefined;
  for (const message of new Set(notes)) {
    const note = /^(?:referenced by|defined at)\s+(.+)$/i.exec(message);
    if (!note) continue;
    // ELF can print "name.cpp:12 (/build/src/name.cpp:12)". The basename
    // alone can identify an unrelated file in the root of an imported project.
    const expanded = /^.+:\d+(?::\d+)? \((.+)\)$/.exec(note[1]);
    const hit = sourcePosition.exec(expanded?.[1] ?? note[1]);
    if (!hit) continue;
    const line = Number(hit[2]), column = Number(hit[3] ?? 1);
    if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 1) continue;
    try {
      realRoot ??= fs.realpathSync(root);
      const reported = path.resolve(root, hit[1]);
      if (!projectRelative(root, reported) && !projectRelative(realRoot, reported)) continue;
      const file = fs.realpathSync(reported);
      const relative = projectRelative(realRoot, file);
      if (!relative || !fs.statSync(file).isFile()) continue;
      locations.push({path: path.resolve(root, relative), relativePath: relative.split(path.sep).join("/"), line, column, message});
    } catch { /* Linkers may report paths from an external build machine. */ }
  }
  return locations;
}

export function linkerDiagnostic(lines: string[], index: number, root: string) {
  const line = lines[index].trim();
  const numbered = /^(?:\d+>)?(LINK|.+?\.(?:obj|lib(?:\([^)]*\))?|exe|dll|exp|res|pdb|def(?:\(\d+\))?))\s*:\s*(?:fatal\s+)?(error|warning|ошибка|предупреждение)\s+(LNK\d{4})\s*:\s*(.+)$/i.exec(line);
  if (numbered && Object.hasOwn(msvcLinkerRules,numbered[3].toUpperCase())) {
    const location = /^(.+\.def)\((\d+)\)$/i.exec(numbered[1]);
    const diagnostic: Diagnostic = {path:"",line:1,column:1,message:line,source:"Linker",code:numbered[3].toUpperCase(),
      severity:/^(?:warning|предупреждение)$/i.test(numbered[2]) ? "warning" : "error"};
    if (location) {
      const file = path.resolve(root,location[1]), relative = path.relative(root,file);
      if (relative && !relative.startsWith(".."+path.sep) && !path.isAbsolute(relative) && fs.existsSync(file))
        Object.assign(diagnostic,{path:file,line:Number(location[2])});
    }
    return {diagnostic,end:index};
  }
  const header = driver.exec(line);
  if (!header) return;
  const code = elfLinkerCode(header[2]) ?? classify(header[2]);
  if (!code) return;
  const notes: string[] = [];
  let end = index;
  while (end + 1 < lines.length && /^\s*>>>/.test(lines[end + 1])) {
    const note = lines[++end].replace(/^\s*>>>\s*/, "").trim();
    if (notes.length < 48 && note) notes.push(note);
  }
  const locations = sourceLocations(notes, root);
  const primary = locations[0];
  const diagnostic: Diagnostic = {
    path: primary?.path ?? "", line: primary?.line ?? 1, column: primary?.column ?? 1,
    ...(primary && {relatedLocations: locations}),
    severity: header[1]?.toLowerCase() === "warning" ? "warning" : "error",
    source: "Linker", code, message: line, relatedNotes: notes,
    hint: code === "duplicate-entry" ? "duplicateMain" :
      ["missing-definition", "missing-vtable", "missing-entry"].includes(code) ? diagnosticHint(line) : undefined,
  };
  if (code==="elf-memory-reference" || code==="elf-memory-overflow" || code==="elf-entry")
    diagnostic.linkerScriptInput=invokedLinkerScript(lines,index);
  if (code.startsWith("elf-") && /^\s*>>> /.test(lines[index+1] ?? "")) {
    const caret = /^\s*>>> (\s*)\^\s*$/.exec(lines[index+2] ?? "");
    if (caret) {
      const source = lines[index+1].replace(/^\s*>>> /,"").replace(/\r+$/,"");
      diagnostic.reportedSourceLine = source;
      diagnostic.column = Buffer.from(source,"utf8").subarray(0,caret[1].length).toString("utf8").length+1;
    }
  }
  return { diagnostic, end };
}

// LINK follows a detailed message with a fatal summary. Keep the original
// summary alongside the preceding matching cause within this invocation.
export function isLinkSummary(primary:Diagnostic | undefined, summary:Diagnostic) {
  return primary?.source === "Linker" && (
    summary.code === "LNK1120" && (primary.code === "LNK2001" || primary.code === "LNK2019") ||
    summary.code === "LNK1169" && primary.code === "LNK2005" ||
    summary.code === "LNK1319" && primary.code === "LNK2038");
}
