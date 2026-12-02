import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import cases from "./make-cases.json" with { type:"json" };
import inputs from "./make-inputs.json" with { type:"json" };

export const makeExamples = Object.entries(cases).map(([code, f]) => ({
  code, before:f.before, after:f.after, line:f.line, file:"file" in f ? f.file : "mk/tasks.mk",
  keyboard:"keyboard" in f, warning:"warning" in f,
}));
export const digest = (s: Buffer|string) => createHash("sha256").update(s).digest("hex");
export async function writeMakeExample(root: string, file: string, text: string) {
  await fs.mkdir(path.join(root,"mk"),{recursive:true});
  if (file !== "GNUmakefile") await fs.writeFile(path.join(root,"GNUmakefile"),"include "+file+"\n");
  await fs.writeFile(path.join(root,file),text);
}
export async function recordMake(name: string, root:string, data: object) {
  const audit = path.resolve(".sreda/diagnostic-audit");
  await fs.mkdir(audit,{recursive:true});
  const hashes = Object.fromEntries(await Promise.all(inputs.map(async f=>[f,digest(await fs.readFile(f))])));
  const tmp = path.join(root,name+".json");
  await fs.writeFile(tmp,JSON.stringify({...data,inputs:hashes},null,2)+"\n");
  await fs.rename(tmp,path.join(audit,name+".json"));
}
