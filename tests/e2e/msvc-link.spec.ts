import { expect, test, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import inputs from "../../scripts/diagnostics/msvc-link-inputs.json" with {type:"json"};
import { hash, linkExamples, microsoftTools, projectHash, projectInputs, writeProject } from "../../scripts/diagnostics/msvc-link-fixtures";
import { msvcLinkerRules } from "../../src/shared/msvc-linker-rules";

for (const locale of ["ru","en"] as const) test("Run an imported Ninja project with Microsoft LINK, "+locale, async () => {
  test.skip(process.platform !== "win32","Requires the Windows MSVC linker");
  test.setTimeout(240000);
  const vs = await microsoftTools();
  const base = await fs.mkdtemp(path.resolve(".sreda/msvc-link-ui-")), root=path.join(base,"импорт"), settings=path.join(base,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(settings)]);
  await fs.writeFile(path.join(settings,"settings.json"),JSON.stringify({locale}));
  await writeProject(root,projectInputs("start",vs));
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:settings};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],env,cwd:executablePath?path.dirname(executablePath):process.cwd()});
  const revisions:Record<string,object>={};
  try {
    const page=await app.firstWindow(), lang=locale==="ru"?0:1;
    const run=page.getByRole("button",{name:locale==="ru"?"Запустить":"Run",exact:true});
    const problems=page.getByRole("button",{name:locale==="ru"?/^Проблемы/:/^Problems/});
    const targets=page.getByRole("combobox",{name:locale==="ru"?"Цель сборки":"Build target"});
    await targets.selectOption("program.exe");
    for (const [id,s] of Object.entries(linkExamples)) await test.step(id,async()=>{
      const broken=projectInputs(id,vs,s.bad), fixed=projectInputs(id,vs,s.good);
      await writeProject(root,broken);
      const before=await projectHash(root,broken);
      await run.click();
      const guide=msvcLinkerRules[s.code as keyof typeof msvcLinkerRules];
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.advice[lang],{exact:true})}).first();
      await expect(row).toBeVisible({timeout:20000});
      await expect(row).toContainText(guide.title[lang]);
      await expect(row.getByRole("button",{name:locale==="ru"?/Официальная документация/:/Official documentation/})).toBeVisible();
      if (s.summary) await expect(row).toContainText(s.summary);
      if (s.warning) {
        const promoted=page.getByText(msvcLinkerRules.LNK1218.advice[lang],{exact:true});
        await expect(promoted).toBeVisible();
      }
      if (s.code==="LNK2038") {
        for (const name of ["part.c","app.c"]) {
          await row.getByRole("button",{name:new RegExp(name.replace(".","\\.")+":1:")}).click();
          await expect(page.locator(".editor-tab.selected")).toContainText(name);
          await expect(page.locator(".statusbar")).toContainText("Ln 1,");
          await page.locator(".editor-tab.selected .tab-close").click();
        }
      }
      if (s.line) {
        await row.locator(".problem-row").click();
        await expect(page.locator(".editor-tab.selected")).toHaveText("api.def");
        await expect(page.locator(".statusbar")).toContainText("Ln "+s.line+",");
        if(s.action) {
          const apply=async()=>{
            await page.getByRole("textbox",{name:"Code editor"}).focus();
            await page.keyboard.press("Alt+Enter");
            const first=page.getByRole("dialog").locator(".command-list > button").first();
            await expect(first).toBeFocused();
            await expect(first.locator(".fix-preview")).toHaveText(fixed["api.def"].split("\n")[s.line!-1]);
            await page.keyboard.press("Enter");
          };
          await apply(); await page.keyboard.press("ControlOrMeta+z");
          await expect(page.locator(".view-lines")).toContainText("EXPROTS");
          await apply(); await page.keyboard.press("ControlOrMeta+s");
          await expect.poll(()=>fs.readFile(path.join(root,"api.def"),"utf8")).toBe(fixed["api.def"]);
          // At this point the keyboard edit alone must have repaired the full project.
          expect(await projectHash(root,fixed)).toBe(hash(JSON.stringify(fixed)));
        }
        await page.locator(".editor-tab.selected .tab-close").click();
      }
      if (!s.action) await writeProject(root,fixed);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\nmsvc-42-"+id+"\\s+\\[exit 0\\]\\s*$"),{timeout:20000});
      await problems.click(); await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:locale==="ru"?/^Ошибки:/:/^Errors:/})).toHaveText("0");
      revisions[id]={code:s.code,before,after:await projectHash(root,fixed),runtime:"msvc-42-"+id,action:s.action,line:s.line,summary:s.summary};
    });
    if (executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const hashes=Object.fromEntries(await Promise.all(inputs.map(async f=>[f,hash(await fs.readFile(f))])));
      const audit=path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      const temp=path.join(base,"receipt.json");
      await fs.writeFile(temp,JSON.stringify({version,locale,toolVersion:vs.version,inputs:hashes,revisions},null,2)+"\n");
      await fs.rename(temp,path.join(audit,"msvc-link-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
