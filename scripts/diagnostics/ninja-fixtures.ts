import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import fixtures from "./ninja-cases.json" with { type: "json" };
import rules from "../../src/shared/ninja-rules.json" with { type: "json" };

export const ninjaCases = Object.entries(fixtures).map(([id,f]) => ({
  id, code: f.code as keyof typeof rules, before:f.before, after:f.after, line:f.line,
  file:"file" in f ? f.file : "rules/targets.ninja", keyboard:"keyboard" in f,
}));
export const hash = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export async function writeNinjaCase(root: string, file: string, source: string) {
  await fs.mkdir(path.join(root,"rules"),{recursive:true});
  await fs.writeFile(path.join(root,"main.c"),"int main(void) { return 0; }\n");
  await fs.writeFile(path.join(root,"vars.ninja"),"v = ready\n");
  await fs.writeFile(path.join(root,"build.ninja"),file === "app.dd"
    ? "rule emit\n  command = ninja --version\nbuild app: emit || app.dd\n  dyndep = app.dd\n"
    : "subninja rules/targets.ninja\n");
  if (file !== "app.dd") await fs.writeFile(path.join(root,"app.dd"),"ninja_dyndep_version = 1\nbuild app: dyndep\n");
  await fs.writeFile(path.join(root,file),source);
}
export async function recordNinja(name: string, data: object, temporary: string) {
  const tracked = ["scripts/diagnostics/ninja-cases.json","scripts/diagnostics/ninja-fixtures.ts","scripts/diagnostics/check-ninja.ts",
    "src/main/ninja-diagnostics.ts","src/shared/ninja-diagnostics.ts","src/shared/ninja-rules.json","src/main/project.ts",
    "src/main/workspace.ts","src/renderer/Editor.tsx","src/renderer/quick-fixes.ts","src/renderer/monaco.ts",
    "src/shared/diagnostic-help.ts","tests/e2e/ninja.spec.ts"];
  const inputs = Object.fromEntries(await Promise.all(tracked.map(async f=>[f,hash(await fs.readFile(f))])));
  const destination = path.resolve(".sreda/diagnostic-audit");
  await fs.mkdir(destination,{recursive:true});
  const tmp = path.join(temporary,name+".json");
  await fs.writeFile(tmp,JSON.stringify({...data,inputs},null,2)+"\n");
  await fs.rename(tmp,path.join(destination,name+".json"));
}
