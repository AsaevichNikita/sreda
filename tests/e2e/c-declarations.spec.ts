import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { cDeclarationSuite as suite } from "../../scripts/diagnostics/c-declaration-fixtures";
import { checkExampleUi } from "./native-example-ui";

test("C17 generic selection, alignment and atomics in the editor",()=>checkExampleUi(suite));

test("Run explains C17 declaration errors in unopened C headers without a build manifest",async()=>{
  test.setTimeout(180000);
  const base=await fs.mkdtemp(path.resolve(".sreda/c-declarations-build-")), root=path.join(base,"C lab");
  await fs.mkdir(root);
  await fs.writeFile(path.join(root,"compile_flags.txt"),["-std=c17","-pedantic-errors",...suite.compilerFlags!,""].join("\n"));
  const header=path.join(root,"declarations.h"), main=path.join(root,"main.c");
  await fs.writeFile(header,"#pragma once\n");
  await fs.writeFile(main,"int main(void) { return 0; }\n");
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  const digest=(value:Buffer)=>createHash("sha256").update(value).digest("hex"), verified:Record<string,object>={};
  try {
    const page=await app.firstWindow(),run=page.getByRole("button",{name:"Запустить",exact:true});
    const problems=page.getByRole("button",{name:/^Проблемы/});
    for (const sample of suite.examples) await test.step(sample.id,async()=>{
      const output="compiled-"+sample.id;
      await fs.writeFile(main,'#include "declarations.h"\n#include <stdio.h>\nint main(void){ if (!check()) return 1; puts("'+output+'"); return 0; }\n');
      await fs.writeFile(header,"#pragma once\n"+sample.before+"\n");
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      const before=digest(await fs.readFile(header));
      await run.click();
      const row=page.locator(".problems-list > div").filter({has:page.getByText(sample.ru,{exact:true})}).first();
      await expect(row).toBeVisible({timeout:20000});
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await fs.writeFile(header,"#pragma once\n"+sample.after+"\n");
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\n"+output+"\\s+\\[exit 0\\]\\s*$"),{timeout:20000});
      await problems.click();
      await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      verified[sample.id]={before,after:digest(await fs.readFile(header)),output};
    });
    if(executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const inputs=Object.fromEntries(await Promise.all(suite.inputs.map(async f=>[f,digest(await fs.readFile(f))])));
      const audit=path.resolve(".sreda/diagnostic-audit"), temp=path.join(base,"receipt.json");
      await fs.mkdir(audit,{recursive:true});
      await fs.writeFile(temp,JSON.stringify({version,inputs,verified},null,2)+"\n");
      await fs.rename(temp,path.join(audit,suite.name+"-build.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
