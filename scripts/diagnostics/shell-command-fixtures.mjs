import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import rules from "../../src/shared/shell-command-rules.json" with {type:"json"};
import catalog from "../../resources/diagnostics/shellcheck.json" with {type:"json"};

// Several wiki entries refer to the other end of the same control-flow edge.
// Keep a separate diagnosed location for each code.
const examples = {
  SC2173: ["trap 'echo stopping' KILL","trap 'echo stopping' TERM"],
  SC2119: ["deploy() { printf '%s\\n' \"$1\"; }\ndeploy","deploy() { printf '%s\\n' \"$1\"; }\ndeploy \"$@\""],
  SC2167: ["for i in a b; do\n  for i in x y; do echo \"$i\"; done\n  echo \"$i\"\ndone",
    "for i in a b; do\n  for j in x y; do echo \"$j\"; done\n  echo \"$i\"\ndone"],
  SC2222: ["case \"$1\" in\n  -?) echo usage;;\n  -n) echo dry-run;;\nesac",
    "case \"$1\" in\n  -n) echo dry-run;;\n  -?) echo usage;;\nesac"],
  SC2327: ["value=$(tr -d ':' < input.txt > output.txt)\nprintf '%s\\n' \"$value\"",
    "value=$(tr -d ':' < input.txt)\nprintf '%s\\n' \"$value\" > output.txt"],
  SC2104: ["collect() {\n  if [ -z \"$1\" ]; then\n    break\n  fi\n  echo \"$1\"\n}\ncollect \"$@\"",
    "collect() {\n  if [ -z \"$1\" ]; then\n    return\n  fi\n  echo \"$1\"\n}\ncollect \"$@\""],
  SC2162: ["read log_path\nprintf '%s\\n' \"$log_path\"","read -r log_path\nprintf '%s\\n' \"$log_path\""],
  SC2184: ["items=(one two)\nunset items[0]\nprintf '%s\\n' \"${items[@]}\"","items=(one two)\nunset 'items[0]'\nprintf '%s\\n' \"${items[@]}\""],
  SC2316: ["deploy() {\n  local readonly port=8080\n  echo \"$port\"\n}\ndeploy",
    "deploy() {\n  local -r port=8080\n  echo \"$port\"\n}\ndeploy"],
};
export const keyboard = {
  SC2104:["Выйти из функции через return","Leave the function with return"],
  SC2162:["Сохранить обратные косые черты при чтении","Preserve backslashes while reading"],
  SC2184:["Заключить имя элемента в кавычки","Quote the array element name"],
  SC2316:["Объявить локальную переменную только для чтения","Declare a read-only local variable"],
};
export const proofFiles=["src/shared/shell-command-rules.json","src/shared/shell-syntax.ts",
  "scripts/diagnostics/shell-command-fixtures.mjs","tests/e2e/shell-commands.spec.ts"];
export const wikiVersion=catalog.version;
export const codes=Object.values(rules).flatMap(rule=>rule.codes);
function snippet(page,heading) {
  const section=page.split(/^#{2,6} +/m).find(part=>part.toLowerCase().startsWith(heading));
  return /^\x60{3}(?:sh|bash|shell|ksh)?[ \t]*\n([\s\S]*?)^\x60{3}/m.exec(section??"")?.[1];
}
export async function shellCommandCases() {
  const wiki=path.resolve(".sreda/diagnostic-sources/shellcheck-wiki");
  const pinned=spawnSync("git",["diff","--quiet",wikiVersion,"--",...codes.map(code=>code+".md")],{cwd:wiki,encoding:"utf8"});
  if(pinned.status!==0)throw new Error("ShellCheck documentation differs from the pinned revision. "+pinned.stderr);
  return Promise.all(Object.values(rules).flatMap(rule=>rule.codes.map(async code=>{
    const page=(await fs.readFile(path.join(wiki,code+".md"),"utf8")).replaceAll("\r\n","\n");
    const pair=examples[code]??[snippet(page,"problematic code"),snippet(page,"correct code")];
    if(!pair[0]||!pair[1]||pair[0]===pair[1])throw new Error("Missing example for "+code);
    const [before,after]=pair.map(script=>(script.startsWith("#!")?"":"#!/usr/bin/env bash\n")+script.trimEnd()+"\n");
    return {code,before,after,ru:rule.ru,en:rule.en,fix:keyboard[code],url:catalog.entries[code].url};
  })));
}
