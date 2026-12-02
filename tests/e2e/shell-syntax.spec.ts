import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { shellSyntaxCases, shellDigest, recordShellSyntax } from "../../scripts/diagnostics/shell-syntax-fixtures";

test("Bash diagnostics in an imported folder explain each checked shell construct and disappear after editing", async()=>{
  test.setTimeout(420000);
  const native=JSON.parse(await fs.readFile(".sreda/diagnostic-audit/shell-syntax-native.json","utf8"));
  const base=await fs.mkdtemp(path.resolve(".sreda/shell-syntax-ui-")), root=path.join(base,"project");
  await fs.mkdir(root);
  const cases=(await shellSyntaxCases()).filter(f=>native.verified[f.code]);
  expect(cases.length).toBeGreaterThan(0);
  for (const f of cases) await fs.writeFile(path.join(root,f.code+".sh"),f.bad);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), editor=page.getByRole("textbox",{name:"Code editor"});
    await page.evaluate(()=>{
      const observed:Record<string,{sequence:number;version:number;codes:string[]}>={};
      let sequence=0;
      (window as any).shellPublications=observed;
      window.sreda.onEvent(event=>{
        if(event.type!=="lsp"||event.method!=="textDocument/publishDiagnostics"||typeof event.params.version!=="number")return;
        const name=decodeURIComponent(new URL(event.params.uri).pathname.split("/").at(-1)!);
        observed[name]={sequence:++sequence,version:event.params.version,codes:event.params.diagnostics.map((d:any)=>String(d.code))};
      });
    });
    await page.locator(".panel-tabs > button").filter({hasText:"Проблемы"}).click();
    const checked: Record<string,object>={};
    for(const f of cases) await test.step(f.code,async()=>{
      const name=f.code+".sh", file=path.join(root,name), proof=native.verified[f.code];
      await page.locator(".tree-item").filter({hasText:name}).click();
      const specific=page.locator(".problems-list > div").filter({has:page.locator("strong",{hasText:new RegExp("^"+f.code+"$")})});
      await expect(specific.first().getByText(f.ru,{exact:true})).toBeVisible();
      await expect(specific.first().getByRole("button",{name:/Официальная документация/})).toBeVisible();
      const revision=()=>page.evaluate(key=>(window as any).shellPublications[key] as {sequence:number;version:number;codes:string[]},name);
      const old=await revision();
      expect(old.codes).toContain(f.code);
      let expected=shellDigest(f.good);
      if(proof.patched){
        await specific.first().locator(".problem-row").click();
        await editor.focus();
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog");
        const fix=dialog.getByRole("button",{name:new RegExp(proof.title)});
        await expect(fix.first()).toBeVisible();
        await fix.first().focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        expected=proof.patched;
        await page.keyboard.press("ControlOrMeta+s");
      } else {
        await page.locator(".editor-tab.selected .tab-close").click();
        await expect(page.locator(".editor-tab.selected")).toHaveCount(0);
        await fs.writeFile(file,f.good);
        await page.locator(".tree-item").filter({hasText:name}).click();
        await expect(page.locator(".editor-tab.selected")).toHaveText(name);
      }
      await expect.poll(async()=>shellDigest((await fs.readFile(file,"utf8")).replaceAll("\r\n","\n"))).toBe(expected);
      await expect.poll(async()=>{
        const newer=await revision();
        return newer.sequence>old.sequence && (!proof.patched || newer.version>old.version) && !newer.codes.includes(f.code);
      }).toBe(true);
      await expect(specific).toHaveCount(0);
      const newer=await revision();
      checked[f.code]={bad:shellDigest(f.bad),after:expected,keyboard:!!proof.patched,version:newer.version,beforeSequence:old.sequence,afterSequence:newer.sequence};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if(executablePath) await recordShellSyntax("shell-syntax-ui",base,{version:await app.evaluate(({app})=>app.getVersion()),checked});
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
