import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { cDeclarationSuite } from "../../scripts/diagnostics/c-declaration-fixtures";

test("a normal C17 warning allows Run and Alt+Enter changes the selected generic branch",async()=>{
  const root=await fs.mkdtemp(path.resolve(".sreda/generic-warning-")), file=path.join(root,"main.c");
  const cases=cDeclarationSuite.examples.filter(s=>s.code==="-Wunreachable-code-generic-assoc");
  expect(cases).toHaveLength(2);
  const program=(snippet:string)=>'#include <stdio.h>\n'+snippet+'\nint main(void){ puts(check() ? "selected" : "fallback"); return 0; }\n';
  await fs.writeFile(file,program(cases[0].before));
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(root,".sreda","settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:"Запустить",exact:true}), log=page.locator(".output-log");
    for(const sample of cases) {
      await fs.writeFile(file,program(sample.before));
      await run.click(); await expect(log).toContainText(/\nfallback\s+\[exit 0\]\s*$/,{timeout:20000});
      await page.locator(".tree-item").getByText("main.c",{exact:true}).click();
      await page.getByRole("button",{name:/^Проблемы/}).click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(sample.ru,{exact:true})})
        .filter({has:page.locator(".problem-row", {hasText:/Due to lvalue conversion/})}).first();
      await expect(row).toBeVisible();
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      await row.locator(".problem-row").click();
      await page.getByRole("textbox",{name:"Code editor"}).focus();
      await page.keyboard.press("Alt+Enter");
      await expect(page.getByRole("dialog").locator("button:has(svg.lucide-wrench)").first()).toBeFocused();
      await page.keyboard.press("Enter"); await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(program(sample.after));
      await run.click(); await expect(log).toContainText(/\nselected\s+\[exit 0\]\s*$/);
      await page.locator(".editor-tab.selected .tab-close").click();
      await expect(page.locator(".editor-tab")).toHaveCount(0);
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
