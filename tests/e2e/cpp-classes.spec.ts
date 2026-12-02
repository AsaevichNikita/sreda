import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import examples from "../../src/shared/cpp-class-examples.json" with { type: "json" };
import cases from "../../scripts/diagnostics/cpp-class-cases.json" with { type: "json" };

test("C++ class diagnostics, correction examples and keyboard repairs in an imported folder", async () => {
  test.setTimeout(180_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/class-ui-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  const file = path.join(root, "main.cpp");
  await fs.writeFile(file, "int main() {}\n");
  await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify([
    { directory: root, file, arguments: ["clang++", "-std=c++20", "-c", file] },
  ]));
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env });
  try {
    const page = await app.firstWindow();
    const checked: string[] = [], keyboard: string[] = [];
    await page.locator(".tree-item").filter({ hasText: /^main\.cpp$/ }).click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    await problems.click();
    const openRevision = async (source: string) => {
      await page.locator(".tab-close").click();
      await expect(page.locator(".tab-close")).toHaveCount(0);
      await fs.writeFile(file, source);
      await page.locator(".tree-item").filter({ hasText: /^main\.cpp$/ }).click();
      await expect(page.locator(".editor-tab.selected")).toHaveText("main.cpp");
    };
    for (const [id, fixture] of Object.entries(cases)) {
      await test.step(id, async () => {
        const example = examples[fixture.code as keyof typeof examples]["variant" in fixture ? fixture.variant : 0];
        const program = (snippet: string) => snippet + "\nint main() { return (" + fixture.check + ") ? 0 : 1; }\n";
        await openRevision(program(example.before));
        const row = page.locator(".problems-list > div").filter({ has: page.getByText(example.ru, { exact: true }) });
        await expect(row).toHaveCount(1);
        const details = row.locator("details").filter({ hasText: "Пример исправления" });
        if (await details.getAttribute("open") === null) await details.locator("summary").click();
        await expect(details.locator("pre").first()).toHaveText(example.before);
        await expect(details.locator("pre").last()).toHaveText(example.after);
        await expect(row.getByRole("button", { name: /Официальная документация/ })).toBeVisible();
        if ("remove" in fixture) {
          await row.locator(".problem-row").click();
          await editor.focus();
          await page.keyboard.press("Alt+Enter");
          const action = page.getByRole("dialog").getByRole("button", { name: "Удалить «" + fixture.remove + "»", exact: true });
          await expect(action).toBeFocused();
          await page.keyboard.press("Enter");
          await expect(page.getByRole("dialog")).toHaveCount(0);
          if (id === "ctor-return-type") {
            await page.keyboard.press("ControlOrMeta+Z");
            await expect(row).toHaveCount(1);
            await page.keyboard.press("ControlOrMeta+Shift+Z");
          }
          await page.keyboard.press("ControlOrMeta+S");
          await expect.poll(async () => (await fs.readFile(file, "utf8")).replace(/\s+/g, "")).toBe(program(example.after).replace(/\s+/g, ""));
        } else await openRevision(program(example.after));
        await expect(row).toHaveCount(0);
        await expect.poll(async () => {
          const status = page.getByRole("button", { name: /^Ошибки:/ });
          return (await status.innerText()) === "0" ? "" : "Errors: " + await page.locator(".problems-list").innerText();
        }).toBe("");
        checked.push(id);
        if ("remove" in fixture) keyboard.push(id);
      });
    }
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("[exit 0]", { timeout: 20000 });
    if (executablePath) {
      const inputs = ["tests/e2e/cpp-classes.spec.ts", "src/shared/cpp-class-examples.json",
        "scripts/diagnostics/cpp-class-cases.json", "src/renderer/Editor.tsx", "src/renderer/quick-fixes.ts",
        "src/renderer/App.tsx", "src/renderer/DiagnosticExplanation.tsx", "src/main/cpp-class-fix.ts"];
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async name =>
        [name, createHash("sha256").update(await fs.readFile(name)).digest("hex")])));
      const version = await app.evaluate(({ app }) => app.getVersion());
      const receipt = path.join(base, "ui-receipt.json");
      await fs.writeFile(receipt, JSON.stringify({ version, inputs: hashes, checked, keyboard }, null, 2) + "\n");
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit, { recursive: true });
      await fs.rename(receipt, path.join(audit, "cpp-classes-ui.json"));
    }
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
