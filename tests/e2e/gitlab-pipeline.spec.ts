import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {gitLabPipelineHelp} from "../../src/shared/gitlab-pipeline-help";
// @ts-ignore The cases are shared with the diagnostics audit.
import {cases,controls} from "../../scripts/diagnostics/gitlab-pipeline-cases.mjs";

for(const locale of ["ru","en"] as const)test("check GitLab CI job links from an imported project "+locale,async()=>{
  test.setTimeout(240000);
  const folder=await fs.mkdtemp(path.resolve(".sreda/gitlab-ui-"));
  const root=path.join(folder,"проект"),profile=path.join(folder,"profile");
  await Promise.all([fs.mkdir(path.join(root,"ci"),{recursive:true}),fs.mkdir(profile)]);
  const name=".gitlab-ci.yml",entry=path.join(root,name),ru=locale==="ru";
  await Promise.all([fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale})),
    fs.writeFile(path.join(root,"main.py"),"print(1)\n"),fs.writeFile(entry,controls[0])]);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const tree=page.locator(".tree-item").getByText(name,{exact:true});
    const check=page.getByRole("button",{name:ru?"Проверить связи GitLab CI":"Check GitLab CI job links",exact:true});
    const close=()=>page.locator(".editor-tab.selected .tab-close").click();
    const status=page.locator(".statusbar");
    const clean=ru?"Проверка завершена без замечаний":"Inspection finished with no findings";
    await fs.writeFile(path.join(root,"ci/build.yml"),".template: {stage: test, script: echo ready}\n");
    for(const content of controls){
      await fs.writeFile(entry,content);await tree.click();await check.click();
      const partial=/include: \{project:|conditional\.yml/.test(content);
      await expect(status).toContainText(partial?(ru?"Проверена часть конфигурации GitLab CI":"GitLab CI configuration checked in part"):clean);
      await close();
    }
    for(const c of cases)await test.step(c.id,async()=>{
      await fs.writeFile(entry,c.before);
      for(const [file,content] of Object.entries(c.files??{}))await fs.writeFile(path.join(root,file),String(content));
      const guide=gitLabPipelineHelp(c.code,locale)!;
      await tree.click();await check.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.title,{exact:true})}).first();
      await expect(row).toContainText(guide.explanation);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      if(c.related){
        const related=row.getByRole("button").filter({hasText:c.related+":"}).last();
        await related.click();
        await expect(page.locator(".editor-tab.selected")).toContainText(path.basename(c.related));
        if(c.related!==name)await close();
      }
      await row.locator(".problem-row").click();
      const source=c.source??name,file=path.join(root,source);
      await expect(page.locator(".editor-tab.selected")).toContainText(path.basename(source));
      await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog");
        await dialog.getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+c.fix,exact:true}).focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
      }else{
        await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((el,value:string)=>{
          const clipboardData=new DataTransfer();clipboardData.setData("text/plain",value);
          el.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}));
        },c.after);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      const expected=c.afterFile??c.after;
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(expected);
      if(c.source)await close();
      await tree.click();await check.click();
      await expect(status).toContainText(clean);
      await expect(row).toHaveCount(0);
      verified[c.id]={code:c.code,saved:await fs.readFile(file,"utf8"),keyboard:!!c.fix,source,related:c.related??null};
      await close();
    });
    if(exe){
      const files=["src/main/gitlab-pipeline.ts","src/shared/gitlab-pipeline-help.ts","scripts/diagnostics/gitlab-pipeline-cases.mjs","tests/e2e/gitlab-pipeline.spec.ts"];
      const hashes=Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),hashes,verified,controls:controls.length};
      const temp=path.join(folder,"receipt.json");
      await fs.writeFile(temp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});
      await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/gitlab-pipeline-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
