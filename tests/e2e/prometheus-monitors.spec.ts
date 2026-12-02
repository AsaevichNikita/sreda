import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {monitorHelp} from "../../src/shared/prometheus-monitor-help";
import {parseAllDocuments} from "yaml";
// @ts-ignore Shared with receipt verification.
import {cases,service,refs,proofFiles,expectedLayer} from "../../scripts/diagnostics/monitor-fixtures.mjs";
// @ts-ignore Independent checks against rendered target declarations.
import {verifyMonitor} from "../../scripts/diagnostics/monitor-oracle.mjs";

for(const locale of ["ru","en"] as const)test("validate scrape monitors and navigate local resources "+locale,async()=>{
  test.setTimeout(360000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/prom-ui-")),root=path.join(dir,"проект"),profile=path.join(dir,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const file=path.join(root,"scenario.yaml"),ru=locale==="ru";

  const tool=process.env.SREDA_TEST_PROMTOOL??(process.platform==="win32"?path.resolve(".tools/prometheus/promtool.exe"):"promtool");
  await Promise.all([fs.writeFile(file,service),fs.writeFile(path.join(root,"refs.yaml"),refs),fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(tool)?{promtool:tool}:{}}))]);
  const render=path.join(dir,"render");await fs.mkdir(render);await fs.writeFile(path.join(render,"refs.yaml"),refs);
  await fs.writeFile(path.join(render,"kustomization.yaml"),"resources: [refs.yaml]\n");
  const output=spawnSync("kubectl",["kustomize",render],{encoding:"utf8"});
  expect(output.status,output.stderr).toBe(0);
  const objects=parseAllDocuments(output.stdout).map(d=>d.toJS());
  const native=(text:string)=>verifyMonitor(text,objects,tool,path.join(dir,"native.yaml"));
  const decoy=refs.split("---")[0].replace("name: metrics, port: 9090","name: other, port: 9090");
  await fs.writeFile(path.join(root,"other.yaml"),decoy.replace("namespace: lab","namespace: remote")+"---\n"+
    decoy.replace("name: exporter","name: another").replace("app: exporter","app: another"));
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),tree=page.locator(".tree-item").filter({hasText:/^scenario\.yaml$/});
    const check=page.getByRole("button",{name:ru?"Проверить мониторы Prometheus":"Check Prometheus monitors",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"});
    for(const clean of [
      service.replace("namespace: lab","namespace: external").replace("port: metrics","port: unlisted"),
      service.replace("matchLabels: {app: exporter}","matchExpressions: [{key: app, operator: NotIn, values: [exporter, another]}]").replace("port: metrics","port: unlisted"),
      service.replace("  selector:","  namespaceSelector: {matchNames: [remote]}\n  selector:").replace("port: metrics","port: other"),
      service+"      basicAuth: {password: {name: access, key: not-present, optional: true}}\n",
    ]){
      await fs.writeFile(file,clean);await tree.click();await check.click();
      await expect(page.locator(".statusbar")).toContainText(ru?"Проверка завершена без замечаний":"Inspection finished with no findings");
      await page.locator(".editor-tab.selected .tab-close").click();
    }
    await fs.unlink(path.join(root,"other.yaml"));
    for(const c of cases)await test.step(c.id,async()=>{
      await fs.writeFile(file,c.before);
      const before=native(c.before);expect(before.layer,before.detail).toBe(expectedLayer(c.code));
      const kind=c.code,guide=monitorHelp(kind,locale)!;
      await tree.click();await check.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(guide.title,{exact:true})}).first();
      await expect(row).toContainText(guide.explanation);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      const message=await row.locator(".problem-row div span").innerText();
      expect(message).toContain("/spec");
      if(c.id==="service-name"){
        await row.getByRole("button",{name:/refs\.yaml:3:/}).click();
        await expect(page.locator(".editor-tab.selected")).toContainText("refs.yaml");
        await expect(page.locator(".statusbar")).toContainText("Ln 3,");
        await page.locator(".editor-tab.selected .tab-close").click();
      }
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
      const after=native(await fs.readFile(file,"utf8"));expect(after.layer,after.detail).toBe("clean");
      verified[c.id]={code:kind,before:c.before,after:await fs.readFile(file,"utf8"),beforeDetail:before.detail,layer:before.layer,message,
        title:guide.title,afterLayer:after.layer,output:after.detail,keyboard:!!c.fix};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:spawnSync(tool,["--version"],{encoding:"utf8"}).stdout.split(/\r?\n/)[0],hashes,verified};
      const tmp=path.join(dir,"receipt.json");await fs.writeFile(tmp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});await fs.rename(tmp,path.resolve(".sreda/diagnostic-audit/prometheus-monitors-"+locale+".json"));
    }
  }finally{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});await app.close();}
});
