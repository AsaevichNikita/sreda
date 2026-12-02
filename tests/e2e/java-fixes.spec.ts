import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Java Alt+Enter repairs unreachable output and a print in the class body", async () => {
  test.setTimeout(150000);
  const base = await fs.mkdtemp(path.join(process.cwd(), ".sreda", "java-ui-"));
  const workspace = path.join(base, "application");
  await fs.mkdir(workspace);
  const before = [
    "import java.util.Map;",
    "public class Main {",
    "    public static void main(String[] args) {",
    "        System.out.println(health());",
    "    }",
    "    static Map<String, String> health() {",
    '        System.out.println("mem");',
    '        return Map.of("status", "ok");',
    '        System.out.println("mem");',
    "    }",
    "}",
    "",
  ];
  const file = path.join(workspace, "Main.java");
  await fs.writeFile(file, before.join("\n"));
  const env = {
    ...process.env,
    SREDA_WORKSPACE: workspace,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    env,
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^Main.java$/ })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const fixes = async (line: number, name: string) => {
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+Home");
      for (let i = 0; i < line; i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Alt+Enter");
      const item = page
        .getByRole("dialog")
        .getByRole("button", { name, exact: true });
      await expect(item).toBeVisible({ timeout: 20000 });
      if (line === 8) {
        const explanation = page
          .getByRole("dialog")
          .locator(".diagnostic-explanation");
        await expect(explanation).toContainText("Недостижимый код");
        await expect(
          explanation.getByRole("button", { name: /Официальная документация/ }),
        ).toBeVisible();
      }
      await item.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    const errors = page.getByRole("button", { name: /^Ошибки:/ });
    await expect(errors).toHaveText("1", { timeout: 40000 });
    await fixes(8, "Перенести вывод перед return");
    await expect(errors).toHaveText("0", { timeout: 15000 });
    const run = page.getByRole("button", { name: "Запустить", exact: true });
    const output = page.locator(".output-log");
    await run.click();
    await expect(output).toContainText(/mem\s+mem\s+\{status=ok\}/, {
      timeout: 20000,
    });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(errors).toHaveText("1");
    await fixes(8, "Удалить недостижимую строку");
    await expect(errors).toHaveText("0");
    await run.click();
    await expect
      .poll(
        async () =>
          (await fs.readFile(file, "utf8")).match(/println\("mem"\)/g)?.length,
      )
      .toBe(1);
    await expect(output).toContainText(/mem\s+\{status=ok\}\s+\[exit 0\]/);
    const outside = before.filter((_, index) => index !== 8);
    outside.splice(outside.length - 2, 0, '    System.out.println("startup");');
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(outside.join("\n"));
    await expect(errors).not.toHaveText("0");
    await fixes(
      outside.length - 3,
      "Перенести вывод в main (выполнить при запуске)",
    );
    await expect(errors).toHaveText("0");
    await run.click();
    await expect(output).toContainText(/startup\s+mem\s+\{status=ok\}/);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((window) => window.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});

test("javac warning in a Unicode file opens the compiler location", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda", "javac-ui-"));
  const workspace = path.join(base, "Пример");
  await fs.mkdir(workspace);
  await fs.writeFile(
    path.join(workspace, "Пример.java"),
    [
      "public class Пример {",
      "    java.util.List значения;",
      '    public static void main(String[] args) { System.out.println("строка"); }',
      "}",
      "",
    ].join("\n"),
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: workspace,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    env,
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
  });
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("Пример");
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      /строка\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const warning = page
      .locator(".problems-list > div")
      .filter({ hasText: "javac · -Xlint:rawtypes" });
    await expect(warning).toContainText("У обобщённого типа пропущен аргумент");
    await warning.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 2,");
    await expect(page.locator(".view-lines")).toContainText("значения");
  } finally {
    await app.close();
  }
});
