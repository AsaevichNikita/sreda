import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createLanguageTemplate } from "../../src/main/templates";

test("create Python project through UI, format, show diagnostics, run/debug, and open YAML", async () => {
  const base = path.join(process.cwd(), ".sreda", `language-ui-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const env = {
    ...process.env,
    SREDA_USER_DATA: path.join(base, "settings"),
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SREDA_WORKSPACE;
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow(),
      errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.evaluate(() => {
      (window as any).languageEvents = [];
      window.sreda.onEvent((event) => {
        if (event.type === "lsp" || event.type === "output")
          (window as any).languageEvents.push(event);
      });
    });
    await app.evaluate(({ dialog }, base) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [base],
      });
    }, base);
    await page
      .getByRole("button", { name: "Новый проект", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill("python-demo");
    await expect(
      dialog.getByRole("combobox").first().locator("option"),
    ).toHaveCount(8);
    await dialog.getByRole("combobox").first().selectOption("python");
    await expect(dialog.getByRole("combobox").nth(1)).toContainText("FastAPI");
    await dialog.getByRole("combobox").nth(1).selectOption("python-console");
    await dialog
      .getByRole("button", { name: "Выбрать папку и создать", exact: true })
      .click();
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("main.py", { timeout: 30000 });
    await page
      .locator(".tree-item")
      .filter({ hasText: /^main.py$/ })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText('value=15+"15"\nprint(value)\n');
    await expect(
      page.getByRole("button", { name: /^Ошибки:/ }),
    ).not.toContainText(/^0$/, { timeout: 20000 });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText("value=15+15\nprint(value)\n");
    await page.keyboard.press("ControlOrMeta+Alt+L");
    await expect(page.locator(".view-line").first()).toContainText(
      "value = 15 + 15",
    );
    await page.keyboard.press("ControlOrMeta+S");
    await expect
      .poll(() =>
        fs.readFile(path.join(base, "python-demo", "main.py"), "utf8"),
      )
      .toContain("value = 15 + 15");
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("\n30", {
      timeout: 15000,
    });
    await expect(
      page.getByRole("button", { name: "Запустить", exact: true }),
    ).toBeEnabled();
    const line = await page.locator(".view-line").nth(1).boundingBox(),
      margin = await page
        .locator(".monaco-editor .margin")
        .first()
        .boundingBox();
    await page.mouse.click(margin!.x + 12, line!.y + line!.height / 2);
    await page.keyboard.press("Shift+F9");
    await expect(page.locator(".debug-state")).toContainText(
      "Остановлено на точке",
      { timeout: 20000 },
    );
    await expect(
      page.locator(".variable").filter({ hasText: "value" }),
    ).toContainText("30");
    await page.screenshot({ path: path.join(base, "python-debug.png") });
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(page.locator(".debug-state")).toContainText("Ожидание");
    await page.evaluate(async () => {
      const file = await window.sreda.newFile("compose.yaml");
      await window.sreda.writeFile(
        file.path,
        "services:\n  web:\n    image: nginx\n    image: busybox\n",
        file.stamp,
      );
    });
    await page.getByRole("button", { name: "Проект", exact: true }).click();
    await page.getByRole("button", { name: "Обновить", exact: true }).click();
    await page
      .locator(".tree-item")
      .filter({ hasText: "compose.yaml" })
      .click();
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(page.locator(".problems-list")).toContainText(
      /duplicate|unique/i,
      { timeout: 15000 },
    );
    await page.screenshot({ path: path.join(base, "yaml-diagnostics.png") });
    expect(errors).toEqual([]);
  } finally {
    const page = await app.firstWindow();
    await fs.writeFile(
      path.join(base, "language-events.json"),
      JSON.stringify(
        await page
          .evaluate(() => (window as any).languageEvents ?? [])
          .catch(() => []),
        null,
        2,
      ),
    );
    await fs.writeFile(
      path.join(base, "last-state.txt"),
      await page
        .locator("body")
        .innerText()
        .catch(() => ""),
    );
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((window) => window.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});

test("C# quick fix inserts a using directive through Alt+Enter and formatter uses the open document", async () => {
  const base = path.join(process.cwd(), ".sreda", `csharp-ui-${Date.now()}`);
  await fs.mkdir(base, { recursive: true });
  const workspace = await createLanguageTemplate(
    base,
    "sharp",
    "csharp-console",
  );
  const env = {
    ...process.env,
    SREDA_USER_DATA: path.join(base, "settings"),
    SREDA_WORKSPACE: workspace,
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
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
    await page.evaluate(() => {
      (window as any).languageEvents = [];
      window.sreda.onEvent((event) => {
        if (event.type === "lsp" || event.type === "output")
          (window as any).languageEvents.push(event);
      });
    });
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("sharp");
    await page.locator(".tree-item").filter({ hasText: "Program.cs" }).click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(
      "var builder=new StringBuilder();\nConsole.WriteLine(builder.Length);\n",
    );
    await expect(
      page.getByRole("button", { name: /^Ошибки:/ }),
    ).not.toContainText(/^0$/, { timeout: 30000 });
    await page.keyboard.press("ControlOrMeta+Home");
    for (let index = 0; index < 20; index++)
      await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Alt+Enter");
    await page
      .getByText("using System.Text;", { exact: true })
      .click({ timeout: 15000 });
    await expect(page.locator(".view-lines")).toContainText(
      "using System.Text;",
    );
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Alt+L");
    await expect(page.locator(".view-lines")).toContainText(
      "builder = new StringBuilder",
    );
    // Deliver Save and Run in the same renderer turn, before the write on disk replies.
    await page.getByRole("button", { name: "Запустить", exact: true }).evaluate(button => {
      const mac = navigator.platform.startsWith("Mac");
      window.dispatchEvent(new KeyboardEvent("keydown", {
        code: "KeyS", key: "s", ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true,
      }));
      (button as HTMLButtonElement).click();
    });
    await expect(page.locator(".output-log")).toContainText("\n0", {
      timeout: 20000,
    });
    await page.screenshot({ path: path.join(base, "csharp-import.png") });
    expect(errors).toEqual([]);
  } finally {
    await fs.writeFile(
      path.join(base, "language-events.json"),
      JSON.stringify(
        await (
          await app.firstWindow()
        )
          .evaluate(() => (window as any).languageEvents ?? [])
          .catch(() => []),
        null,
        2,
      ),
    );
    await (
      await app.firstWindow()
    )
      .screenshot({ path: path.join(base, "last-state.png") })
      .catch(() => {});
    await fs.writeFile(
      path.join(base, "last-state.txt"),
      await (
        await app.firstWindow()
      )
        .locator("body")
        .innerText()
        .catch(() => ""),
    );
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((window) => window.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
