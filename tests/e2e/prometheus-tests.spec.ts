import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {promTestHelp,testCode} from "../../src/shared/prometheus-test-help";
// @ts-ignore Shared with the receipt checker.
import {cases,base,rules,proofFiles} from "../../scripts/diagnostics/prometheus-test-fixtures.mjs";

for(const locale of ["ru","en"] as const)test("run Prometheus assertion fixtures and repair test data "+locale,async()=>{
  test.setTimeout(360000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/prom-ui-")),root=path.join(dir,"проект"),profile=path.join(dir,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const file=path.join(root,"scenario.yaml"),ru=locale==="ru";
  await fs.mkdir(path.join(root,"rules"));await fs.writeFile(path.join(root,"rules","health.yml"),rules);
  const tool=process.env.SREDA_TEST_PROMTOOL??(process.platform==="win32"?path.resolve(".tools/prometheus/promtool.exe"):"promtool");
  await Promise.all([fs.writeFile(file,base),fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(tool)?{promtool:tool}:{}}))]);
  const native=()=>spawnSync(tool,["test","rules",file],{cwd:root,encoding:"utf8"});
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),tree=page.locator(".tree-item").filter({hasText:/^scenario\.yaml$/});
    const check=page.getByRole("button",{name:ru?"Запустить тесты правил Prometheus":"Run Prometheus rule tests",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"});
    const combined=base.replace("rules/health.yml","rules/*.yml").replace("exp_labels: {job: api}","exp_labels: {job: other}").replace("value: 1","value: 2");
    await fs.writeFile(file,combined);await tree.click();await check.click();
    for(const kind of ["alert-result","sample-result"])await expect(page.locator(".problems-list")).toContainText(promTestHelp(kind,locale)!.explanation);
    await page.getByRole("button",{name:"rules/health.yml:4:16",exact:true}).click();
    await expect(page.locator(".editor-tab.selected")).toContainText("health.yml");
    await expect(page.locator(".statusbar")).toContainText("Ln 4, Col 16");
    await page.locator(".editor-tab.selected .tab-close").click();
    await expect(page.locator(".editor-tab.selected")).toContainText("scenario.yaml");
    await page.locator(".editor-tab.selected .tab-close").click();
    for(const c of cases)await test.step(c.id,async()=>{
      await fs.writeFile(file,c.before);const before=native();
      expect(before.status,before.stderr).toBe(c.warning?0:1);
      const kind=c.code,guide=promTestHelp(kind,locale)!;
      expect(testCode(before.stderr)).toBe(kind);
      await tree.click();await check.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.title,{exact:true})}).first();
      await expect(row).toContainText(guide.explanation);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      const message=await row.locator(".problem-row div span").innerText();
      expect(testCode(message)).toBe(kind);
      await row.locator(".problem-row").click();await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+c.fix,exact:true});
        await expect(action).toBeVisible();await action.focus();await page.keyboard.press("Enter");
      }else{
        await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((el,value)=>{const data=new DataTransfer();data.setData("text/plain",value);
          el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
        },c.after);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");await expect.poll(()=>fs.readFile(file,"utf8")).toBe(c.after);
      await check.click();await expect(page.locator(".statusbar")).toContainText(ru?"Проверка завершена без замечаний":"Inspection finished with no findings");
      await expect(row).toHaveCount(0);
      const after=native();expect(after.status,after.stderr).toBe(0);expect(after.stdout.trim()).toBe("SUCCESS");expect(after.stderr.trim()).toBe("");
      verified[c.id]={code:kind,before:c.before,after:await fs.readFile(file,"utf8"),beforeExit:before.status,message,
        title:guide.title,afterExit:after.status,output:after.stdout,keyboard:!!c.fix};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:spawnSync(tool,["--version"],{encoding:"utf8"}).stdout.split(/\r?\n/)[0],hashes,verified};
      const tmp=path.join(dir,"receipt.json");await fs.writeFile(tmp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});await fs.rename(tmp,path.resolve(".sreda/diagnostic-audit/prometheus-tests-"+locale+".json"));
    }
  }finally{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});await app.close();}
});
