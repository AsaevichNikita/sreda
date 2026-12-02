import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("JDT explains a mismatched override in Russian and its native action survives undo and execution", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/java-semantic-window-"));
  const root = path.join(base, "пример"),
    file = path.join(root, "Main.java");
  await fs.mkdir(root);
  const original = [
    "public class Main {",
    "  public static void main(String[] args) { System.out.println(new Main().summary()); }",
    '  @Override public String summary() { return "jdt-fixed"; }',
    "}",
    "",
  ].join("\n");
  await fs.writeFile(file, original);
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    cwd: exe ? path.dirname(exe) : process.cwd(),
    args: exe ? [] : ["."],
    env,
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^Main\.java$/ })
      .click();
    const errorCount = page.getByRole("button", { name: /^Ошибки:/ });
    await expect(errorCount).toHaveText("1", { timeout: 40000 });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const row = page
      .locator(".problems-list > div")
      .filter({ hasText: "Подпись метода с @Override" });
    const apply = async () => {
      await row.locator(".problem-row").click();
      await page.keyboard.press("Alt+Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator(".diagnostic-explanation")).toContainText(
        "Сверьте имя и типы параметров",
      );
      await expect(
        dialog.getByRole("button", { name: /Официальная документация/ }),
      ).toBeVisible();
      const action = dialog.getByRole("button", {
        name: "Убрать аннотацию @Override",
        exact: true,
      });
      await action.focus();
      await page.keyboard.press("Enter");
      await expect(errorCount).toHaveText("0", { timeout: 20000 });
    };
    await apply();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(errorCount).toHaveText("1", { timeout: 20000 });
    await apply();
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      /jdt-fixed\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    const after = await fs.readFile(file, "utf8");
    expect(after).not.toContain("@Override");
    expect(after).toContain("public String summary()");
  } finally {
    await app.close();
  }
});
