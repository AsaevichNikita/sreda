import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {chronoSuite} from "../../scripts/diagnostics/cpp-chrono-fixtures";
import {checkExampleUi} from "./native-example-ui";

test("Chrono diagnoses unit, clock and calendar errors in the editor",()=>checkExampleUi(chronoSuite));

test("Run diagnoses chrono errors in an imported C++ header and executes every correction",async()=>{
  test.setTimeout(240000);
  const base=await fs.mkdtemp(path.resolve(".sreda/chrono-ui-"));
  const root=path.join(base,"лабораторная");
  await fs.mkdir(root);
  const header=path.join(root,"измерение.hpp"),main=path.join(root,"main.cpp");
  await fs.writeFile(path.join(root,"compile_flags.txt"),"-std=c++20\n-pedantic-errors\n");
  await fs.writeFile(main,"int main() {}\n");
  await fs.writeFile(header,"#pragma once\n");
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  // Exercise suggestions from compiler output before a language server can publish.
  await fs.mkdir(env.SREDA_USER_DATA);
  await fs.writeFile(path.join(env.SREDA_USER_DATA,"settings.json"),JSON.stringify({tools:{clangd:path.join(base,"unavailable-clangd")}}));
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  const digest=(text:Buffer)=>createHash("sha256").update(text).digest("hex"),verified:Record<string,object>={};
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:"Запустить",exact:true});
    for(const sample of chronoSuite.examples) await test.step(sample.id,async()=>{
      const output="compiled-"+sample.id;
      await fs.writeFile(header,"#pragma once\n"+sample.before+"\n");
      await fs.writeFile(main,'#include "измерение.hpp"\n#include <cstdio>\nint main(){if(!ok()) return 1; std::puts("'+output+'");}\n');
      const before=digest(await fs.readFile(header));
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      await run.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(sample.ru,{exact:true})}).first();
      await expect(row).toBeVisible({timeout:15000});
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      await expect(page.locator(".editor-tab.selected")).toHaveText("измерение.hpp");
      if (sample.action) {
        await page.getByRole("textbox",{name:"Code editor"}).focus();
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog");
        const action=dialog.locator("button:has(svg.lucide-wrench)").first();
        await expect(action).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(()=>fs.readFile(header,"utf8")).toBe("#pragma once\n"+sample.after+"\n");
      }
      await page.locator(".editor-tab.selected .tab-close").click();
      if (!sample.action) await fs.writeFile(header,"#pragma once\n"+sample.after+"\n");
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\n"+output+"\\s+\\[exit 0\\]\\s*$"),{timeout:20000});
      await page.getByRole("button",{name:/^Проблемы/}).click();
      await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      verified[sample.id]={before,after:digest(await fs.readFile(header)),output,keyboard:!!sample.action};
    });
    if(executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const inputs=Object.fromEntries(await Promise.all(chronoSuite.inputs.map(async f=>[f,digest(await fs.readFile(f))])));
      const audit=path.resolve(".sreda/diagnostic-audit"),temp=path.join(base,"receipt.json");
      await fs.mkdir(audit,{recursive:true});
      await fs.writeFile(temp,JSON.stringify({version,inputs,verified},null,2)+"\n");
      await fs.rename(temp,path.join(audit,"cpp-chrono-build.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
