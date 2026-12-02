import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Run uses GNU Make's included default goal and a separate object link, with an explicit target still selectable", async()=>{
  const base = await fs.mkdtemp(path.resolve(".sreda/make-run-")), root = path.join(base,"imported");
  await fs.mkdir(path.join(root,"mk"),{recursive:true});
  await fs.mkdir(path.join(root,"out"));
  const binary = "out/result"+(process.platform === "win32"?".exe":"");
  await fs.writeFile(path.join(root,"main.c"),'#include <stdio.h>\nint main(void){puts("lab result = 30");return 0;}\n');
  await fs.writeFile(path.join(root,"Makefile"),"utility: ;@$(info explicit utility)\ninclude mk/lab.mk\n");
  await fs.writeFile(path.join(root,"mk/lab.mk"),".DEFAULT_GOAL := lab\nlab: "+binary+"\n"+binary+
    ": main.o\n\t$(CC) main.o -o "+binary+"\nmain.o: main.c\n\t$(CC) -c main.c -o main.o\n");
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), target=page.getByRole("combobox",{name:"Цель сборки"});
    await expect(target.locator("option:checked")).toHaveText(/По умолчанию \(Make\).*lab/);
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    const log=page.locator(".output-log");
    await expect(log).toContainText(/lab result = 30\s+\[exit 0\]/);
    await expect(log).not.toContainText("explicit utility");
    await target.selectOption("utility");
    await page.getByRole("button",{name:/^Собрать \(/}).click();
    await expect(log).toContainText(/explicit utility[\s\S]*\[exit 0\]\s*$/);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
