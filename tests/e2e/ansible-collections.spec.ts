import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {isMap,isSeq,LineCounter,parse,parseDocument,stringify} from "yaml";
import {ansibleCode,ansibleExample,qualifiedModule,type AnsibleRule} from "../../src/shared/ansible";
import catalog from "../../src/shared/ansible-collection-modules.json" with {type:"json"};
import platform from "../../src/shared/ansible-platform-modules.json" with {type:"json"};
import nested from "../../src/shared/ansible-nested-modules.json" with {type:"json"};
import inputs from "../../scripts/diagnostics/ansible-collection-inputs.json" with {type:"json"};
import platformInputs from "../../scripts/diagnostics/ansible-platform-inputs.json" with {type:"json"};
import nestedInputs from "../../scripts/diagnostics/ansible-nested-inputs.json" with {type:"json"};

const datasets=[
  {name:"collections",catalog,inputs},
  {name:"platform",catalog:platform,inputs:platformInputs},
  {name:"nested",catalog:nested,inputs:nestedInputs},
];
type Case={id:string;module:string;rule:AnsibleRule};
const comment="# Preserve this deployment note\n";
const play=(batch:Case[],corrected:Set<string>)=>[{
  hosts:"localhost",gather_facts:false,
  tasks:batch.map(c=>({name:c.id,[qualifiedModule(c.module)]:corrected.has(c.id)?c.rule.after:c.rule.before}))
}];

for(const dataset of datasets)for(const locale of ["ru","en"] as const)test("Ansible "+dataset.name+" show explanations and apply corrections "+locale,async()=>{
  test.setTimeout(720000);
  const cases=Object.entries(dataset.catalog).flatMap(([module,spec])=>
    (spec.rules as AnsibleRule[]).map(rule=>({id:ansibleCode(module,rule),module,rule})));
  const base=await fs.mkdtemp(path.resolve(".sreda/ansible-"+dataset.name+"-ui-"));
  const root=path.join(base,"проект"),profile=path.join(base,"settings");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const file=path.join(root,"rollout.yml"),env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  await Promise.all([fs.writeFile(file,comment),fs.writeFile(path.join(root,"main.py"),"print(1)\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}))]);
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const checked:string[]=[],keyboard:string[]=[];
  const ru=locale==="ru";
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const tree=page.locator(".tree-item").getByText("rollout.yml",{exact:true});
    const close=page.locator(".editor-tab.selected .tab-close");
    const rows=page.locator(".problems-list > div").filter({hasText:/ansible\.(?:builtin|posix|windows)\.|community\.(?:general|docker)\.|kubernetes\.core\./});
    const taskLocations=new Map<string,RegExp>();
    const openRevision=async(batch:Case[],fixed:Set<string>)=>{
      if(await close.count())await close.click();
      const text=comment+stringify(play(batch,fixed));
      const positions=new LineCounter();
      const tasks=parseDocument(text,{lineCounter:positions}).getIn([0,"tasks"],true);
      taskLocations.clear();
      if(isSeq(tasks))for(const task of tasks.items){
        if(!isMap(task) || !task.range)continue;
        const first=positions.linePos(task.range[0]).line;
        const last=positions.linePos(task.range[1]-1).line;
        const lines=Array.from({length:last-first+1},(_,index)=>first+index);
        taskLocations.set(String(task.get("name")),new RegExp("^rollout\\.yml:(?:"+lines.join("|")+")$"));
      }
      await fs.writeFile(file,text);
      await tree.click();
      await expect(page.locator(".editor-tab.selected")).toContainText("rollout.yml");
    };
    const sample=(c:Case)=>ansibleExample({source:"Ansible",message:"",code:c.id,
      reference:{provider:"ansible-core",code:c.id,url:"",summary:""}},locale)!;
    const rowFor=(c:Case)=>rows.filter({has:page.getByText(sample(c).explanation,{exact:true})}).filter({
      has:page.locator(".problem-location",{hasText:taskLocations.get(c.id)!})
    });
    await tree.click();
    await page.locator(".panel-tabs > button").filter({hasText:ru?"Проблемы":"Problems"}).click();
    for(let offset=0;offset<cases.length;offset+=12){
      const batch=cases.slice(offset,offset+12),fixed=new Set<string>();
      await openRevision(batch,fixed);
      for(const c of batch)await test.step(c.id,async()=>{
        const row=rowFor(c),example=sample(c);
        await expect(row).toHaveCount(1);
        await expect(row.getByRole("button",{name:ru?/Официальная документация/:/Official documentation/})).toHaveCount(1);
        const details=row.locator("details").filter({hasText:ru?"Пример исправления":"Correction example"});
        await expect(details.locator("pre").first()).toHaveText(example.before);
        await expect(details.locator("pre").last()).toHaveText(example.after);
        if(["choice","bool","list-choice"].includes(c.rule.kind)){
          await row.locator(".problem-row").click();await editor.focus();
          await page.keyboard.press("Alt+Enter");
          const dialog=page.getByRole("dialog");
          let owner=c.rule.after;
          for(const part of c.rule.scope??[]){
            const child=owner[part];
            owner=(Array.isArray(child)?child.at(-1):child) as Record<string,unknown>;
          }
          const key=c.rule.keys[0],raw=owner[key],value=Array.isArray(raw)?raw.at(-1):raw;
          const title=(ru?"Установить ":"Set ")+key+" = ";
          const action=dialog.getByRole("button",{name:title+String(value),exact:true})
            .or(dialog.getByRole("button",{name:title+JSON.stringify(value),exact:true}));
          await expect(action).toBeVisible();
          await action.focus();await page.keyboard.press("Enter");
          await expect(dialog).toHaveCount(0);
          await expect(row).toHaveCount(0);
          fixed.add(c.id);keyboard.push(c.id);
        }
      });
      if(fixed.size){
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async()=>parse(await fs.readFile(file,"utf8"))).toEqual(play(batch,fixed));
        expect(await fs.readFile(file,"utf8")).toContain(comment.trim());
      }
      const witness=cases[(offset+12)%cases.length];
      await openRevision([...batch,witness],new Set(batch.map(c=>c.id)));
      await expect(rowFor(witness)).toHaveCount(1);
      for(const c of batch)await expect(rowFor(c)).toHaveCount(0);
      checked.push(...batch.map(c=>c.id));
    }
    if(exe){
      const hashes=Object.fromEntries(await Promise.all(dataset.inputs.map(async p=>[p,createHash("sha256").update(await fs.readFile(p)).digest("hex")])));
      const result={locale,version:await app.evaluate(({app})=>app.getVersion()),hashes,checked,keyboard};
      const receipt=path.join(base,"receipt.json"),destination=path.resolve(".sreda/diagnostic-audit");
      await fs.writeFile(receipt,JSON.stringify(result,null,2));
      await fs.mkdir(destination,{recursive:true});
      await fs.rename(receipt,path.join(destination,"ansible-"+dataset.name+"-"+locale+".json"));
    }
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
