import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import rules from "../../src/shared/make-rules.json" with { type:"json" };
import { makeExamples, recordMake, writeMakeExample } from "../../scripts/diagnostics/make-fixtures";

test("GNU Make diagnostics navigate to included makefiles, preview repairs and clear after rebuilding", async () => {
  test.setTimeout(240000);
  const base = await fs.mkdtemp(path.resolve(".sreda/make-ui-"));
  const root = path.join(base,"imported");
  await writeMakeExample(root,"mk/tasks.mk","all: ;@$(info ready)\n");
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page = await app.firstWindow();
    const build = page.getByRole("button",{name:/^Собрать \(/}), problems = page.getByRole("button",{name:/^Проблемы/});
    const log = page.locator(".output-log");
    async function compile(exit:number) {
      await page.getByRole("button",{name:"Сборка и запуск",exact:true}).click();
      await page.getByRole("button",{name:"Очистить",exact:true}).click();
      await expect(log).not.toContainText("[exit");
      await build.click();
      // A failure switches to Problems before the output panel is read.
      await expect(build).toBeEnabled();
      await page.getByRole("button",{name:"Сборка и запуск",exact:true}).click();
      await expect(log).toContainText("[exit "+exit+"]");
    }
    const checked:string[]=[], keyboard:string[]=[];
    for (const f of makeExamples) await test.step(f.code, async()=>{
      await writeMakeExample(root,f.file,f.before);
      await compile(f.warning?0:2);
      await problems.click();
      const guidance=rules[f.code as keyof typeof rules];
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guidance.ru,{exact:true})});
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(path.basename(f.file)+":"+f.line);
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      await expect(page.locator(".editor-tab.selected")).toHaveText(path.basename(f.file));
      await expect(page.locator(".statusbar")).toContainText("Ln "+f.line+",");
      if (f.keyboard) {
        const repair = async()=>{
          await page.getByRole("textbox",{name:"Code editor"}).focus();
          await page.keyboard.press("Alt+Enter");
          const dialog = page.getByRole("dialog"), fix=dialog.locator("button:has(svg.lucide-wrench)").first();
          await expect(fix).toBeFocused();
          if (f.code==="recursive-expansion") await expect(fix.locator(".fix-preview")).toContainText("NAME :=");
          await page.keyboard.press("Enter");
          await expect(dialog).toHaveCount(0);
        };
        await repair();
        if (f.code==="recursive-expansion") {
          await page.keyboard.press("ControlOrMeta+z");
          await expect(page.locator(".view-lines")).toContainText("NAME =");
          await repair();
        }
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(()=>fs.readFile(path.join(root,f.file),"utf8")).toBe(f.after);
      }
      await page.locator(".editor-tab.selected .tab-close").click();
      if(!f.keyboard) await fs.writeFile(path.join(root,f.file),f.after);
      await compile(0);
      await expect(log).toContainText(/(?:^|\n)ready\r?\n/);
      await problems.click();
      await expect(page.locator(".problem-row")).toHaveCount(0);
      checked.push(f.code);
      if(f.keyboard) keyboard.push(f.code);
    });
    if(executablePath) await recordMake("gnu-make-ui",base,{version:await app.evaluate(({app})=>app.getVersion()),checked,keyboard});
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
