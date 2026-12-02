import {test, expect, _electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
// @ts-ignore The audit checks the same independently authored before/after fixtures.
import {cases,digest,sourceHashes} from "../../scripts/diagnostics/shell-portability-evidence.mjs";

type Publication={version:number;codes:string[]};
for(const locale of ["ru","en"] as const)test("inspect sh and dash scripts in an imported project "+locale,async()=>{
  test.setTimeout(420000);
  const scratch=await fs.mkdtemp(path.resolve(".sreda/sh-portability-"));
  const root=path.join(scratch,"сервис"),profile=path.join(scratch,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const cli=process.env.SREDA_TEST_SHELLCHECK??(process.platform==="win32"?path.resolve(".tools/shell-tools/shellcheck.exe"):"shellcheck");
  const run=(args:string[],input?:string)=>spawnSync(cli,args,{input,encoding:"utf8",cwd:root});
  const lint=(script:string)=>{
    const result=run(["--norc","-x","-f","json","-"],script);
    expect([0,1],result.stderr).toContain(result.status);
    return JSON.parse(result.stdout) as {code:number;line:number;level:string}[];
  };
  const control="bash-control.sh",bashText='#!/usr/bin/env bash\nitems=(ok)\nread log_path\nprintf "%s\\n" "${items[0]}" "$log_path"\n';
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(cli)?{shellcheck:cli}:{}}));
  await Promise.all([fs.writeFile(path.join(root,"settings.sh"),"#!/bin/sh\nMODE=dev\nexport MODE\n"),
    fs.writeFile(path.join(root,control),bashText),...cases.map((c:{code:string;before:string})=>fs.writeFile(path.join(root,c.code+".sh"),c.before))]);
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.evaluate(()=>{
      const publications:Record<string,Publication>={};
      (window as any).portabilityPublications=publications;
      window.sreda.onEvent(event=>{
        if(event.type!=="lsp" || event.method!=="textDocument/publishDiagnostics" || typeof event.params.version!=="number")return;
        const name=decodeURIComponent(new URL(event.params.uri).pathname.split("/").at(-1)!);
        publications[name]={version:event.params.version,codes:event.params.diagnostics.map((d:any)=>String(d.code))};
      });
    });
    const published=(name:string)=>page.evaluate(f=>(window as any).portabilityPublications[f] as Publication,name);
    const open=(name:string)=>page.locator(".tree-item").filter({hasText:name}).click();
    const close=()=>page.locator(".editor-tab.selected .tab-close").click();
    await page.locator(".panel-tabs > button").filter({hasText:locale==="ru"?"Проблемы":"Problems"}).click();
    await open(control);
    await expect.poll(async()=>(await published(control))?.codes).toContain("SC2162");
    expect((await published(control)).codes.filter(code=>/^SC3/.test(code))).toEqual([]);
    await close();
    const verified:Record<string,unknown>={};
    for(const c of cases)await test.step(c.code,async()=>{
      const name=c.code+".sh",native=lint(c.before).find(d=>"SC"+d.code===c.code);
      expect(native).toBeDefined();
      await open(name);
      const row=page.locator(".problems-list > div").filter({has:page.getByText(c[locale],{exact:true})}).first();
      await expect(row.getByText(c.code,{exact:true})).toBeVisible();
      await expect(row.getByRole("button",{name:locale==="ru"?/Официальная документация/:/Official documentation/})).toBeVisible();
      const initialVersion=(await published(name)).version;
      await row.locator(".problem-row").click();
      await expect(page.locator(".statusbar")).toContainText("Ln "+native!.line+",");
      await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        await page.getByRole("dialog").getByRole("button",{name:locale==="ru"?"Использовать переносимую запись sh":"Use portable sh syntax",exact:true}).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }else{
        await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((el,script:string)=>{
          const clip=new DataTransfer();clip.setData("text/plain",script);
          el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:clip,bubbles:true,cancelable:true}));
        },c.after);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      const saved=async()=>(await fs.readFile(path.join(root,name),"utf8")).replaceAll("\r\n","\n");
      await expect.poll(saved).toBe(c.after);
      await expect.poll(async()=>{
        const {version,codes}=await published(name);
        return version>initialVersion && !codes.includes(c.code);
      }).toBe(true);
      await expect(row).toHaveCount(0);
      const after=await saved(),afterCodes=lint(after).map(d=>"SC"+d.code);
      expect(afterCodes).toEqual([]);
      verified[c.code]={before:digest(c.before),after:digest(after),line:native!.line,guide:c[locale],afterCodes,
        initialVersion,finalVersion:(await published(name)).version,keyboard:c.fix};
      await close();
    });
    if(exe){
      const tool=run(["--version"]).stdout.match(/^version: (.+)$/m)?.[1].trim();
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool,bashControl:true,hashes:await sourceHashes(),verified};
      const tmp=path.join(scratch,"receipt.json");await fs.writeFile(tmp,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});
      await fs.rename(tmp,path.resolve(".sreda/diagnostic-audit/shell-portability-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
