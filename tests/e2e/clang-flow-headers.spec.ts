import fs from "node:fs/promises";
import path from "node:path";
import {test,expect,_electron as electron} from "@playwright/test";
import {ToolRegistry} from "../../src/main/tools";

test("follow an execution path across a closed header and an imported compile command",async()=>{
  test.setTimeout(90000);
  const base=await fs.mkdtemp(path.resolve(".sreda/flow-headers-")),root=path.join(base,"проект");
  const inc=path.join(root,"headers"),main=path.join(root,"main.cpp"),header=path.join(inc,"расчёт.hpp");
  await fs.mkdir(inc,{recursive:true});
  const caller='int main() { /* путь 😀 */ return divide(7, 0)==7 ? 0 : 1; }';
  const mainText=['#include <расчёт.hpp>',caller,"int* marker() { return 0; }",""].join("\r\n");
  await fs.writeFile(main,mainText);
  await fs.writeFile(path.join(root,".clang-tidy"),"Checks: '-*,modernize-use-nullptr'\n");
  const divide="inline int divide(int n, int d) { /* счёт 😀 */ return n / d; }";
  await fs.writeFile(header,["#pragma once","#if FLOW_TEST",divide,"#endif",""].join("\r\n"));
  const tools=new ToolRegistry(()=>({locale:"ru",theme:"system",tools:{},fontSize:14,recent:[]}));
  const cxx=await tools.require("cxx");
  await fs.writeFile(path.join(root,"compile_commands.json"),JSON.stringify([{directory:root,file:main,
    arguments:[cxx,"-std=c++20","-DFLOW_TEST=1","-I",inc,"-c",main]}]));
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],env,cwd:executablePath?path.dirname(executablePath):process.cwd()});
  try {
    const page=await app.firstWindow(),inspect=page.getByRole("button",{name:"Проверить пути выполнения в файле (clang-tidy)",exact:true});
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    await inspect.click();
    const row=page.locator(".problems-list > div").filter({hasText:"Анализатор нашёл путь, на котором делитель равен нулю"}).first();
    await expect(row).toBeVisible({timeout:20000});
    await expect(page.locator(".problems-list")).toContainText(/use nullptr|use 'nullptr'/i);
    await expect(row).toContainText("расчёт.hpp:3");
    await row.locator(".problem-row").click();
    await expect(page.locator(".editor-tab.selected")).toHaveText("расчёт.hpp");
    await expect(page.locator(".statusbar")).toContainText("Ln 3, Col "+(divide.lastIndexOf("/")+1));
    const note=row.locator("li").filter({hasText:"Calling 'divide'"}).locator(".diagnostic-location").first();
    await expect(note).toBeVisible();
    const column=caller.indexOf("divide")+1;
    expect((await note.innerText()).trim()).toBe("main.cpp:2:"+column);
    await note.click();
    await expect(page.locator(".editor-tab.selected")).toHaveText("main.cpp");
    await expect(page.locator(".statusbar")).toContainText("Ln 2, Col "+column);
    const editor=page.getByRole("textbox",{name:"Code editor"});
    await editor.focus(); await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(mainText.replace("divide(7, 0)","divide(7, 1)").replace("return 0; }","return nullptr; }").replaceAll("\r\n","\n"));
    await inspect.click();
    await expect(page.locator(".statusbar")).toContainText("Проверка завершена без замечаний",{timeout:20000});
    await expect(row).toHaveCount(0);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
