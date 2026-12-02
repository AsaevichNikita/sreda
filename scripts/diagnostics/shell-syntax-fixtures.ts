import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execute } from "../../src/main/process";
import rules from "../../src/shared/shell-syntax-rules.json" with {type:"json"};
import catalog from "../../resources/diagnostics/shellcheck.json" with {type:"json"};

export const shellWikiVersion = catalog.version;
export const shellDigest = (s:string|Buffer) => createHash("sha256").update(s).digest("hex");
function snippet(page: string, heading: RegExp) {
  const match = heading.exec(page);
  if (!match) return;
  const section = page.slice(match.index+match[0].length).split(/^#{2,}\s+/m)[0];
  return /^\x60{3}(?:sh|bash|shell|ksh)?[ \t]*\r?\n([\s\S]*?)^\x60{3}/m.exec(section)?.[1]?.replaceAll("\r\n","\n");
}
export async function shellSyntaxCases() {
  const wiki = path.resolve(".sreda/diagnostic-sources/shellcheck-wiki");
  const files=Object.values(rules).flatMap(rule=>rule.codes.map(code=>code+".md"));
  if ((await execute("git",["diff","--quiet",shellWikiVersion,"--",...files],wiki)).code !== 0)
    throw new Error("ShellCheck examples differ from the pinned documentation");
  return Promise.all(Object.entries(rules).flatMap(([cause,rule])=>rule.codes.map(async code=>{
    const page = await fs.readFile(path.join(wiki,code+".md"),"utf8");
    const bad=snippet(page,/^#{2,}\s+Problematic code[^\n]*/im), good=snippet(page,/^#{2,}\s+Correct code[^\n]*/im);
    if (!bad || !good || bad === good) throw new Error("Missing pair for "+code);
    const prepare = (s:string) => s.startsWith("#!") || cause === "shebang-prefix" ? s : "#!/usr/bin/env bash\n"+s;
    return {cause,code,ru:rule.ru,en:rule.en,bad:prepare(bad),good:prepare(good),url:"https://www.shellcheck.net/wiki/"+code};
  })));
}
export async function recordShellSyntax(name:string, base:string, data:object) {
  const tracked = ["scripts/diagnostics/shell-syntax-fixtures.ts","scripts/diagnostics/check-shell-syntax.ts","tests/e2e/shell-syntax.spec.ts",
    "src/main/language.ts","src/main/language-spec.ts","src/shared/shell-syntax.ts","src/shared/shell-syntax-rules.json",
    "src/shared/diagnostic-help.ts","src/renderer/App.tsx","src/renderer/Editor.tsx","src/renderer/quick-fixes.ts"];
  const inputs=Object.fromEntries(await Promise.all(tracked.map(async file=>[file,shellDigest(await fs.readFile(file))])));
  const temporary=path.join(base,name+".json"), folder=path.resolve(".sreda/diagnostic-audit");
  await fs.mkdir(folder,{recursive:true});
  await fs.writeFile(temporary,JSON.stringify({...data,wiki:shellWikiVersion,inputs},null,2)+"\n");
  await fs.rename(temporary,path.join(folder,name+".json"));
}
