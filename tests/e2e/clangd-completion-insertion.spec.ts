import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("clangd shows the signature and inserts a call with the cursor in the arguments", async ({}, info) => {
  const project = info.outputPath("project");
  const file = path.join(project, "sample.c");
  const original = "#include <stdio.h>\nint main(void){\n  ";
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(file, original);
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath, args: executablePath ? [] : ["."],
    env: { ...terminalTestEnvironment(), SREDA_WORKSPACE: project, SREDA_USER_DATA: info.outputPath("profile") },
  });
  try {
    const page = await app.firstWindow();
    const clangd = await page.evaluate(async () => (await window.sreda.tools()).find(({ name }) => name === "clangd")?.path);
    test.skip(!clangd, "requires clangd to check the native completion");
    await page.locator(".tree-item").getByText("sample.c", { exact: true }).click();
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await page.keyboard.type("print");
    const call = page.locator(".suggest-widget.visible .monaco-list-row")
      .filter({ has: page.locator(".label-name").filter({ hasText: /^\s*printf\(/ }) });
    await expect(async () => {
      if (!await call.isVisible()) {
        await page.keyboard.press("Escape");
        await page.keyboard.press("Control+Space");
      }
      await expect(call).toBeVisible({ timeout: 750 });
    }).toPass({ timeout: 15000 });
    await call.click();
    await page.keyboard.type('"hello"');
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => fs.readFile(file, "utf8")).toBe(original + 'printf("hello")');
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close();
  }
});
