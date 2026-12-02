import { expect, test, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { stdioSuite } from "../../scripts/diagnostics/stdio-fixtures";

test("Run honors the imported format warning policy and explains warnings promoted to errors",async ()=>{
  const base = await fs.mkdtemp(path.resolve(".sreda/format-flags-")), root = path.join(base,"console");
  await fs.mkdir(root);
  const src = path.join(root,"lab.c"), flags = path.join(root,"compile_flags.txt");
  const program = (format:string)=>'#include <stdio.h>\nint main(void){ printf("'+format+'\\n",42); }\n';
  await fs.writeFile(src,program("%+ d"));
  await fs.writeFile(flags,"-std=c17\n-Werror=format\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath, args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow(), run = page.getByRole("button",{name:"Запустить",exact:true});
    await page.evaluate(()=>{
      (window as any).formatWarnings = null;
      window.sreda.onEvent(event=>{
        if (event.type === "lsp" && event.server === "clangd" && event.method === "textDocument/publishDiagnostics" &&
            event.params.uri.endsWith("/lab.c") && typeof event.params.version === "number")
          (window as any).formatWarnings = event.params.diagnostics.map((d:any)=>[d.code,d.severity]);
      });
    });
    await expect(run).toBeEnabled();
    await run.click();
    const explanation = stdioSuite("c").examples.find(s=>s.id==="ignored-space")!.ru;
    const row = page.locator(".problems-list > div").filter({has:page.getByText(explanation,{exact:true})}).first();
    await expect(row).toBeVisible({timeout:20000});
    await expect(page.locator(".editor-tab")).toHaveCount(0);
    await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
    await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("1");
    await row.locator(".problem-row").click();
    await expect.poll(()=>page.evaluate(()=>(window as any).formatWarnings)).toContainEqual(["-Wformat",1]);
    await page.locator(".editor-tab.selected .tab-close").click();
    await fs.writeFile(src,program("%+d"));
    await run.click();
    const log = page.locator(".output-log");
    await expect(log).toContainText(/\n\+42\s+\[exit 0\]\s*$/,{timeout:20000});
    await fs.writeFile(flags,"-std=c17\n-Werror=format\n-Wno-format\n");
    await fs.writeFile(src,program("second %+ d"));
    await run.click();
    await expect(log).toContainText(/\nsecond \+42\s+\[exit 0\]\s*$/,{timeout:20000});
    await page.getByRole("button",{name:/^Проблемы/}).click();
    await expect(row).toHaveCount(0);
    await page.evaluate(()=>{(window as any).formatWarnings = null;});
    await page.locator(".tree-item").getByText("lab.c",{exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>(window as any).formatWarnings)).toEqual([]);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
