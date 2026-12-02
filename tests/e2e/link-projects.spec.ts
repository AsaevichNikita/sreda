import { test, expect, _electron as electron } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { linkerRules, type LinkerCode } from "../../src/shared/linker-diagnostics";
import { configFile, linkCases, projectFiles } from "../../scripts/diagnostics/link-project-cases";
import inputs from "../../scripts/diagnostics/link-proof-inputs.json" with { type: "json" };

test("imported CMake targets explain real linker failures and run after repair", async () => {
  test.setTimeout(300000);
  const base = await fs.mkdtemp(path.resolve(".sreda/link-ui-"));
  const root = path.join(base, "учебный проект");
  await fs.mkdir(path.join(root, "cmake"), {recursive:true});
  async function write(files: Record<string,string>) {
    for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(root, name), text);
  }
  await write(projectFiles);
  const env = { ...process.env, SREDA_WORKSPACE:root, SREDA_USER_DATA:path.join(base,"settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args:executablePath ? [] : ["."],
    cwd:executablePath ? path.dirname(executablePath) : process.cwd(), env });
  const checked: string[] = [], keyboard: string[] = [];
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button", {name:"Запустить",exact:true});
    const problems = page.getByRole("button", {name:/^Проблемы/});
    await expect(page.getByRole("combobox", {name:"Цель сборки"})).toHaveValue("app", {timeout:30000});
    for (const c of linkCases) {
      if (c.pe && process.platform !== "win32") continue;
      await test.step(c.id, async () => {
        await write({ ...projectFiles, ...c.broken });
        await run.click();
        const rule = linkerRules[c.code as LinkerCode];
        const row = page.locator(".problems-list > div").filter({has:page.getByText(rule.title[0],{exact:true})});
        await expect(row).toHaveCount(1, {timeout:20000});
        await expect(row).toContainText(rule.advice[0]);
        await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
        if (c.sourceLine) await expect(row).toContainText(c.sourceLine);
        if (c.id === "misspelled-local-library") {
          await row.locator(".problem-row").click();
          await expect(page.locator(".editor-tab.selected")).toHaveText("libraries.cmake");
          const repair = async () => {
            await page.keyboard.press("Alt+Enter");
            const dialog = page.getByRole("dialog");
            const action = dialog.getByRole("button",{name:"Подключить цель «mathkit»",exact:true});
            await expect(action).toBeFocused();
            await expect(action.locator(".fix-preview")).toHaveText('"mathkit" # chosen by this application');
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveCount(0);
          };
          await repair();
          await page.keyboard.press("ControlOrMeta+Z");
          await expect(page.locator(".view-lines")).toContainText('"mathkti"');
          await repair();
          await page.keyboard.press("ControlOrMeta+S");
          await expect.poll(() => fs.readFile(path.join(root,configFile),"utf8")).toBe(c.repaired![configFile]);
          await page.locator(".editor-tab.selected .tab-close").click();
          keyboard.push(c.id);
        } else await write({ ...projectFiles, ...c.repaired });
        await run.click();
        await expect(page.locator(".output-log")).toContainText(/\nlinked-42\s+\[exit 0\]\s*$/, {timeout:30000});
        await problems.click();
        await expect(row).toHaveCount(0);
        await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
        checked.push(c.id);
      });
    }
    if (executablePath) {
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async file =>
        [file,createHash("sha256").update(await fs.readFile(file)).digest("hex")])));
      const version = await app.evaluate(({app})=>app.getVersion());
      const temp = path.join(base,"ui.json");
      await fs.writeFile(temp,JSON.stringify({version,inputs:hashes,checked,keyboard},null,2));
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      await fs.rename(temp,path.join(audit,"link-projects-ui.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
