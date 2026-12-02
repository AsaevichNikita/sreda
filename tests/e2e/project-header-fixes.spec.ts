import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

for (const ext of ["c","cpp"]) test("repair a moved or misspelled project header in "+ext, async () => {
  test.setTimeout(120_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/header-path-"));
  const root = path.join(base,"Учебный проект"), src = path.join(root,"src"), lib = path.join(root,"public api");
  const file = path.join(src,"app."+ext);
  await Promise.all([src,lib,path.join(root,"v2")].map(dir=>fs.mkdir(dir,{recursive:true})));
  const header = "result."+ (ext==="c" ? "h" : "hpp");
  await fs.writeFile(path.join(lib,header),"#define RESULT 42\n");
  await fs.writeFile(path.join(root,"CMakeLists.txt"),"cmake_minimum_required(VERSION 3.20)\nproject(example LANGUAGES "+
    (ext==="c" ? "C" : "CXX")+")\nadd_executable(app src/app."+ext+")\n");
  const source = (operand:string)=>'#include <stdio.h>\n  # include '+operand+' // keep this comment\n'+
    'int main(void){ printf("result-%d\\n", RESULT); return RESULT != 42; }\n';
  const stale = '"old/'+header+'"', correct = '../public api/'+header;
  await fs.writeFile(file,source(stale));
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow(), run = page.getByRole("button",{name:"Запустить",exact:true});
    await expect(page.getByRole("combobox",{name:"Цель сборки"})).toHaveValue("app",{timeout:30000});
    await page.evaluate(()=>{
      (window as any).headerMarkers = [];
      window.sreda.onEvent(e=>{
        if (e.type==="lsp" && e.server==="clangd" && e.method==="textDocument/publishDiagnostics")
          (window as any).headerMarkers = e.params.diagnostics.map((d:any)=>d.message);
      });
    });
    const dialog = page.getByRole("dialog"), editor = page.getByRole("textbox",{name:"Code editor"});
    const output = page.locator(".output-log");
    const cases = [stale, '"../public api/'+header.replace("result","reslut")+'"', '"missing/'+header+'"'];
    for (const [index,operand] of cases.entries()) {
      if (index>0) await page.locator(".editor-tab.selected .tab-close").click();
      if (index===2) await fs.writeFile(path.join(root,"v2",header),"#define RESULT 11\n");
      await fs.writeFile(file,source(operand));
      await run.click();
      const row = page.locator(".problems-list > div").filter({has:page.getByText("Не найден заголовок",{exact:true})}).first();
      await expect(row).toBeVisible({timeout:20000});
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      await expect.poll(()=>page.evaluate(()=>(window as any).headerMarkers.join("\n"))).toContain(operand.slice(1,-1));
      await editor.focus();
      await page.keyboard.press("Alt+Enter");
      const action = dialog.getByRole("button",{name:"Подключить "+correct,exact:true});
      await expect(action).toBeVisible();
      await expect(action.locator(".fix-preview")).toHaveText(source('"'+correct+'"').split("\n")[1].trim());
      if (index===2) await expect(dialog.getByRole("button",{name:"Подключить ../v2/"+header,exact:true})).toBeVisible();
      else await expect(action).toBeFocused();
      await action.focus();
      await page.keyboard.press("Enter");
      if (index===0) {
        await page.keyboard.press("ControlOrMeta+Z");
        await expect.poll(()=>page.evaluate(()=>(window as any).headerMarkers.join("\n"))).toContain(operand.slice(1,-1));
        await page.keyboard.press("ControlOrMeta+Shift+Z");
      }
      await page.keyboard.press("ControlOrMeta+S");
      await expect.poll(async()=>(await fs.readFile(file,"utf8")).replaceAll("\r\n","\n")).toBe(source('"'+correct+'"'));
      await expect.poll(()=>page.evaluate(()=>(window as any).headerMarkers.length)).toBe(0);
      await run.click();
      await expect(output).toContainText(/\nresult-42\s+\[exit 0\]\s*$/,{timeout:30000});
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
