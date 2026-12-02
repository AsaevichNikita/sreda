import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { microsoftTools, projectInputs } from "../../scripts/diagnostics/msvc-link-fixtures";

test("Run a C++ lab with Ninja-generated clang++ arguments",async()=>{
  const base = await fs.mkdtemp(path.resolve(".sreda/clang-rsp-")), root=path.join(base,"project");
  await fs.mkdir(root);
  const output = "lab result"+(process.platform==="win32"?".exe":"");
  await fs.writeFile(path.join(root,"lab.cpp"),'#include <cstdio>\nint main(){std::printf("sum = %d\\n", 15+15);}\n');
  await fs.writeFile(path.join(root,"build.ninja"),[
    "rule link","  command = clang++ @lab.rsp","  rspfile = lab.rsp","  rspfile_content = $in -o $out",
    "build "+output.replaceAll(" ","$ ") + ": link lab.cpp", "default "+output.replaceAll(" ","$ "),""].join("\n"));
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page = await app.firstWindow();
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    await expect(page.locator(".output-log")).toContainText(/sum = 30\s+\[exit 0\]\s*$/);
    await expect(fs.stat(path.join(root,"lab.rsp"))).rejects.toMatchObject({code:"ENOENT"});
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});

for (const build of ["Ninja","Make"] as const) test("Run follows "+build+" linker response files",async()=>{
  test.skip(process.platform!=="win32","Runs the installed Microsoft linker");
  const base = await fs.mkdtemp(path.resolve(".sreda/link-rsp-"));
  const root = path.join(base,"импорт"), vs = await microsoftTools();
  await fs.mkdir(root);
  const first = projectInputs("first-rsp",vs), second = projectInputs("second-rsp",vs);
  await Promise.all([["app.c",first["app.c"]],["other.c",second["app.c"]],["part.c",first["part.c"]]]
    .map(([file,body])=>fs.writeFile(path.join(root,file),body)));
  const flags = '/nologo /nodefaultlib /entry:entry /subsystem:console';
  if (build === "Ninja") {
    await fs.writeFile(path.join(root,"build.ninja"),[
      "rule cc",'  command = "'+vs.cl+'" /nologo /c /Zl /GS- /Fo$out $in',
      "rule link",'  command = "'+vs.link+'" @$response',"  rspfile = $response",
      '  rspfile_content = '+flags+' /OUT:$out $in "'+vs.kernel+'"',
      "build app.obj: cc app.c","build other.obj: cc other.c","build part.obj: cc part.c",
      "build first.exe: link app.obj part.obj","  response = first.rsp",
      "build other$ tool.exe: link other.obj part.obj","  response = second.rsp",
      "build daily: phony first.exe","build alternate: phony other$ tool.exe","default daily",""
    ].join("\n"));
  } else {
    // A Make project owns its persistent response files. Check spaces, Cyrillic and UTF-16LE.
    for (const [file,exe,object] of [["first args","первая программа.exe","app.obj"],["other args","вторая программа.exe","other.obj"]]) {
      const body = [flags,'/OUT:"'+exe+'"',object+" part.obj",'"'+vs.kernel+'"'].join("\r\n");
      await fs.writeFile(path.join(root,file+".rsp"),Buffer.from("\uFEFF"+body,"utf16le"));
    }
    await fs.writeFile(path.join(root,"Makefile"),[
      ".DEFAULT_GOAL := daily",".PHONY: daily alternate",
      "daily: app.obj part.obj",'\t"'+vs.link+'" @"first args.rsp"',
      "alternate: other.obj part.obj",'\t"'+vs.link+'" @"other args.rsp"',
      "%.obj: %.c",'\t"'+vs.cl+'" /nologo /c /Zl /GS- /Fo"$@" "$<"',""].join("\n"));
  }
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:"Запустить",exact:true});
    const target=page.getByRole("combobox",{name:"Цель сборки"}), log=page.locator(".output-log");
    await expect(target.locator("option:checked")).toContainText("По умолчанию");
    await run.click(); await expect(log).toContainText(/msvc-42-first-rsp\s+\[exit 0\]\s*$/);
    if(build === "Ninja") await expect(fs.stat(path.join(root,"first.rsp"))).rejects.toMatchObject({code:"ENOENT"});
    await target.selectOption("alternate");
    await run.click(); await expect(log).toContainText(/msvc-42-second-rsp\s+\[exit 0\]\s*$/);
    await target.selectOption("");
    await run.click(); await expect(log).toContainText(/msvc-42-first-rsp\s+\[exit 0\]\s*$/);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
