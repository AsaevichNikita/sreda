import { test, expect, _electron as electron } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import cases from "../../scripts/diagnostics/cmake-find-cases.json" with {type:"json"};
import inputs from "../../scripts/diagnostics/cmake-find-inputs.json" with {type:"json"};
import findRules from "../../src/shared/cmake-find-rules.json" with {type:"json"};
import importRules from "../../src/shared/cmake-import-rules.json" with {type:"json"};
import { prepareFindWorkspace, writeFindExample } from "../../scripts/diagnostics/cmake-find-fixtures";

const guides = {...findRules,...importRules};
const digest = (text:string|Buffer) => createHash("sha256").update(text).digest("hex");

for (const locale of ["ru","en"] as const) test("navigate to the package call in a nested CMake project, " + locale, async () => {
  test.setTimeout(180000);
  const base = await fs.mkdtemp(path.resolve(".sreda/cmake-find-ui-"));
  const root = path.join(base,"external project"), settings = path.join(base,"settings");
  await prepareFindWorkspace(root);
  await fs.mkdir(settings);
  await fs.writeFile(path.join(settings,"settings.json"),JSON.stringify({locale}));
  const examples = Object.entries(cases);
  await writeFindExample(root,examples[0][1]);
  const env = {...process.env,SREDA_USER_DATA:settings,SREDA_WORKSPACE:root};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  const revisions:Record<string,object> = {};
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button",{name:locale === "ru" ? "Запустить" : "Run",exact:true});
    const problems = page.getByRole("button",{name:locale === "ru" ? /^Проблемы/ : /^Problems/});
    for (const [id,fixture] of examples) await test.step(id,async () => {
      if (id !== examples[0][0]) {
        await writeFindExample(root,fixture);
        await run.click();
      }
      const guide = guides[fixture.code as keyof typeof guides], filename = path.join(root,fixture.editFile);
      const row = page.locator(".problems-list > div").filter({has:page.getByText(guide[locale],{exact:true})}).first();
      await expect(row).toBeVisible({timeout:30000});
      await expect(row).toContainText(guide.title[locale === "ru" ? 0 : 1]);
      await expect(row.locator(".problem-location")).toHaveText(path.basename(filename) + ":" + fixture.line);
      await expect(row.getByRole("button",{name:locale === "ru" ? /Официальная документация/ : /Official documentation/})).toBeVisible();
      if (Object.hasOwn(findRules,fixture.code)) await expect(row.locator(".problem-row")).toContainText("FindPackageHandleStandardArgs.cmake:");
      await row.locator(".problem-row").click();
      const tab = page.locator(".editor-tab.selected");
      await expect(tab).toHaveText(path.basename(filename));
      await expect(page.locator(".statusbar")).toContainText("Ln " + fixture.line + ",");
      const before = await fs.readFile(filename,"utf8");
      expect(before).toBe(fixture.before);
      const hasEdit = "replacement" in fixture;
      if (hasEdit || "ambiguous" in fixture) {
        await page.getByRole("textbox",{name:"Code editor"}).focus();
        await page.keyboard.press("Alt+Enter");
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        if (hasEdit) {
          const action = dialog.locator(".command-list > button").first();
          await expect(action).toContainText(fixture.replacement);
          await expect(action.locator(".fix-preview")).toHaveText(fixture.after.split("\n")[fixture.line-1]);
          await expect(action).toBeFocused();
          await page.keyboard.press("Enter");
          await page.keyboard.press("ControlOrMeta+s");
          await expect.poll(() => fs.readFile(filename,"utf8")).toBe(fixture.after);
        } else {
          await expect(dialog.getByText(guide[locale],{exact:true})).toBeVisible();
          await expect(dialog.locator(".fix-preview")).toHaveCount(0);
          await page.keyboard.press("Escape");
          expect(await fs.readFile(filename,"utf8")).toBe(before);
        }
      }
      await tab.locator(".tab-close").click();
      if (!hasEdit) await fs.writeFile(filename,fixture.after);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(/\ntarget-42\s+\[exit 0\]\s*$/,{timeout:30000});
      await problems.click();
      await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:locale === "ru" ? /^Ошибки:/ : /^Errors:/})).toHaveText("0");
      revisions[id] = {code:fixture.code,location:fixture.editFile + ":" + fixture.line,
        before:digest(before),after:digest(await fs.readFile(filename,"utf8")),support:digest(fixture.support),
        explanation:digest(guide[locale]),runtime:"target-42",keyboard:hasEdit};
    });
    if (executablePath) {
      const version = await app.evaluate(({app})=>app.getVersion());
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async f => [f,digest(await fs.readFile(f))])));
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      const temp = path.join(base,"receipt.json");
      await fs.writeFile(temp,JSON.stringify({version,locale,inputs:hashes,revisions},null,2) + "\n");
      await fs.rename(temp,path.join(audit,"cmake-find-" + locale + ".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
