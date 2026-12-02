import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execute } from "../../src/main/process";
import records from "./msvc-link-cases.json" with {type:"json"};

interface Changes { flags?:string; objects?:string; abi?:string; def?:string }
interface Example {code:string; bad?:Changes; good?:Changes; summary?:string; warning?:boolean; line?:number; action?:string}
export const linkExamples:Record<string,Example> = records;
export const hash = (data:string|Buffer) => createHash("sha256").update(data).digest("hex");

async function newestDirectory(parent:string) {
  const versions = (await fs.readdir(parent,{withFileTypes:true})).filter(e=>e.isDirectory() && /^\d+(\.\d+)+$/.test(e.name))
    .map(e=>e.name).sort((a,b)=>b.localeCompare(a,"en",{numeric:true}));
  if (!versions.length) throw new Error("No installed version under "+parent);
  return path.join(parent,versions[0]);
}
export async function microsoftTools() {
  const programFiles = process.env["ProgramFiles(x86)"];
  if (!programFiles) throw new Error("Microsoft x64 Build Tools are required");
  const vswhere = path.join(programFiles,"Microsoft Visual Studio","Installer","vswhere.exe");
  const found = await execute(vswhere,["-latest","-products","*","-requires","Microsoft.VisualStudio.Component.VC.Tools.x86.x64","-property","installationPath","-utf8"],process.cwd());
  if (found.code || !found.stdout.trim()) throw new Error("Visual C++ x86/x64 Build Tools were not found");
  const vc = await newestDirectory(path.join(found.stdout.trim(),"VC","Tools","MSVC"));
  const sdk = await newestDirectory(path.join(process.env.WindowsSdkDir || path.join(programFiles,"Windows Kits","10"),"Lib"));
  return {cl:path.join(vc,"bin","Hostx64","x64","cl.exe"),cl32:path.join(vc,"bin","Hostx64","x86","cl.exe"),
    link:path.join(vc,"bin","Hostx64","x64","link.exe"),kernel:path.join(sdk,"um","x64","kernel32.lib"),version:path.basename(vc)};
}

export function projectInputs(id:string, tools:Awaited<ReturnType<typeof microsoftTools>>, change:Changes = {}) {
  const cc = (tool:string) => '  command = "'+tool+'" /nologo /c /Zl /GS- /Fo"$out" "$in"';
  const output = "msvc-42-"+id+"\n", abi = change.abi ?? "current";
  const main = ['#pragma detect_mismatch("lab_abi","current")',
    "__declspec(dllimport) void* __stdcall GetStdHandle(unsigned long);",
    "__declspec(dllimport) int __stdcall WriteFile(void*, const void*, unsigned long, unsigned long*, void*);",
    "int answer(void);", "int entry(void) {", "  if (answer() != 42) return 1;",
    '  const char result[] = '+JSON.stringify(output)+';', "  unsigned long written;",
    "  return !(WriteFile(GetStdHandle((unsigned long)-11), result, sizeof(result)-1, &written, 0) && written == sizeof(result)-1);","}", ""].join("\n");
  return {
    "build.ninja":["rule cc",cc(tools.cl),"rule cc32",cc(tools.cl32),"rule link",
      '  command = "'+tools.link+'" /nologo /nodefaultlib /entry:entry /subsystem:console /out:"$out" /WX '+(change.flags ?? "")+' $in "'+tools.kernel+'"',
      "build app.obj: cc app.c","build part.obj: cc part.c","build extra.obj: cc extra.c","build foreign.obj: cc32 part.c",
      "build program.exe: link "+(change.objects ?? "app.obj part.obj")+" | api.def", "default program.exe",""].join("\n"),
    "app.c":main, "part.c":'#pragma detect_mismatch("lab_abi","'+abi+'")\nint answer(void) { return 42; }\n',
    "extra.c":"int answer(void) { return 42; }\n","text.obj":"Text mistakenly passed as a COFF object.\n",
    "api.def":change.def ?? "; no exports required\n",
  };
}
export type Inputs = ReturnType<typeof projectInputs>;
export async function writeProject(root:string,files:Inputs) {
  await Promise.all(Object.entries(files).map(async ([name,text])=>{
    const file = path.join(root,name);
    if (text !== await fs.readFile(file,"utf8").catch(()=>null)) await fs.writeFile(file,text);
  }));
}
export async function projectHash(root:string, files:Inputs) {
  const texts = await Promise.all(Object.keys(files).map(async key=>[key,await fs.readFile(path.join(root,key),"utf8")]));
  return hash(JSON.stringify(Object.fromEntries(texts)));
}
