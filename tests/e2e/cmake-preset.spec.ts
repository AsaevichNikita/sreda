import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {hash,presetProject,source,type PresetCase} from "../../scripts/diagnostics/cmake-preset-fixtures";
import cases from "../../scripts/diagnostics/cmake-preset-cases.json" with {type:"json"};
import files from "../../scripts/diagnostics/cmake-preset-inputs.json" with {type:"json"};
import rules from "../../src/shared/cmake-preset-rules.json" with {type:"json"};

for(const locale of ["ru","en"] as const) test("configure and run an imported preset project, "+locale,async()=>{
  test.setTimeout(540000);
  const base=await fs.mkdtemp(path.resolve(".sreda/preset-ui-")),project=path.join(base,"мой проект"),profile=path.join(base,"profile");
  const file=path.join(project,"CMakePresets.json"),ru=locale==="ru";
  await presetProject(project);await fs.mkdir(profile);
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}));
  const env={...process.env,SREDA_WORKSPACE:project,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const launch=()=>electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  let app=await launch();
  const close=async()=>{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  };
  const verified:Record<string,object>={};
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:ru?"Запустить":"Run",exact:true});
    const pickName=ru?"Пресет конфигурации CMake":"CMake configure preset";
    const pick=page.getByRole("combobox",{name:pickName});
    const problems=page.getByRole("button",{name:ru?/^Проблемы/:/^Problems/});
    const output=page.getByRole("button",{name:ru?"Сборка и запуск":"Build & run",exact:true});
    const clear=page.getByRole("button",{name:ru?"Очистить":"Clear",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"}), log=page.locator(".output-log");
    await expect(pick).toHaveValue("dev",{timeout:40000});
    await expect(pick.locator("option")).toHaveText([ru?"Настройки Sreda":"Sreda defaults","dev","other"]);
    const cleanRun=async(value:number)=>{
      await output.click();await clear.click();await expect(log).not.toContainText("[exit");
      await run.click();
      await expect(log).toContainText(new RegExp("\\npreset-"+value+"\\s+\\[exit 0\\]"),{timeout:40000});
      await problems.click();
      await expect(page.locator(".problems-list .problem-row")).toHaveCount(0);
    };
    await cleanRun(42);
    for(const c of cases as PresetCase[]) await test.step(c.id,async()=>{
      const before=source(c,true),good=source(c,false);await fs.writeFile(file,before);
      await run.click();
      const [title,help]=rules[c.code as keyof typeof rules][locale];
      const row=page.locator(".problems-list > div").filter({has:page.getByText(help,{exact:true})}).first();
      await expect(row).toBeVisible({timeout:20000});await expect(row).toContainText(title);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      let line:number|null=null;
      if(c.fix) {
        await row.locator(".problem-row").click();
        await expect(page.locator(".editor-tab.selected")).toContainText("CMakePresets.json");
        const loc=/Ln (\d+), Col (\d+)/.exec(await page.locator(".statusbar").innerText());
        expect(loc).toBeTruthy();line=Number(loc![1]);
        await editor.focus();await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog"),action=dialog.getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+c.fix,exact:true});
        await expect(action).toBeFocused();
        await page.keyboard.press("Enter");
        if(c.id==="extra-config") {
          await page.keyboard.press("ControlOrMeta+z");await expect(page.locator(".view-lines")).toContainText("generatr");
          await page.keyboard.press("ControlOrMeta+Shift+z");
        }
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async()=>{
          const text=await fs.readFile(file,"utf8");
          try { return JSON.parse(text); }
          catch (error) { if (error instanceof SyntaxError) return text; throw error; }
        }).toEqual(JSON.parse(good));
        await page.locator(".editor-tab.selected .tab-close").click();
      } else await fs.writeFile(file,good);
      await cleanRun(42);
      verified[c.id]={code:c.code,before:hash(before),after:hash(await fs.readFile(file)),fix:c.fix??null,line,output:"preset-42",exit:0};
    });
    await pick.selectOption("other");await expect(pick).toBeEnabled({timeout:40000});await cleanRun(43);
    const state=await page.evaluate(()=>window.sreda.bootstrap());
    expect(state.workspace?.buildDir).toBe(path.join(project,"out","other"));
    await close();app=await launch();
    const restored=await app.firstWindow();
    await expect(restored.getByRole("combobox",{name:pickName})).toHaveValue("other",{timeout:40000});
    if(exe) {
      const inputs=Object.fromEntries(await Promise.all(files.map(async f=>[f,hash(await fs.readFile(f))])));
      const record={version:await app.evaluate(({app})=>app.getVersion()),locale,inputs,verified,restored:"other",switched:"preset-43"};
      const temp=path.join(base,"receipt.json");await fs.writeFile(temp,JSON.stringify(record,null,2)+"\n");
      await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/cmake-preset-"+locale+".json"));
    }
  } finally {await close();}
});
