import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import examples from "../../src/shared/cpp-runtime-examples.json" with {type:"json"};
import inputs from "../../scripts/diagnostics/cpp-runtime-inputs.json" with {type:"json"};

const sha=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
// Monaco indents multi-line typing. All example literals are confined to one line.
const sourceLines=(s:string)=>s.replaceAll("\r\n","\n").split("\n").map(row=>row.trim()).join("\n");
for (const locale of ["ru","en"] as const) test("explain uncaught C++ exceptions and run fixes in "+locale,async()=>{
  test.setTimeout(240000);
  const base=await fs.mkdtemp(path.resolve(".sreda/exception-ui-")),root=path.join(base,"лабораторная"),settings=path.join(base,"settings");
  await fs.mkdir(root);
  await fs.mkdir(settings);
  await fs.writeFile(path.join(settings,"settings.json"),JSON.stringify({locale}));
  const file=path.join(root,"main.cpp");
  await fs.writeFile(file,"int main() {}\n");
  await fs.writeFile(path.join(root,"compile_flags.txt"),"-std=c++20\n");
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:settings};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],env,cwd:executablePath?path.dirname(executablePath):process.cwd()});
  const verified:Record<string,object>={};
  try {
    const page=await app.firstWindow(),run=page.getByRole("button",{name:locale==="ru"?"Запустить":"Run",exact:true});
    await page.evaluate(()=>{
      const exits:any[]=[];
      (window as any).runtimeExits=exits;
      window.sreda.onEvent(e=>{if(e.type==="runExit") exits.push({code:e.code,signal:e.signal});});
    });
    for (const [index,sample] of examples.entries()) await test.step(sample.id,async()=>{
      const source=(body:string)=>"#include <"+sample.headers+">\n#include <cstdio>\nbool check() {\n"+
        body.split("\n").map(l=>"  "+l).join("\n")+'\n}\nint main(){ if(!check()) return 1; std::puts("ok-'+sample.id+'"); }\n';
      const broken=source(sample.before),fixed=source(sample.after);
      await fs.writeFile(file,broken);
      await run.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(sample[locale],{exact:true})});
      await expect(row).toHaveCount(1);
      await expect(row).toBeVisible();
      await expect(row.getByText("std::"+sample.type,{exact:true})).toBeVisible();
      await expect(row.getByRole("button",{name:/Официальная документация|Official documentation/i})).toBeVisible();
      const raw=await row.locator(".problem-row div span").innerText();
      const details=row.locator("details");
      if(await details.getAttribute("open")===null) await details.locator("summary").click();
      await expect(details.locator("pre").first()).toHaveText(sample.before);
      await expect(details.locator("pre").last()).toHaveText(sample.after);
      await expect.poll(()=>page.evaluate(()=>(window as any).runtimeExits.length)).toBe(2*index+1);
      const failed=await page.evaluate(()=>(window as any).runtimeExits.at(-1));
      expect(failed.code!==null ? failed.code!==0 : failed.signal==="SIGABRT").toBe(true);
      await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
      await expect(page.locator(".editor-tab.selected")).toHaveText("main.cpp");
      await expect(page.locator(".monaco-editor .view-lines")).toContainText("ok-"+sample.id);
      const editor=page.getByRole("textbox",{name:"Code editor"});
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText(fixed);
      await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(async()=>sourceLines(await fs.readFile(file,"utf8"))).toBe(sourceLines(fixed));
      const saved=await fs.readFile(file,"utf8");
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\nok-"+sample.id+"\\s+\\[exit 0\\]\\s*$"));
      await page.getByRole("button",{name:locale==="ru"?/^Проблемы/:/^Problems/}).click();
      await expect(row).toHaveCount(0);
      verified[sample.id]={before:sha(broken),afterLines:sha(sourceLines(saved)),saved:sha(saved),raw,failed,exit:0,output:"ok-"+sample.id};
      await page.locator(".editor-tab.selected .tab-close").click();
      await expect(page.locator(".editor-tab")).toHaveCount(0);
    });
    if(executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const files=Object.fromEntries(await Promise.all(inputs.map(async file=>[file,sha(await fs.readFile(file))])));
      const temp=path.join(base,"receipt.json"),audit=path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      await fs.writeFile(temp,JSON.stringify({version,locale,files,verified},null,2)+"\n");
      await fs.rename(temp,path.join(audit,"cpp-runtime-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
