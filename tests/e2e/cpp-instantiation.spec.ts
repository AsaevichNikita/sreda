import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import examples from "../../src/shared/cpp-shared-array-examples.json" with {type:"json"};

test("Run opens the project's template instantiation and repairs failing shared_ptr operations", async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/cpp-instantiation-"));
  const root=path.join(base,"импорт"), leaf="вычисления.hpp";
  await fs.mkdir(root);
  const header=path.join(root,leaf), main=path.join(root,"main.cpp");
  await fs.writeFile(header,"#pragma once\n");
  await fs.writeFile(main,"int main() {}\n");
  await fs.writeFile(path.join(root,"compile_flags.txt"),"-std=c++20\n");
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:"Запустить",exact:true});
    const panel=page.getByRole("button",{name:/^Проблемы/}), editor=page.getByRole("textbox",{name:"Code editor"});
    const cases=[...examples,{id:"array-get",before:"#include <array>\nbool ok(){\n  std::array<int,2> a{20,22};\n  return std::get<2>(a)==22;\n}",
      after:"#include <array>\nbool ok(){\n  std::array<int,2> a{20,22};\n  return std::get<1>(a)==22;\n}",ru:""}];
    for(const item of cases) await test.step(item.id,async()=>{
      const program=(snippet:string)=>"#pragma once\n"+(item.id==="shared-scalar-index" ?
        snippet.replace("  return ","\t/* число */ return ") : snippet)+"\n";
      const before=program(item.before), after=program(item.after);
      const errorLine=before.split("\n").findIndex(line=>line.includes("return "))+1;
      await fs.writeFile(header,before);
      await fs.writeFile(main,'#include "'+leaf+'"\n#include <cstdio>\nint main(){if(!ok()) return 1; std::puts("checked-'+item.id+'");}\n');
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      await run.click();
      const row=page.locator(".problems-list > div").filter({has:page.locator(".problem-row").filter({hasText:"static assertion failed"})})
        .filter({hasText:leaf+":"+errorLine}).first();
      await expect(row).toBeVisible({timeout:20000});
      if(item.ru) await expect(row.getByText(item.ru,{exact:true})).toBeVisible();
      await expect(row.locator(".problem-location")).toHaveText(leaf+":"+errorLine);
      await row.locator(".problem-row").click();
      await expect(page.locator(".editor-tab.selected")).toHaveText(leaf);
      await expect(page.locator(".statusbar")).toContainText("Ln "+errorLine+", Col ");
      if(item.ru) {
        const errorColumn=before.split("\n")[errorLine-1].indexOf(item.id==="shared-array-arrow"?"->":"[0]")+1;
        await expect(page.locator(".statusbar")).toContainText("Ln "+errorLine+", Col "+errorColumn);
      }
      await editor.focus();
      if(item.ru) {
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").getByRole("button",{name:item.id==="shared-array-arrow"?/первого элемента/:/одиночный объект/});
        await expect(action).toBeFocused();
        await page.keyboard.press("Enter");
      } else {
        await page.keyboard.press("Home");
        await page.keyboard.press("Shift+End");
        await page.keyboard.insertText("return std::get<1>(a)==22;");
      }
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(header,"utf8")).toBe(after);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("checked-"+item.id+"\\s+\\[exit 0\\]\\s*$"),{timeout:20000});
      await panel.click();
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      await expect(row).toHaveCount(0);
      await page.locator(".editor-tab.selected .tab-close").click();
    });
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
