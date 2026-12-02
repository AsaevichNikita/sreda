import {test,expect,_electron as electron} from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {kustomizeHelp} from "../../src/shared/kustomize-help";
import cases from "../../scripts/diagnostics/kustomize-cases.json" with {type:"json"};
// @ts-ignore JavaScript fixtures are also used by the standalone receipt verifier.
import {source,resource,patch,replacement,proofFiles} from "../../scripts/diagnostics/kustomize-fixtures.mjs";

for(const locale of ["ru","en"] as const)test("repair Kustomize overlays in an imported project "+locale,async()=>{
  test.setTimeout(180000);
  const base=await fs.mkdtemp(path.resolve(".sreda/kustomize-ui-")),root=path.join(base,"пример"),profile=path.join(base,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const name=locale==="ru"?"Kustomization":"kustomization.yml",file=path.join(root,name),ru=locale==="ru";
  const files={[name]:source(cases[0].from),"cm.yaml":resource,"patch.yaml":patch,"replacement.yaml":replacement,"main.py":"print('ready')\n",
    "draft.yaml":"apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nconfigMa"};
  await Promise.all(Object.entries(files).map(([f,body])=>fs.writeFile(path.join(root,f),body)));
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}));
  const render=()=>spawnSync("kubectl",["kustomize",root],{encoding:"utf8"});
  const executablePath=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try {
    const page=await app.firstWindow(),tree=page.locator(".tree-item").filter({hasText:new RegExp("^"+name+"$")});
    const problems=page.getByRole("button",{name:ru?/^Проблемы/:/^Problems/}),editor=page.getByRole("textbox",{name:"Code editor"});
    for(const c of cases)await test.step(c.id,async()=>{
      const before=source(c.from),after=source(c.to);
      await fs.writeFile(file,before);
      const failed=render();expect(failed.status).toBe(1);expect(failed.stderr).toContain(c.error);
      await tree.click();await expect(page.locator(".breadcrumbs")).toContainText("Kustomize");
      await problems.click();
      const help=kustomizeHelp(c.code,locale)!;
      const row=page.locator(".problems-list > div").filter({has:page.getByText(help.title,{exact:true})});
      await expect(row).toContainText(help.explanation);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      await row.locator(".problem-row").click();await editor.focus();
      if(c.fix || c.drop) {
        await page.keyboard.press("Alt+Enter");
        const title=c.drop?(ru?"Удалить повторную запись":"Remove duplicate entry"):(ru?"Заменить на ":"Replace with ")+c.fix;
        const action=page.getByRole("dialog").getByRole("button",{name:title,exact:true});
        await expect(action).toBeFocused();await page.keyboard.press("Enter");
        if(c.id==="duplicate-resource"){await expect(row).toHaveCount(0);await page.keyboard.press("ControlOrMeta+z");await expect(row).toHaveCount(1);await page.keyboard.press("ControlOrMeta+Shift+z");}
      }else{
        await page.keyboard.press("ControlOrMeta+a");await page.keyboard.insertText(after);
      }
      await expect(row).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(async()=>{const saved=await fs.readFile(file,"utf8");return c.fix||c.drop?saved:saved.trimEnd();}).toBe(c.fix||c.drop?after:after.trimEnd());
      const result=render();expect(result.status,result.stderr).toBe(0);
      expect(result.stdout).toContain("name: "+(c.name??"demo"));if(c.contains)expect(result.stdout).toContain(c.contains);
      verified[c.id]={before,after:await fs.readFile(file,"utf8"),code:c.code,message:failed.stderr.trim(),output:result.stdout,exit:result.status,keyboard:!!(c.fix||c.drop)};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    await page.locator(".tree-item").filter({hasText:/^draft\.yaml$/}).click();
    await expect(page.locator(".breadcrumbs")).toContainText("Kustomize");
    await editor.focus();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.press("Control+Space");
    await expect(page.locator(".suggest-widget.visible")).toContainText("configMapGenerator");
    await page.keyboard.press("Escape");
    await fs.writeFile(file,"apiVersion: kustomize.toolkit.fluxcd.io/v1\nkind: Kustomization\nmetadata: {name: flux}\n");
    await tree.click();await expect(page.locator(".breadcrumbs")).toContainText("Kubernetes");
    await expect(page.getByText(kustomizeHelp("version",locale)!.title,{exact:true})).toHaveCount(0);
    if(executablePath){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const tool=spawnSync("kubectl",["version","--client"],{encoding:"utf8"}).stdout;
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool,hashes,verified};
      const temp=path.join(base,"receipt.json");await fs.writeFile(temp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});await fs.rename(temp,path.resolve(".sreda/diagnostic-audit/kustomize-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
