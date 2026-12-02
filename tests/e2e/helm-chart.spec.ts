import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {helmHelp} from "../../src/shared/helm-chart-help";
// @ts-ignore These fixtures are shared with the standalone receipt checker.
import {cases,document as source,metadata,manifest,values,helper,proofFiles} from "../../scripts/diagnostics/helm-chart-fixtures.mjs";

for(const locale of ["ru","en"] as const)test("inspect and repair a nested Helm chart "+locale,async()=>{
  test.setTimeout(360000);
  const base=await fs.mkdtemp(path.resolve(".sreda/helm-ui-")),root=path.join(base,"проект"),chart=path.join(root,"chart"),profile=path.join(base,"profile");
  await fs.mkdir(path.join(chart,"templates"),{recursive:true});await fs.mkdir(profile);
  const meta=path.join(chart,"Chart.yaml"),tpl=path.join(chart,"templates/demo.yaml"),ru=locale==="ru";
  const helm=process.env.SREDA_TEST_HELM??(process.platform==="win32"?path.resolve(".tools/helm/helm.exe"):"helm");
  await Promise.all([fs.writeFile(path.join(root,"main.py"),"print('ready')\n"),fs.writeFile(meta,metadata),fs.writeFile(tpl,manifest),
    fs.writeFile(path.join(chart,"values.yaml"),values),fs.writeFile(path.join(chart,"templates/_helpers.tpl"),helper),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(helm)?{helm}:{}}))]);
  const invoke=(args:string[])=>spawnSync(helm,args,{cwd:chart,encoding:"utf8"});
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try {
    const page=await app.firstWindow(),check=page.getByRole("button",{name:ru?"Проверить чарт Helm":"Check Helm chart",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"}),tabs=page.locator(".editor-tab");
    const tree=page.locator(".tree-item").filter({hasText:/^Chart\.yaml$/});
    await page.locator(".tree-item").filter({hasText:/^chart$/}).click();
    for(const c of cases)await test.step(c.id,async()=>{
      const before=source(c,false),good=source(c,true),file=path.join(chart,c.file);
      await fs.writeFile(meta,c.file==="Chart.yaml"?before:metadata);
      await fs.writeFile(tpl,c.file==="Chart.yaml"?manifest:before);
      const lint=invoke(["lint","--strict","."]),render=invoke(["template","sreda-preview","."]);
      expect(lint.status!==0 || render.status!==0).toBe(true);
      const error=[lint.stdout,lint.stderr,render.stderr].join("\n");expect(error).toContain(c.message);
      await tree.click();await check.click();
      const guide=helmHelp(c.code,locale)!;
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.title,{exact:true})}).first();
      await expect(row).toContainText(guide.explanation,{timeout:12000});
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      await row.locator(".problem-row").click();
      await expect(tabs.filter({has:page.locator(".tab-close")}).filter({hasText:path.basename(c.file)}).first()).toBeVisible();
      await expect(page.locator(".editor-tab.selected")).toContainText(path.basename(c.file));
      await expect(page.locator(".view-lines").first()).toContainText(c.bad);
      await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+c.fix,exact:true});
        await expect(action).toBeVisible();await action.focus();await page.keyboard.press("Enter");
      }else{
        await page.keyboard.press("ControlOrMeta+a");await page.keyboard.insertText(good.trimEnd());
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(async()=>{const text=await fs.readFile(file,"utf8");return c.fix?text:text.trimEnd();}).toBe(c.fix?good:good.trimEnd());
      await tree.click();await check.click();
      await expect(page.locator(".statusbar")).toContainText(ru?"Проверка завершена без замечаний":"Inspection finished with no findings",{timeout:12000});
      await expect(row).toHaveCount(0);
      const clean=invoke(["lint","--strict","."]),output=invoke(["template","sreda-preview","."]);
      expect(clean.status,clean.stdout+clean.stderr).toBe(0);expect(output.status,output.stderr).toBe(0);
      expect(output.stdout).toContain("kind: ConfigMap");expect(output.stdout).toContain("name: demo");
      verified[c.id]={code:c.code,before,after:await fs.readFile(file,"utf8"),message:error,rendered:output.stdout,
        lint:clean.status,render:output.status,keyboard:!!c.fix};
      while(await tabs.count())await tabs.last().locator(".tab-close").click();
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:invoke(["version","--short"]).stdout.trim(),hashes,verified};
      const temp=path.join(base,"receipt.json");await fs.writeFile(temp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/helm-chart-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});await app.close();
  }
});
