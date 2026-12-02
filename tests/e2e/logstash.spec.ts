import {expect,test,_electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {logstashHelp} from "../../src/shared/logstash-rules";
import {logstashCases} from "../../scripts/diagnostics/logstash-fixtures";
import inputs from "../../scripts/diagnostics/logstash-inputs.json" with {type:"json"};

const note="# Keep the pipeline comment\n";
const witness="input { stdin { id => [\"first\", \"second\"] } }\n";
const syntax=logstashCases.filter(c=>!c.code.includes("/")),plugins=logstashCases.filter(c=>c.code.includes("/"));
const batches=[...syntax.map(c=>[c]),...Array.from({length:Math.ceil(plugins.length/12)},(_,i)=>plugins.slice(i*12,i*12+12))];

for(const locale of ["ru","en"] as const)test("Logstash pipeline diagnostics and fixes · "+locale,async()=>{
  test.setTimeout(480000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/logstash-ui-"));
  const root=path.join(dir,"project"),profile=path.join(dir,"profile"),file=path.join(root,"events.conf");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  await Promise.all([fs.writeFile(file,"input { stdin {} }\n"),
    fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}))]);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE,ru=locale==="ru";
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const checked:string[]=[],keyboard:string[]=[];
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const treeFile=page.locator(".tree-item").getByText("events.conf",{exact:true});
    const close=page.locator(".editor-tab.selected .tab-close");
    await treeFile.click();
    await page.locator(".panel-tabs > button").filter({hasText:ru?"Проблемы":"Problems"}).click();
    const rows=page.locator(".problems-list > div");
    const enter=async(text:string)=>{
      await close.click();
      await fs.writeFile(file,text);
      await treeFile.click();
    };
    for(const batch of batches){
      const fixes=new Set<string>();
      const document=()=>note+batch.map(c=>fixes.has(c.code)?c.after:c.before).join("");
      await enter(document());
      const find=(code:string,min:number,max:number)=>rows
        .filter({has:page.getByText(logstashHelp(code,locale)!.explanation,{exact:true})})
        .filter({has:page.locator(".problem-location",{hasText:new RegExp("^events\\.conf:(?:"+
          Array.from({length:max-min+1},(_,i)=>i+min).join("|")+")$")})});
      let first=2;
      for(const c of batch){
        const lines=(fixes.has(c.code)?c.after:c.before).split("\n").length;
        await test.step(c.code,async()=>{
          const row=find(c.code,first,first+lines-1);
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
            await expect(row).toHaveCount(0);
            fixes.add(c.code);
            keyboard.push(c.code);
          }
        });
        first+=(fixes.has(c.code)?c.after:c.before).split("\n").length-1;
      }
      if(fixes.size){
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(()=>fs.readFile(file,"utf8")).toBe(document());
      }
      const corrected=note+batch.map(c=>c.after).join("");
      await enter(corrected+witness);
      const witnessLine=corrected.split("\n").length;
      await expect(find("string/input/stdin/id",witnessLine,witnessLine)).toHaveCount(1);
      let line=2;
      for(const c of batch){
        const last=line+c.after.split("\n").length-2;
        await expect(find(c.code,line,last)).toHaveCount(0);
        line=last+1;
        checked.push(c.code);
      }
    }
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
        [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
      const receipt=path.join(dir,"receipt.json"),destination=path.resolve(".sreda/diagnostic-audit");
      await fs.writeFile(receipt,JSON.stringify({locale,version:await app.evaluate(({app})=>app.getVersion()),
        hashes,checked,keyboard},null,2));
      await fs.mkdir(destination,{recursive:true});
      await fs.rename(receipt,path.join(destination,"logstash-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(window=>window.destroy())).catch(()=>{});
    await app.close();
  }
});
