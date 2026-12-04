import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {workflowHelp,workflowCode} from "../../src/shared/actions-workflow-help";
// @ts-ignore Shared with the evidence checker.
import {baseWorkflow,cases,source,fixes,proofFiles} from "../../scripts/diagnostics/actions-fixtures.mjs";
// @ts-ignore Shared caller and callee examples.
import {callCases,callee,caller,ordinaryWorkflow} from "../../scripts/diagnostics/actions-call-fixtures.mjs";

for(const locale of ["ru","en"] as const)test("workflow paths and inspection "+locale,async()=>{
  test.setTimeout(240000);
  // The downloaded-project phase must not inherit the IDE repository's .git.
  const base=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"sreda-actions-ui-")));
  const root=path.join(base,"проект"),profile=path.join(base,"profile"),file=path.join(root,"pipeline.yaml");
  await fs.mkdir(path.join(root,"scripts"),{recursive:true});await fs.mkdir(profile);
  const tool=process.env.SREDA_TEST_ACTIONLINT??(process.platform==="win32"?path.resolve(".tools/actionlint/actionlint.exe"):"actionlint");
  await Promise.all([fs.writeFile(file,baseWorkflow),fs.writeFile(path.join(root,"main.py"),"print('ok')\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(tool)?{actionlint:tool}:{}}))]);
  const reference=path.join(base,"reference"),independent=path.join(reference,"pipeline.yaml");
  for(const dir of [root,reference]){
    const library=path.join(dir,".github/workflows");
    await fs.mkdir(library,{recursive:true});
    await fs.writeFile(path.join(library,"shared.yml"),callee);
    await fs.writeFile(path.join(library,"simple.yml"),ordinaryWorkflow);
  }
  const initialize=(cwd:string)=>expect(spawnSync("git",["init","--quiet"],{cwd}).status).toBe(0);
  initialize(reference);
  const native=()=>spawnSync(tool,["-shellcheck=","-pyflakes=","-format","{{json .}}",independent],{cwd:reference,encoding:"utf8"});
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const ru=locale==="ru",verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),tree=page.locator(".tree-item").filter({hasText:/^pipeline\.yaml$/});
    const editor=page.getByRole("textbox",{name:"Code editor"});
    const check=page.getByRole("button",{name:ru?"Проверить GitHub Actions":"Check GitHub Actions workflow",exact:true});
    const closeTab=()=>page.locator(".editor-tab.selected .tab-close").click();
    for(const [runner,separator] of [["ubuntu-latest","/"],["windows-latest","\\"],["${{ matrix.os }}","/"]]){
      const before=["on: push","jobs:","  ci:","    runs-on: "+runner,"    steps:",
        "      - run: echo ok","        working-directory: scr"].join("\n");
      await fs.writeFile(file,before);await tree.click();await editor.focus();await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("Control+Space");
      const item=page.locator(".suggest-widget.visible").getByRole("listitem",{name:"scripts, Folder",exact:true});
      await expect(item).toBeVisible();await item.click();
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(before+"ipts"+separator);await closeTab();
    }
    const archives=callCases.filter((c:{code:string})=>["call-file","call-event","call-input-missing","call-secret-missing","call-input-name","call-secret-name","call-argument"].includes(c.code));
    // An inherited secret needs no explicit mapping. A numeric string is accepted by actionlint.
    const inherited=caller.replace(/    secrets:[\s\S]+$/,"    secrets: inherit\n").replace("replicas: 2","replicas: '1.25'");
    await Promise.all([fs.writeFile(file,inherited),fs.writeFile(independent,inherited)]);
    expect(native().status).toBe(0);await tree.click();await check.click();
    await expect(page.locator(".statusbar")).toContainText(ru?"Проверка завершена без замечаний":"Inspection finished with no findings");
    await closeTab();
    const previous=cases.map((c:{id:string;code:string})=>({...c,before:source(c,true),after:source(c,false),fix:fixes[c.id]}));
    for(const [index,c] of [...archives.map((c:{id:string})=>({...c,id:"archive-"+c.id})),...previous,...callCases].entries())await test.step(c.id,async()=>{
      if(index===archives.length)initialize(root);
      const {before,after:good,fix}=c;
      await Promise.all([fs.writeFile(file,before),fs.writeFile(independent,before)]);
      const bad=native();expect(bad.status,bad.stderr).toBe(1);
      const finding=JSON.parse(bad.stdout).find((i:{message:string})=>workflowCode(i.message)===c.code);
      expect(finding).toBeTruthy();
      await tree.click();await check.click();const help=workflowHelp(c.code,locale)!;
      const row=page.locator(".problems-list > div").filter({has:page.getByText(help.title,{exact:true})}).first();
      await expect(row).toContainText(help.explanation);await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toBeVisible();
      const displayed=await row.locator(".problem-row div span").innerText();
      if(c.id.startsWith("archive-"))expect(await fs.stat(path.join(root,".git")).catch(()=>null)).toBeNull();
      else expect(displayed).toBe(finding.message.replaceAll(reference,root));
      if(["call-input-missing","call-secret-missing","call-argument"].includes(c.code)){
        const declaration=c.code==="call-secret-missing"?8:finding.message.includes('"region"')?5:6;
        await row.getByRole("button",{name:".github/workflows/shared.yml:"+declaration+":7",exact:true}).click();
        await expect(page.locator(".editor-tab.selected")).toContainText("shared.yml");
        await expect(page.locator(".statusbar")).toContainText("Ln "+declaration+", Col 7");
        await closeTab();
      }
      await row.locator(".problem-row").click();await editor.focus();
      if(fix){
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+fix,exact:true});
        await expect(action).toBeVisible();await action.focus();await page.keyboard.press("Enter");
      }else{
        await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((element,value)=>{
          const data=new DataTransfer();data.setData("text/plain",value);
          element.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
        },good);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(async()=>{const saved=await fs.readFile(file,"utf8");return fix?saved:saved.trimEnd();}).toBe(fix?good:good.trimEnd());
      await check.click();await expect(page.locator(".statusbar")).toContainText(ru?"Проверка завершена без замечаний":"Inspection finished with no findings");
      await expect(row).toHaveCount(0);
      await fs.writeFile(independent,await fs.readFile(file));
      const after=native();expect(after.status,after.stderr).toBe(0);
      expect(JSON.parse(after.stdout)).toEqual([]);
      verified[c.id]={code:c.code,before,after:await fs.readFile(file,"utf8"),message:finding.message,displayed,beforeExit:bad.status,exit:after.status,keyboard:!!fix};
      await closeTab();
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:spawnSync(tool,["-version"],{encoding:"utf8"}).stdout.split(/\r?\n/)[0],hashes,verified};
      const temporary=path.join(base,"receipt.json");await fs.writeFile(temporary,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});await fs.rename(temporary,path.resolve(".sreda/diagnostic-audit/actions-workflow-"+locale+".json"));
    }
  }finally{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});await app.close();}
});
