import {expect, test, _electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {lokiHelp, lokiOptions} from "../../src/shared/loki-help";
import {lokiChunks, lokiExample, lokiFixture} from "../../scripts/diagnostics/loki-fixtures";
import inputs from "../../scripts/diagnostics/loki-inputs.json" with {type:"json"};

const options = [...lokiOptions.values()];
const casesPerBatch = 14;
const fileName = "logging-service.yml";
const comment = "# Keep this comment while editing Loki settings\n";

for (const locale of ["ru", "en"] as const) {
  for (let part = 0; part < lokiChunks; part++) {
    test("Loki configuration · " + locale + " · " + (part + 1), async () => {
      test.setTimeout(480000);
      const dir = await fs.mkdtemp(path.resolve(".sreda/loki-ui-"));
      const root = path.join(dir, "repo"), profile = path.join(dir, "profile"), file = path.join(root, fileName);
      const source = await fs.readFile(lokiExample, "utf8");
      await Promise.all([fs.mkdir(root), fs.mkdir(profile)]);
      await Promise.all([fs.writeFile(file, source),
        fs.writeFile(path.join(root, "Main.java"), "class Main {}\n"),
        fs.writeFile(path.join(profile, "settings.json"), JSON.stringify({locale}))]);
      const env = {...process.env, SREDA_WORKSPACE:root, SREDA_USER_DATA:profile};
      delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
      const exe = process.env.SREDA_PACKAGED_EXE, ru = locale === "ru";
      const app = await electron.launch({executablePath:exe, args:exe ? [] : ["."],
        cwd:exe ? path.dirname(exe) : process.cwd(), env});
      const checked: string[] = [], keyboard: string[] = [];
      const chunk = options.filter((_, i) => i % lokiChunks === part);
      try {
        const page = await app.firstWindow(), editor = page.getByRole("textbox", {name:"Code editor"});
        const treeFile = page.locator(".tree-item").getByText(fileName, {exact:true});
        const activeTab = page.locator(".editor-tab.selected"), close = activeTab.locator(".tab-close");
        await treeFile.click();
        await page.locator(".panel-tabs > button").filter({hasText:ru ? "Проблемы" : "Problems"}).click();
        const rows = page.locator(".problems-list > div");
        for (let start = 0; start < chunk.length; start += casesPerBatch) {
          const batch = chunk.slice(start, start + casesPerBatch);
          const bad = new Set(batch.map(option => option.path));
          const before = comment + lokiFixture(source, batch, bad);
          const after = comment + lokiFixture(source, batch, new Set());
          await close.click();
          await fs.writeFile(file, before);
          await treeFile.click();
          for (const option of batch) {
            await test.step(option.path, async () => {
              const help = lokiHelp(option.path, locale)!;
              const row = rows.filter({has:page.locator(".diagnostic-explanation").getByText(help.explanation, {exact:true})});
              await expect(row).toHaveCount(1);
              await expect(row.getByText(help.action, {exact:true})).toHaveCount(1);
              await expect(row.getByRole("button", {name:ru ? /Официальная документация/ : /Official documentation/})).toHaveCount(1);
              await row.locator(".problem-row").click();
              await editor.focus();
              await page.keyboard.press("Alt+Enter");
              const dialog = page.getByRole("dialog");
              const action = dialog.getByRole("button", {name:(ru ? "Записать " : "Use ") + option.good, exact:true});
              await expect(action).toHaveCount(1);
              await action.focus();
              await page.keyboard.press("Enter");
              await expect(dialog).toHaveCount(0);
              await expect(row).toHaveCount(0);
              checked.push(option.path);
              keyboard.push(option.path);
            });
          }
          await page.keyboard.press("ControlOrMeta+s");
          await expect.poll(() => fs.readFile(file, "utf8")).toBe(after);
        }
        if (exe) {
          const hashes = Object.fromEntries(await Promise.all(inputs.map(async input =>
            [input, createHash("sha256").update(await fs.readFile(input)).digest("hex")])));
          const receipt = path.join(dir, "receipt.json"), audit = path.resolve(".sreda/diagnostic-audit");
          await fs.writeFile(receipt, JSON.stringify({locale, part, version:await app.evaluate(({app}) => app.getVersion()),
            hashes, checked, keyboard}, null, 2));
          await fs.mkdir(audit, {recursive:true});
          await fs.rename(receipt, path.join(audit, "loki-" + locale + "-" + part + ".json"));
        }
      } finally {
        await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(window => window.destroy())).catch(() => {});
        await app.close();
      }
    });
  }
}
