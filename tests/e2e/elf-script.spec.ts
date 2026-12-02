import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {elfProject,modified,type ElfCase} from "../../scripts/diagnostics/elf-script-fixtures";
import cases from "../../scripts/diagnostics/elf-script-cases.json" with {type:"json"};
import files from "../../scripts/diagnostics/elf-script-inputs.json" with {type:"json"};
import {elfLinkerRules} from "../../src/shared/elf-linker-rules";

const sha=(data:string|Buffer)=>createHash("sha256").update(data).digest("hex");
for (const locale of ["ru","en"] as const) test("build and run C with an ELF linker script in an imported project, "+locale,async()=>{
  test.setTimeout(420000);
  const root=await fs.mkdtemp(path.resolve(".sreda/elf-ui-")),project=path.join(root,"import"),profile=path.join(root,"profile");
  await elfProject(project);
  await fs.mkdir(profile);
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}));
  const env={...process.env,SREDA_WORKSPACE:project,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,object>={}, file=path.join(project,"config/layout.ld"), lang=locale==="ru"?0:1;
  try {
    const page=await app.firstWindow(), output=page.getByRole("button",{name:lang===0?"Сборка и запуск":"Build & run",exact:true});
    const problems=page.getByRole("button",{name:lang===0?/^Проблемы/:/^Problems/});
    const build=page.getByRole("button",{name:lang===0?/^Собрать \(/:/^Build \(/});
    const clear=page.getByRole("button",{name:lang===0?"Очистить":"Clear",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"}),log=page.locator(".output-log");
    await page.getByRole("combobox",{name:lang===0?"Цель сборки":"Build target"}).selectOption("check");
    async function compile(success:boolean) {
      await output.click(); await clear.click(); await expect(log).not.toContainText("[exit");
      await build.click();
      if (!success) await expect(page.locator(".problems-list .problem-row").first()).toBeVisible({timeout:20000});
      await expect(build).toBeEnabled();
      await output.click();
      await expect(log).toContainText(success?/\nelf-42\s+\[exit 0\]/:/\[exit [1-9]\d*\]/,{timeout:25000});
      const transcript=await log.innerText();
      await problems.click();
      return transcript;
    }
    for (const c of cases as ElfCase[]) await test.step(c.id,async()=>{
      const bad=modified([c.from,c.bad]), good=modified([c.from,c.good??c.from]);
      await fs.writeFile(file,bad);
      const failure=await compile(false);
      const guide=elfLinkerRules[c.code as keyof typeof elfLinkerRules];
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.advice[lang],{exact:true})}).first();
      await expect(row).toBeVisible();
      await expect(row).toContainText(guide.title[lang]);
      await expect(row.getByRole("button",{name:lang===0?/Официальная документация/:/Official documentation/})).toBeVisible();
      const location=c.siteLine??Number(/config\/layout\.ld:(\d+):/.exec(failure)?.[1]);
      let line:number|null=null;
      if (location) {
        await row.locator(".problem-row").click();
        await expect(page.locator(".editor-tab.selected")).toContainText("layout.ld");
        await expect(page.locator(".statusbar")).toContainText("Ln "+location+",");
        line=location;
      }
      if (c.fix) {
        await editor.focus();
        await page.keyboard.press("Alt+Enter");
        const label=(c.insert?(lang===0?"Вставить ":"Insert "):(lang===0?"Заменить на ":"Replace with "))+c.fix;
        const action=page.getByRole("dialog").getByRole("button",{name:label,exact:true});
        await expect(action).toBeFocused();
        await expect(action.locator(".fix-preview")).toHaveText(good.split("\n")[line!-1].trim());
        await page.keyboard.press("Enter");
        if (c.id==="command") {
          await page.keyboard.press("ControlOrMeta+z");
          await expect(page.locator(".view-lines")).toContainText("SECTONS");
          await page.keyboard.press("ControlOrMeta+Shift+z");
        }
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(()=>fs.readFile(file,"utf8")).toBe(good);
      }
      if (location) await page.locator(".editor-tab.selected .tab-close").click();
      if (!c.fix) await fs.writeFile(file,good);
      await compile(true);
      await expect(page.locator(".problems-list .problem-row")).toHaveCount(0);
      verified[c.id]={code:c.code,line,before:sha(bad),after:sha(await fs.readFile(file)),fix:c.fix??null,output:"elf-42",exit:0};
    });
    if (exe) {
      const inputs=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await fs.readFile(f))])));
      const temp=path.join(root,"receipt.json");
      await fs.writeFile(temp,JSON.stringify({version:await app.evaluate(({app})=>app.getVersion()),locale,inputs,verified},null,2)+"\n");
      await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/elf-script-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
