import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createTemplate } from "../../src/main/workspace";
import { terminalTestEnvironment } from "./terminal-environment";

test("desktop workbench opens a real project, builds/runs, switches themes and edits safely", async () => {
  const base = path.join(process.cwd(), ".sreda", `ui-test-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const workspace = await createTemplate(base, "hello", "cpp", "cmake");
  const env: Record<string, string> = {
    ...terminalTestEnvironment(),
    SREDA_WORKSPACE: workspace,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("hello", { timeout: 30000 });
    await page.locator(".tree-item").filter({ hasText: /^src$/ }).click();
    await page.locator(".tree-item").filter({ hasText: "main.cpp" }).click();
    await expect(page.locator(".editor-tab.selected")).toContainText(
      "main.cpp",
    );
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      "Hello from Sreda! 42",
      { timeout: 30000 },
    );
    await page.screenshot({ path: path.join(base, "workbench-dark.png") });
    const codeLine = await page.locator(".view-line").nth(4).boundingBox();
    const margin = await page
      .locator(".monaco-editor .margin")
      .first()
      .boundingBox();
    await page.mouse.click(margin!.x + 12, codeLine!.y + codeLine!.height / 2);
    await page.keyboard.press("Shift+F9");
    await expect(page.locator(".debug-state")).toContainText(
      "Остановлено на точке",
      { timeout: 30000 },
    );
    await expect(page.locator(".variable")).toContainText(["answer"]);
    await expect(page.locator(".variable-value").first()).toContainText("42");
    await page.screenshot({ path: path.join(base, "debugger.png") });
    await page
      .getByRole("button", { name: "Шаг с обходом", exact: true })
      .click();
    await expect(page.locator(".stack-frame").first()).toContainText(":6");
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(page.locator(".debug-state")).toContainText("Ожидание");
    await page.getByRole("button", { name: "Проект", exact: true }).click();
    const source = (
      await fs.readFile(path.join(workspace, "src/main.cpp"), "utf8")
    ).replace("42", "43");
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(source);
    await expect(page.locator(".dirty-dot")).toBeVisible();
    await expect(page.locator(".breakpoint-glyph")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+S");
    await expect(page.locator(".dirty-dot")).toHaveCount(0);
    expect(
      await fs.readFile(path.join(workspace, "src/main.cpp"), "utf8"),
    ).toContain("answer = 43");
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(
      "#include <iostream>\nint main() {\n  int a, b = 15;\n  std::cout << a + b;\n}\n",
    );
    await expect(
      page.getByRole("button", { name: /^Предупреждения:/ }),
    ).not.toContainText(/^0$/, { timeout: 15000 });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(page.locator(".problems-list")).toContainText(
      /uninitialized/i,
    );
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(
      "#include <iostream>\nint main() {\n  int a = 15, b = 15;\n  std::cout << a + b;\n}\n",
    );
    await page.keyboard.press("ControlOrMeta+S");
    await expect(
      page.getByRole("button", { name: /^Предупреждения:/ }),
    ).toContainText(/^0$/, { timeout: 15000 });
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("\n30", {
      timeout: 15000,
    });
    await page
      .getByRole("button", { name: "Настройки", exact: true })
      .first()
      .click();
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .nth(0)
      .selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .nth(0)
      .selectOption("system");
    await app.evaluate(({ nativeTheme }) => {
      nativeTheme.themeSource = "dark";
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await app.evaluate(({ nativeTheme }) => {
      nativeTheme.themeSource = "light";
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .nth(0)
      .selectOption("light");
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .nth(1)
      .selectOption("en");
    await expect(
      page.getByRole("heading", { name: "Settings", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await page.screenshot({ path: path.join(base, "workbench-light.png") });
    await page
      .getByRole("button", { name: "Keyboard shortcuts", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText("Ctrl+Alt+L");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await page.getByRole("button", { name: "Terminal", exact: true }).click();
    await page.evaluate(() => {
      (window as any).terminalOutput = "";
      window.sreda.onEvent((event) => {
        if (event.type === "terminal")
          (window as any).terminalOutput += event.data;
      });
    });
    await page.locator(".xterm-helper-textarea").focus();
    await page.keyboard.type(process.platform === "win32"
      ? 'echo ("SREDA_TERMINAL_" + "OK")'
      : 'echo SREDA_TERMINAL_"OK"');
    await page.keyboard.press("Enter");
    await page.waitForFunction(() =>
      (window as any).terminalOutput.includes("SREDA_TERMINAL_OK"),
    );
    await expect(page.locator(".terminal-host")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((window) => window.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
