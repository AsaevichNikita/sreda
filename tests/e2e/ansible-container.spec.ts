import {expect,test,_electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {isMap,isSeq,LineCounter,parse,parseDocument,stringify} from "yaml";
import {ansibleExample} from "../../src/shared/ansible";
import {containerCases,containerCode,dockerContainerModule,dockerFixtureArgs} from "../../src/shared/ansible-container";
import inputs from "../../scripts/diagnostics/ansible-container-inputs.json" with {type:"json"};

const ids=Object.keys(containerCases);
const note="# Keep the rollout comment";
const play=(rules:string[],fixed:Set<string>)=>[{
  hosts:"localhost",gather_facts:false,tasks:rules.map(rule=>({
    name:rule,[dockerContainerModule]:{
      name:"demo",image:"nginx:alpine",...dockerFixtureArgs(rule,fixed.has(rule)),
    },
  })),
}];

for (const locale of ["ru","en"] as const) test("Docker container Ansible checks and Alt+Enter · "+locale,async()=>{
  test.setTimeout(180000);
  const dir=await fs.mkdtemp(path.resolve(".sreda/ansible-container-ui-"));
  const root=path.join(dir,"проект"),profile=path.join(dir,"profile"),file=path.join(root,"rollout.yml");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  await Promise.all([fs.writeFile(file,note+"\n"),fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}))]);
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const checked:string[]=[],keyboard:string[]=[],ru=locale==="ru";
  try {
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const tree=page.locator(".tree-item").getByText("rollout.yml",{exact:true}),close=page.locator(".editor-tab.selected .tab-close");
    const rows=page.locator(".problems-list > div").filter({hasText:dockerContainerModule});
    const locations=new Map<string,RegExp>();
    const example=(rule:string)=>ansibleExample({source:"Ansible",message:"",code:containerCode(rule),
      reference:{provider:"ansible-core",code:containerCode(rule),url:"",summary:""}},locale)!;
    const problem=(rule:string)=>rows.filter({has:page.getByText(example(rule).explanation,{exact:true})})
      .filter({has:page.locator(".problem-location",{hasText:locations.get(rule)!})});
    const open=async(rules:string[],fixed:Set<string>)=>{
      if (await close.count()) await close.click();
      const text=note+"\n"+stringify(play(rules,fixed),{version:"1.1"})
        .replace(/^(\s+DEBUG: (?:false|"false"))$/m,"$1 # keep flag");
      const counter=new LineCounter(),tasks=parseDocument(text,{lineCounter:counter}).getIn([0,"tasks"],true);
      locations.clear();
      if (isSeq(tasks)) for (const task of tasks.items) {
        if (!isMap(task) || !task.range) continue;
        const first=counter.linePos(task.range[0]).line,last=counter.linePos(task.range[1]-1).line;
        const range=Array.from({length:last-first+1},(_,i)=>first+i);
        locations.set(String(task.get("name")),new RegExp("^rollout\\.yml:(?:"+range.join("|")+")$"));
      }
      await fs.writeFile(file,text);
      await tree.click();
      await expect(page.locator(".editor-tab.selected")).toContainText("rollout.yml");
    };
    await tree.click();
    await page.locator(".panel-tabs > button").filter({hasText:ru?"Проблемы":"Problems"}).click();
    for (let offset=0;offset<ids.length;offset+=8) {
      const batch=ids.slice(offset,offset+8),fixed=new Set<string>();
      await open(batch,fixed);
      for (const rule of batch) await test.step(rule,async()=>{
        const row=problem(rule),sample=example(rule);
        await expect(row).toHaveCount(1);
        await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toHaveCount(1);
        const details=row.locator("details").filter({hasText:ru?"Пример исправления":"Correction example"});
        await expect(details.locator("pre").first()).toHaveText(sample.before);
        await expect(details.locator("pre").last()).toHaveText(sample.after);
        if (!containerCases[rule].keyboard) return;
        await row.locator(".problem-row").click();
        await editor.focus();
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog"),action=dialog.getByRole("button",{name:ru?/^(Заменить на |Удалить )/:/^(Replace with |Remove )/});
        await expect(action).toHaveCount(1);
        await action.focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        await expect(row).toHaveCount(0);
        keyboard.push(rule);
        fixed.add(rule);
      });
      if (fixed.size) {
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async()=>parse(await fs.readFile(file,"utf8"))).toEqual(parse(stringify(play(batch,fixed),{version:"1.1"})));
        const saved=await fs.readFile(file,"utf8");
        expect(saved).toContain(note);
        if (fixed.has("env-string")) expect(saved).toContain('DEBUG: "false" # keep flag');
      }
      const witness=ids[(offset+8)%ids.length];
      await open([...batch,witness],new Set(batch));
      await expect(problem(witness)).toHaveCount(1);
      for (const rule of batch) await expect(problem(rule)).toHaveCount(0);
      checked.push(...batch);
    }
    if (exe) {
      const hashes=Object.fromEntries(await Promise.all(inputs.map(async file=>
        [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
      const receipt=path.join(dir,"receipt.json"),destination=path.resolve(".sreda/diagnostic-audit");
      await fs.writeFile(receipt,JSON.stringify({locale,version:await app.evaluate(({app})=>app.getVersion()),
        hashes,checked,keyboard},null,2));
      await fs.mkdir(destination,{recursive:true});
      await fs.rename(receipt,path.join(destination,"ansible-container-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(window=>window.destroy())).catch(()=>{});
    await app.close();
  }
});
