import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ClangIssue } from "./cpp-class-fix";
import { discoverSources } from "./source-project";

const headerExtension = /\.(?:h|hh|hpp|hxx|h\+\+|inc|inl|ipp|tpp)$/i;

function nearbyName(a: string, b: string) {
  if (a === b) return true;
  if (a.length > b.length) return nearbyName(b,a);
  if (a.length < 3 || b.length-a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i+1);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

export async function projectHeaderFixes(root: string, uri: string, text: string, issues: ClangIssue[]) {
  const missing = issues.filter(d=>d.source === "clang" && d.code === "pp_file_not_found");
  if (!missing.length) return [];
  const file = fileURLToPath(uri), dir = path.dirname(file), lines = text.split(/\r?\n/);
  let headers: string[] | undefined;
  const actions = [];
  for (const issue of missing) {
    const line = issue.range.start.line, source = lines[line];
    if (!source || /\\\s*$/.test(lines[line-1] ?? "")) continue;
    const literal = /^(\s*#\s*include\s*")([^"\r\n]+)"/.exec(source);
    if (!literal || !headerExtension.test(literal[2]) || path.win32.isAbsolute(literal[2]) ||
        path.posix.isAbsolute(literal[2]) || issue.message !== "'"+literal[2]+"' file not found") continue;
    const requested = literal[2].replaceAll("\\","/");
    const name = path.posix.basename(requested), wantedDirectory = path.resolve(dir,path.posix.dirname(requested));
    headers ??= (await discoverSources(root,headerExtension)).filter(h=>h !== file && !/["\r\n]/.test(path.relative(root,h)));
    const exact = headers.filter(h=>path.basename(h) === name);
    const candidates = exact.length ? exact : headers.filter(h=>{
      const ext = path.extname(h);
      return path.relative(wantedDirectory,path.dirname(h)) === "" && ext.toLowerCase() === path.extname(name).toLowerCase() &&
        nearbyName(path.basename(h,ext).toLowerCase(),path.basename(name,path.extname(name)).toLowerCase());
    });
    const from = literal[1].length, to = from + literal[2].length;
    for (const candidate of candidates) {
      const replacement = path.relative(dir,candidate).split(path.sep).join("/");
      if (replacement === requested) continue;
      const range = {start:{line,character:from},end:{line,character:to}};
      const title = "Include "+replacement;
      actions.push({title,sredaTitle:{en:title,ru:"Подключить "+replacement},kind:"quickfix",
        isPreferred:candidates.length === 1,sredaPreview:source.slice(0,from)+replacement+source.slice(to),
        edit:{changes:{[uri]:[{range,newText:replacement}]}}});
    }
  }
  return actions;
}
