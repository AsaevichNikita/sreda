import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("existing C++ folder, editing shortcuts, Alt+Enter and New Project from an open project", async () => {
  const base = path.join(process.cwd(), ".sreda", `usability-${Date.now()}`);
  const workspace = path.join(base, "labs");
  await fs.mkdir(workspace, { recursive: true });
  const file = path.join(workspace, "main.cpp");
  await fs.writeFile(
    file,
    "#include <iostream>\nint main() {\n  std::cout << 30\n}\n",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: workspace,
    SREDA_USER_DATA: path.join(base, "settings"),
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
    await expect(page.locator(".new-project-button")).toHaveText(
      "Новый проект",
    );
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("main.cpp", { timeout: 30000 });
    await page
      .locator(".tree-item")
      .filter({ hasText: /^main.cpp$/ })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await expect(
      page.getByRole("button", { name: /^Ошибки:/ }),
    ).not.toContainText(/^0$/, { timeout: 20000 });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Alt+Enter");
    const fix = page
      .getByRole("dialog")
      .getByRole("button")
      .filter({ hasText: /;/ });
    await expect(fix).toBeVisible({ timeout: 15000 });
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".view-lines")).toContainText("<< 30;");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.locator(".view-lines")).not.toContainText("<< 30;");
    await page.keyboard.press("ControlOrMeta+Shift+Z");
    await expect(page.locator(".view-lines")).toContainText("<< 30;");
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("\n30", {
      timeout: 30000,
    });

    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText("first\nsecond\nthird\n");
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ControlOrMeta+K");
    await expect(page.locator(".view-lines")).not.toContainText("second");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.locator(".view-lines")).toContainText("second");
    await page.keyboard.press("ControlOrMeta+Y");
    await expect(page.locator(".view-lines")).not.toContainText("second");
    await page.keyboard.press("ControlOrMeta+Z");
    await page.keyboard.press("ControlOrMeta+D");
    await expect(
      page.locator(".view-line").filter({ hasText: /^second$/ }),
    ).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+Z");
    await page.keyboard.press("ControlOrMeta+/");
    await expect(page.locator(".view-lines")).toContainText(/\/\/\s*second/);
    await page.keyboard.press("ControlOrMeta+Z");
    await page.keyboard.press("ControlOrMeta+Alt+H");
    await expect(page.getByRole("dialog")).toContainText("Ctrl+K");
    await expect(page.getByRole("dialog")).toContainText("Alt+Enter");
    await page.keyboard.press("Escape");

    await page.locator(".new-project-button").click();
    await expect(page.getByRole("dialog")).toContainText(
      "Есть несохранённые изменения",
    );
    await page.getByRole("button", { name: "Отмена", exact: true }).click();
    await expect(page.locator(".project-root")).toContainText("labs");
    await expect(page.locator(".view-lines")).toContainText("second");
    await page.locator(".new-project-button").click();
    await page
      .getByRole("button", { name: "Закрыть без сохранения", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Выбрать папку и создать",
    );
    await page.getByRole("dialog").getByRole("textbox").fill("cluster");
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .first()
      .selectOption("devops");
    await expect(
      page.getByRole("dialog").getByRole("combobox").nth(1).locator("option"),
    ).toHaveCount(11);
    await page
      .getByRole("dialog")
      .getByRole("combobox")
      .nth(1)
      .selectOption("devops-kubernetes");
    await page.screenshot({ path: path.join(base, "new-project.png") });
    await app.evaluate(({ dialog }, directory) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [directory],
      });
    }, base);
    await page
      .getByRole("button", { name: "Выбрать папку и создать", exact: true })
      .click();
    await expect(page.locator(".project-root")).toContainText("cluster", { timeout: 30000 });
    expect(await fs.readFile(file, "utf8")).toContain("std::cout << 30;");
    await page.locator(".new-project-button").click();
    const wizard = page.getByRole("dialog");
    await wizard.getByRole("textbox").fill("new-java");
    await wizard.getByLabel("Язык").selectOption("java");
    await expect(wizard.getByLabel("Система сборки")).toHaveValue("maven");
    await wizard.getByLabel("Система сборки").selectOption("gradle");
    await wizard.getByRole("button", { name: "Выбрать папку и создать" }).click();
    await expect(page.locator(".project-root")).toContainText("new-java", { timeout: 30000 });
    await expect(page.getByRole("combobox", {name: "Цель сборки"})).toHaveValue("local.sreda.Main", {timeout: 45000});
    expect(await fs.readFile(path.join(base, "new-java", "build.gradle"), "utf8")).toContain("application");
    expect((await fs.stat(path.join(base, "new-java", "gradle/wrapper/gradle-wrapper.jar"))).size).toBeGreaterThan(1000);
    expect(errors).toEqual([]);
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close();
  }
});
