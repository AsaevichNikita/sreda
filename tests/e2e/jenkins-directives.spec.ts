import {expect,test,_electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {jenkinsRules} from "../../src/shared/jenkins-rules";
import {jenkinsDirectiveCases} from "../../scripts/diagnostics/jenkins-directive-cases";
import inputs from "../../scripts/diagnostics/jenkins-directive-inputs.json" with {type:"json"};

for(const locale of ["ru","en"] as const)test("Declarative Pipeline diagnostics and quick fixes · "+locale,async()=>{
  test.setTimeout(180000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/jenkins-directives-ui-"));
  const root=path.join(dir,"project"),profile=path.join(dir,"profile"),file=path.join(root,"Jenkinsfile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  await Promise.all([fs.writeFile(file,"// Pipeline fixture\n"),
    fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}))]);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE,ru=locale==="ru";
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const checked:string[]=[], keyboard:string[]=[];
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.locator(".tree-item").getByText("Jenkinsfile",{exact:true}).click();
    await page.locator(".panel-tabs > button").filter({hasText:ru?"Проблемы":"Problems"}).click();
    const rows=page.locator(".problems-list > div");
    const enter=async(text:string)=>{
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText("// Pipeline fixture\n"+text);
    };
    for(const c of jenkinsDirectiveCases)await test.step(c.code,async()=>{
      const help=jenkinsRules.get(c.code)!;
      const row=rows.filter({has:page.getByText(help[locale],{exact:true})});
      await enter(c.before);
      await expect(row).toHaveCount(1);
      await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toHaveCount(1);
      if(c.fix){
        await row.locator(".problem-row").click();
        await editor.focus();
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog");
        const action=dialog.getByRole("button",{name:c.fix[locale],exact:true});
        await expect(action).toHaveCount(1);
        await action.focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(()=>fs.readFile(file,"utf8")).toBe("// Pipeline fixture\n"+c.after);
        await expect(row).toHaveCount(0);
        keyboard.push(c.code);
      }
      await enter(c.after.replace(/\bpipeline\s*\{/,"$&\n options {}\n"));
      await expect(rows.locator(".problem-row").filter({hasText:"Empty options block"})).toHaveCount(1);
      await expect(row).toHaveCount(0);
      checked.push(c.code);
    });
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
        [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
      const receipt=path.join(dir,"receipt.json"),destination=path.resolve(".sreda/diagnostic-audit");
      await fs.writeFile(receipt,JSON.stringify({locale,version:await app.evaluate(({app})=>app.getVersion()),
        inputs:hashes,checked,keyboard},null,2));
      await fs.mkdir(destination,{recursive:true});
      await fs.rename(receipt,path.join(destination,"jenkins-directives-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(window=>window.destroy())).catch(()=>{});
    await app.close();
  }
});
