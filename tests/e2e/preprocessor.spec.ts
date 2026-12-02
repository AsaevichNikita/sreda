import { test, expect, _electron as electron } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { headerCases, keyboardResult } from "../../scripts/diagnostics/preprocessor-fixtures";
import sources from "../../scripts/diagnostics/preprocessor-inputs.json" with { type: "json" };

for (const lang of ["c", "cpp"] as const) {
  test("preprocessor explanations and Alt+Enter in an imported " + lang + " header", async () => {
    test.setTimeout(240_000);
    const base = await fs.mkdtemp(path.resolve(".sreda/header-ui-"));
    const root = path.join(base, "project");
    await fs.mkdir(root);
    const name = lang === "cpp" ? "settings.hpp" : "settings.h";
    const header = path.join(root, name);
    const main = path.join(root, "main." + lang);
    await fs.writeFile(header, "\n");
    await fs.writeFile(main, '#include "' + name + '"\nint main(void) { return 0; }\n');
    await fs.writeFile(path.join(root, "support.h"), "#define SUPPORT_VALUE 42\n");
    await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify([main, header].map(file => ({
      directory: root, file, arguments: [lang === "cpp" ? "clang++" : "clang",
        ...(file === header ? ["-x", lang === "cpp" ? "c++-header" : "c-header"] : []),
        lang === "cpp" ? "-std=c++20" : "-std=c23", "-I", root, "-c", file],
    }))));
    const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "settings") };
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
    const executablePath = process.env.SREDA_PACKAGED_EXE;
    const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
      cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env });
    try {
      const page = await app.firstWindow();
      const checked: string[] = [], keyboard: string[] = [];
      const tree = page.getByRole("button", { name, exact: true }).and(page.locator(".tree-item"));
      await tree.click();
      const editor = page.getByRole("textbox", { name: "Code editor" });
      await page.getByRole("button", { name: /^Проблемы/ }).click();
      const openRevision = async (source: string) => {
        await page.locator(".editor-tab.selected .tab-close").click();
        await expect(page.locator(".editor-tab.selected")).toHaveCount(0);
        await fs.writeFile(header, source + "\n");
        await tree.click();
        await expect(page.locator(".editor-tab.selected")).toHaveText(name);
      };
      for (const sample of headerCases) {
        await test.step(sample.id, async () => {
          await openRevision(sample.before);
          const row = page.locator(".problems-list > div").filter({ has: page.getByText(sample.ru, { exact: true }) }).first();
          const details = row.locator("details").filter({ hasText: "Пример исправления" });
          await expect(details).toBeVisible();
          if (await details.getAttribute("open") === null) await details.locator("summary").click();
          await expect(details.locator("pre").first()).toHaveText(sample.before);
          await expect(details.locator("pre").last()).toHaveText(sample.after);
          await expect(row.getByRole("button", { name: /Официальная документация/ })).toBeVisible();
          if (sample.action) {
            await row.locator(".problem-row").click();
            await editor.focus();
            await page.keyboard.press("Alt+Enter");
            const dialog = page.getByRole("dialog");
            await expect(dialog.getByText("Исправления и импорты")).toBeVisible();
            await expect(dialog.locator(".command-list > button").first()).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveCount(0);
            const expected = keyboardResult(sample.id, sample.before, sample.after) + "\n";
            if (sample.id === "include-needs-delimiters") {
              await page.keyboard.press("ControlOrMeta+z");
              await expect(row).toBeVisible();
              await page.keyboard.press("ControlOrMeta+Shift+z");
            }
            await page.keyboard.press("ControlOrMeta+s");
            await expect.poll(async () => (await fs.readFile(header, "utf8")).replaceAll("\r\n", "\n")).toBe(expected);
            keyboard.push(sample.id);
          } else await openRevision(sample.after);
          await expect(row).toHaveCount(0);
          await expect(page.locator(".problems-list .problem-row")).toHaveCount(0);
          checked.push(sample.id);
        });
      }
      if (executablePath) {
        const inputs = Object.fromEntries(await Promise.all(sources.ui.map(async f =>
          [f, createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
        const version = await app.evaluate(({ app }) => app.getVersion());
        const temp = path.join(base, "receipt.json");
        await fs.writeFile(temp, JSON.stringify({ version, lang, inputs, checked, keyboard }, null, 2) + "\n");
        const audit = path.resolve(".sreda/diagnostic-audit");
        await fs.mkdir(audit, { recursive: true });
        await fs.rename(temp, path.join(audit, "preprocessor-ui-" + lang + ".json"));
      }
    } finally {
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
      await app.close();
    }
  });
}
