import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
// @ts-ignore The same fixtures are used to verify these results.
import {cases,digest,sourceHashes} from "../../scripts/diagnostics/hadolint-evidence.mjs";

for(const locale of ["ru","en"] as const)test("inspect Dockerfile and Containerfile with Hadolint "+locale,async()=>{
  test.setTimeout(360000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/hadolint-ui-"));
  const root=path.join(dir,"проект"),profile=path.join(dir,"profile");
  const tool=process.env.SREDA_TEST_HADOLINT??(process.platform==="win32"?path.resolve(".tools/hadolint/hadolint.exe"):"hadolint");
  const run=(args:string[],input?:string)=>spawnSync(tool,args,{input,cwd:root,encoding:"utf8"});
  const lint=(content:string)=>{
    const result=run(["--no-fail","--format","json","-"],content);
    expect(result.status,result.stderr).toBe(0);
    return JSON.parse(result.stdout) as {code:string;line:number}[];
  };
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const controlName="Containerfile.dev",ru=locale==="ru";
  const caseFile=(code:string,index:number)=>(index%2?"Containerfile.":"Dockerfile.")+code;
  const complex="FROM alpine:3.20\nENTRYPOINT echo \"$MODE\" | cat\n";
  await Promise.all([fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(root,controlName),complex),
    ...cases.map((c:{code:string;before:string},index:number)=>fs.writeFile(path.join(root,caseFile(c.code,index)),c.before)),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(tool)?{hadolint:tool}:{}}))]);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const check=page.getByRole("button",{name:ru?"Проверить Dockerfile":"Check Dockerfile",exact:true});
    const rowFor=(title:string,name:string)=>page.locator(".problems-list > div").filter({
      has:page.getByText(title,{exact:true})
    }).filter({has:page.locator(".problem-row").filter({hasText:name+":"})}).first();
    const close=()=>page.locator(".editor-tab.selected .tab-close").click();
    const open=(name:string)=>page.locator(".tree-item").getByText(name,{exact:true}).click();
    await open(controlName);await check.click();
    await rowFor(ru?"Команда запуска задана строкой":"Startup command uses shell form",controlName).locator(".problem-row").click();await editor.focus();
    await page.keyboard.press("Alt+Enter");
    const dialog=page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button",{name:ru?"Запустить команду напрямую через JSON":"Run the command directly in JSON form"})).toHaveCount(0);
    await page.keyboard.press("Escape");await close();
    let index=0;
    for(const c of cases)await test.step(c.code,async()=>{
      const name=caseFile(c.code,index++),file=path.join(root,name);
      const finding=lint(c.before).find(d=>d.code===c.code);
      expect(finding).toBeDefined();
      await open(name);await check.click();
      const row=rowFor(c.guide[ru?0:1],name);
      await expect(row).toContainText(c.guide[ru?2:3]);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      await row.locator(".problem-row").click();
      await expect(page.locator(".statusbar")).toContainText("Ln "+finding!.line+",");
      await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        await expect(dialog).toBeVisible();
        const fix=dialog.locator("button:has(code)").first();
        await expect(fix).toBeVisible();
        await fix.focus();await page.keyboard.press("Enter");
      }else{
        await page.keyboard.press("Control+Home");
        await page.keyboard.press("Control+Shift+End");
        await page.keyboard.insertText(c.after);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await check.click();
      await expect(row).toHaveCount(0);
      const saved=()=>fs.readFile(file,"utf8");
      await expect.poll(saved).toBe(c.after);
      const after=await saved(),nativeAfter=lint(after).map(d=>d.code);
      expect(nativeAfter).not.toContain(c.code);
      verified[c.code]={before:digest(c.before),after:digest(after),line:finding!.line,nativeAfter,keyboard:c.fix};
      await close();
    });
    if(exe){
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:run(["--version"]).stdout.trim(),
        complexCommandControl:true,hashes:await sourceHashes(),verified};
      const receipt=path.join(dir,"receipt.json");
      await fs.writeFile(receipt,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});
      await fs.rename(receipt,path.resolve(".sreda/diagnostic-audit/hadolint-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
