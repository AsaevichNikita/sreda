import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("one save writes every character after immediate typing", async ({}, info) => {
  const project = info.outputPath("project");
  await fs.mkdir(project, { recursive: true });
  const file = path.join(project, "sample.py");
  await fs.writeFile(file, "# original\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    env: {
      ...terminalTestEnvironment(),
      SREDA_WORKSPACE: project,
      SREDA_USER_DATA: info.outputPath("profile"),
    },
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .getByText("sample.py", { exact: true })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    for (let trial = 0; trial < 5; trial++) {
      const text = `# Rapid save ${trial} writes every character in this line`;
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Backspace");
      await page.keyboard.type(text);
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(() => fs.readFile(file, "utf8")).toBe(text);
      await expect(
        page.locator(".editor-tab.selected .dirty-dot"),
      ).toBeHidden();
    }
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
});
