import {expect, test, _electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {alloyHelp, alloySource} from "../../src/shared/alloy-help";
import type {AlloyCase} from "../../scripts/diagnostics/check-alloy";
import inputs from "../../scripts/diagnostics/alloy-inputs.json" with {type:"json"};

const cases = JSON.parse(await fs.readFile("scripts/diagnostics/alloy-cases.json", "utf8")) as AlloyCase[];
const fileName = "telemetry.alloy";
const comment = "// Keep this comment during the repair\n";
const witness = 'prometheus.scrape "proof_witness" {\n  targets : []\n  forward_to = []\n}\n';
const chunks = 10;
const batchSize = 54;

for (const locale of ["ru", "en"] as const) for (let part = 0; part < chunks; part++) {
  test("Alloy configuration · " + locale + " · " + (part+1), async () => {
    test.setTimeout(360000);
    const dir = await fs.mkdtemp(path.resolve(".sreda/alloy-ui-"));
    const root = path.join(dir, "repo"), profile = path.join(dir, "profile"), file = path.join(root, fileName);
    const ru = locale === "ru";
    const official = ru ? "Официальная документация ↗" : "Official documentation ↗";
    await Promise.all([fs.mkdir(root), fs.mkdir(profile)]);
    await Promise.all([fs.writeFile(file, "// Alloy fixture\n"), fs.writeFile(path.join(root, "main.py"), "print(1)\n"),
      fs.writeFile(path.join(profile, "settings.json"), JSON.stringify({locale}))]);
    const env = {...process.env, SREDA_WORKSPACE:root, SREDA_USER_DATA:profile};
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
    const exe = process.env.SREDA_PACKAGED_EXE;
    const app = await electron.launch({executablePath:exe, args:exe ? [] : ["."],
      cwd:exe ? path.dirname(exe) : process.cwd(), env});
    const checked: string[] = [], keyboard: string[] = [];
    try {
      const page = await app.firstWindow(), editor = page.getByRole("textbox", {name:"Code editor"});
      const fileItem = page.locator(".tree-item").getByText(fileName, {exact:true});
      const close = page.locator(".editor-tab.selected .tab-close");
      await fileItem.click();
      await page.locator(".panel-tabs > button").filter({hasText:ru ? "Проблемы" : "Problems"}).click();
      const rows = page.locator(".problems-list > div");
      const chunk = cases.filter((_, i) => i % chunks === part);
      async function load(content: string) {
        await close.click();
        await fs.writeFile(file, content);
        await fileItem.click();
      }
      function expected(code: string, line: number) {
        const help = alloyHelp(code, locale)!;
        return {line:fileName + ":" + line, explanation:help.explanation, action:help.action, official};
      }
      const ordered = <T extends {line:string; explanation:string}>(items: T[]) => items.sort((a,b) =>
        a.line.localeCompare(b.line) || a.explanation.localeCompare(b.explanation));
      const observed = async () => ordered(await rows.evaluateAll((nodes, source) => nodes.flatMap(node => {
        const help = node.querySelector(".diagnostic-explanation");
        if (help?.querySelector("strong")?.textContent !== source) return [];
        const paragraphs = help.querySelectorAll("p");
        return [{line:node.querySelector(".problem-location")?.textContent?.trim() ?? "",
          explanation:paragraphs[0]?.textContent?.trim() ?? "", action:paragraphs[1]?.textContent?.trim() ?? "",
          official:help.querySelector("button.documentation-link")?.textContent?.replace(/\s+/g," ").trim() ?? ""}];
      }), alloySource));
      for (let start = 0; start < chunk.length; start += batchSize) {
        const batch = chunk.slice(start, start+batchSize);
        await test.step(batch[0].code, async () => {
          const before = comment + batch.map(item => item.before).join("");
          const fixed = comment + batch.map(item => item.after).join("");
          let currentLine = 2;
          const records = batch.map(item => {
            const record = expected(item.code, currentLine + item.line-1);
            currentLine += item.before.split("\n").length-1;
            return record;
          });
          await load(before);
          await expect.poll(observed, {timeout:10000}).toEqual(ordered([...records]));
          const choice = batch.findIndex(item => item.replacement);
          if (choice >= 0) {
            const item = batch[choice], record = records[choice];
            const row = rows.filter({has:page.getByText(record.line, {exact:true})}).filter({
              has:page.locator(".diagnostic-explanation").getByText(record.explanation, {exact:true}),
            });
            await row.locator(".problem-row").click();
            await editor.focus();
            await page.keyboard.press("Alt+Enter");
            const dialog = page.getByRole("dialog");
            const apply = dialog.getByRole("button", {name:(ru ? "Заменить на " : "Replace with ") + item.replacement, exact:true});
            await expect(apply).toHaveCount(1);
            await apply.focus();
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveCount(0);
            await expect(row).toHaveCount(0);
            await page.keyboard.press("ControlOrMeta+s");
            const repaired = comment + batch.map((test, index) => index === choice ? test.after : test.before).join("");
            await expect.poll(() => fs.readFile(file, "utf8")).toBe(repaired);
            keyboard.push(item.code);
          }
          await load(fixed + witness);
          await expect.poll(observed, {timeout:10000}).toEqual([expected("syntax/assignment", fixed.split("\n").length+1)]);
          checked.push(...batch.map(item => item.code));
        });
      }
      if (exe) {
        const hashes = Object.fromEntries(await Promise.all(inputs.map(async input =>
          [input, createHash("sha256").update(await fs.readFile(input)).digest("hex")])));
        const receipt = path.join(dir, "receipt.json"), audit = path.resolve(".sreda/diagnostic-audit");
        await fs.writeFile(receipt, JSON.stringify({locale, part, version:await app.evaluate(({app}) => app.getVersion()),
          hashes, checked, keyboard}, null, 2));
        await fs.mkdir(audit, {recursive:true});
        await fs.rename(receipt, path.join(audit, "alloy-" + locale + "-" + part + ".json"));
      }
    } finally {
      await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
      await app.close();
    }
  });
}
