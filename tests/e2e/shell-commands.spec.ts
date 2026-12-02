import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
// @ts-ignore Test data is shared with the release checker.
import {shellCommandCases,proofFiles,wikiVersion} from "../../scripts/diagnostics/shell-command-fixtures.mjs";

const digest=(data:string|Buffer)=>createHash("sha256").update(data).digest("hex");
for(const locale of ["ru","en"] as const)test("explain shell commands and preserve the corrected script "+locale,async()=>{
  test.setTimeout(360000);
  const base=await fs.mkdtemp(path.resolve(".sreda/shell-commands-ui-"));
  const root=path.join(base,"проект"),profile=path.join(base,"profile");
  const tool=process.env.SREDA_TEST_SHELLCHECK??(process.platform==="win32"?path.resolve(".tools/shell-tools/shellcheck.exe"):"shellcheck");
  const version=spawnSync(tool,["--version"],{encoding:"utf8"}).stdout.match(/^version: (.+)$/m)?.[1].trim();
  expect(version).toBeTruthy();
  const lint=(input:string)=>{
    const result=spawnSync(tool,["--norc","--format=json","-"],{encoding:"utf8",input});
    expect([0,1]).toContain(result.status);
    return JSON.parse(result.stdout) as {code:number;line:number;column:number}[];
  };
  const cases=await shellCommandCases();
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale,tools:path.isAbsolute(tool)?{shellcheck:tool}:{}}));
  for(const c of cases)await fs.writeFile(path.join(root,c.code+".sh"),c.before);
  const env={...process.env,SREDA_USER_DATA:profile,SREDA_WORKSPACE:root};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,unknown>={};
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.evaluate(()=>{
      const observed:Record<string,{version:number;codes:string[]}>={};
      (window as any).shellCommandDiagnostics=observed;
      window.sreda.onEvent(event=>{
        if(event.type==="lsp" && event.method==="textDocument/publishDiagnostics" && typeof event.params.version==="number"){
          const file=decodeURIComponent(new URL(event.params.uri).pathname.split("/").at(-1)!);
          observed[file]={version:event.params.version,codes:event.params.diagnostics.map((d:any)=>String(d.code))};
        }
      });
    });
    await page.locator(".panel-tabs > button").filter({hasText:locale==="ru"?"Проблемы":"Problems"}).click();
    for(const c of cases)await test.step(c.code,async()=>{
      const name=c.code+".sh",file=path.join(root,name);
      const nativeBefore=lint(c.before).find(d=>"SC"+d.code===c.code);
      expect(nativeBefore).toBeDefined();
      await page.locator(".tree-item").filter({hasText:name}).click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(c.code,{exact:true})}).first();
      await expect(row.getByText(c[locale],{exact:true})).toBeVisible();
      await expect(row.getByRole("button",{name:locale==="ru"?/Официальная документация/:/Official documentation/})).toBeVisible();
      const diagnostics=()=>page.evaluate(key=>(window as any).shellCommandDiagnostics[key] as {version:number;codes:string[]},name);
      const initial=await diagnostics();
      expect(initial.codes).toContain(c.code);
      await row.locator(".problem-row").click();
      await editor.focus();
      if(c.fix){
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").getByRole("button",{name:c.fix[locale==="ru"?0:1],exact:true});
        await action.focus();await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }else{
        await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((el,value:string)=>{
          const clip=new DataTransfer();clip.setData("text/plain",value);
          el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:clip,bubbles:true,cancelable:true}));
        },c.after);
      }
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      const saved=async()=>(await fs.readFile(file,"utf8")).replaceAll("\r\n","\n");
      await expect.poll(saved).toBe(c.after);
      await expect.poll(async()=>{
        const current=await diagnostics();
        return current.version>initial.version && !current.codes.includes(c.code);
      }).toBe(true);
      await expect(row).toHaveCount(0);
      const after=await saved(),nativeAfter=lint(after).map(d=>"SC"+d.code);
      expect(nativeAfter).not.toContain(c.code);
      verified[c.code]={before:digest(c.before),after:digest(after),line:nativeBefore!.line,explanation:c[locale],
        nativeAfter,initialVersion:initial.version,finalVersion:(await diagnostics()).version,keyboard:!!c.fix};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(proofFiles.map(async(f:string)=>[f,digest(await fs.readFile(f))])));
      const record={locale,version:await app.evaluate(({app})=>app.getVersion()),tool:version,wiki:wikiVersion,hashes,verified};
      const receipt=path.join(base,"receipt.json");
      await fs.writeFile(receipt,JSON.stringify(record,null,2));
      await fs.mkdir(".sreda/diagnostic-audit",{recursive:true});
      await fs.rename(receipt,path.resolve(".sreda/diagnostic-audit/shell-commands-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
