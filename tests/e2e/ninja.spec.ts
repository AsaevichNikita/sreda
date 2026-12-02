import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import rules from "../../src/shared/ninja-rules.json" with { type: "json" };
import { ninjaCases, writeNinjaCase, hash, recordNinja } from "../../scripts/diagnostics/ninja-fixtures";

test("Run follows the default Ninja edge and the selected explicit executable", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/ninja-run-")), root = path.join(base,"imported");
  await fs.mkdir(root);
  const suffix = process.platform === "win32" ? ".exe" : "";
  const [main,other] = ["lab","utility"].map(name => name+suffix);
  await fs.writeFile(path.join(root,"main.cpp"), '#include <cstdio>\nint main(){std::puts("lab result = 30");}\n');
  await fs.writeFile(path.join(root,"utility.cpp"), '#include <cstdio>\nint main(){std::puts("selected utility");}\n');
  await fs.writeFile(path.join(root,"build.ninja"), [
    "rule link","  command = clang++ $in -o $out","build "+other+": link utility.cpp",
    "build "+main+": link main.cpp","default "+main,"",
  ].join("\n"));
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), target=page.getByRole("combobox",{name:"Цель сборки"});
    await expect(target.locator("option:checked")).toHaveText("По умолчанию (Ninja)");
    const run=page.getByRole("button",{name:"Запустить",exact:true}), log=page.locator(".output-log");
    await run.click();
    await expect(log).toContainText(/lab result = 30\s+\[exit 0\]/);
    await target.selectOption(other);
    await run.click();
    await expect(log).toContainText(/selected utility\s+\[exit 0\]/);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});

test("imported Ninja project explains manifest and dyndep diagnostics and rebuilds each repaired graph", async () => {
  test.setTimeout(300000);
  const base = await fs.mkdtemp(path.resolve(".sreda/ninja-ui-")), root = path.join(base,"project");
  await writeNinjaCase(root,"rules/targets.ninja","build result: phony\n");
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), build=page.getByRole("button",{name:/^Собрать \(/});
    const problems=page.locator(".panel-tabs > button").filter({hasText:"Проблемы"});
    const output=page.getByRole("button",{name:"Сборка и запуск",exact:true}), log=page.locator(".output-log");
    const checked: Record<string,{before:string;after:string;line:number|null;keyboard:boolean}> = {};
    const compile = async (success:boolean) => {
      await output.click();
      await page.getByRole("button",{name:"Очистить",exact:true}).click();
      await expect(log).not.toContainText("[exit");
      await build.click();
      // Build can switch to Problems before it has emitted its final exit code.
      if (!success) await expect(page.locator(".problems-list .problem-row").first()).toBeVisible();
      await expect(build).toBeEnabled();
      await output.click();
      await expect(log).toContainText(success ? /\[exit 0\]/ : /\[exit [1-9]\d*\]/);
      await problems.click();
    };
    for (const f of ninjaCases) await test.step(f.id,async()=>{
      await writeNinjaCase(root,f.file,f.before);
      await compile(false);
      const row=page.locator(".problems-list > div").filter({has:page.getByText(rules[f.code].ru,{exact:true})});
      await expect(row).toHaveCount(1);
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      let line: number|null = null;
      if (f.line !== null) {
        const location = (await row.locator(".problem-row").innerText()).match(/(?:targets\.ninja|app\.dd):(\d+)/);
        expect(location).toBeTruthy();
        line=Number(location![1]);
        expect(line).toBe(f.line);
        await row.locator(".problem-row").click();
        await expect(page.locator(".editor-tab.selected")).toHaveText(path.basename(f.file));
        await expect(page.locator(".statusbar")).toContainText("Ln "+line+",");
      }
      if (f.keyboard) {
        await page.getByRole("textbox",{name:"Code editor"}).focus();
        await page.keyboard.press("Alt+Enter");
        const dialog=page.getByRole("dialog");
        await expect(dialog.locator("button:has(svg.lucide-wrench)").first()).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async()=>(await fs.readFile(path.join(root,f.file),"utf8")).replaceAll("\r\n","\n")).toBe(f.after);
      }
      if (line !== null) await page.locator(".editor-tab.selected .tab-close").click();
      if (!f.keyboard) await fs.writeFile(path.join(root,f.file),f.after);
      await compile(true);
      await expect(page.locator(".problems-list .problem-row")).toHaveCount(0);
      const saved = (await fs.readFile(path.join(root,f.file),"utf8")).replaceAll("\r\n","\n");
      checked[f.id]={before:hash(f.before),after:hash(saved),line,keyboard:f.keyboard};
    });
    if (executablePath) await recordNinja("ninja-ui",{version:await app.evaluate(({app})=>app.getVersion()),checked},base);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
