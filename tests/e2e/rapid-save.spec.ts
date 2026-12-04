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

test("one save writes every tab when helm-ls is unavailable", async ({}, info) => {
  const project = info.outputPath("project");
  const tools = info.outputPath("empty-tools");
  const template = path.join(project, "templates", "pod.yaml");
  const readme = path.join(project, "README.txt");
  await Promise.all([fs.mkdir(path.dirname(template), { recursive: true }), fs.mkdir(tools, { recursive: true })]);
  await fs.writeFile(path.join(project, "Chart.yaml"), "apiVersion: v2\nname: save-test\nversion: 0.1.0\n");
  const original = "apiVersion: v1\nkind: Pod\nmetadata: {name: demo}\n";
  await fs.writeFile(template, original);
  await fs.writeFile(readme, "initial\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath, args: executablePath ? [] : ["."],
    env: { ...terminalTestEnvironment(), SREDA_TOOLS: tools, SREDA_WORKSPACE: project, SREDA_USER_DATA: info.outputPath("profile") },
  });
  try {
    const page = await app.firstWindow();
    const helm = await page.evaluate(async () => (await window.sreda.tools()).find(({ name }) => name === "helm_ls")?.path);
    test.skip(!!helm, "requires a profile without helm-ls on PATH");
    const open = (name: string) => page.locator(".tree-item").getByText(name, { exact: true }).click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const documentEnd = process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End";
    await open("templates");
    await open("pod.yaml");
    await expect(page.locator(".breadcrumbs")).toContainText("Helm");
    await editor.focus();
    await page.keyboard.press(documentEnd);
    await page.keyboard.type("sp");
    await page.keyboard.press("Control+Space");
    await expect(page.locator(".suggest-widget.visible .label-name").filter({ hasText: /^spec$/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("# template edit");
    await open("README.txt");
    await expect(page.locator(".editor-tab.selected")).toContainText("README.txt");
    await expect(page.locator(".monaco-editor .view-line").getByText("initial", { exact: true })).toBeVisible();
    await editor.focus();
    await page.keyboard.press(documentEnd);
    await page.keyboard.type("second file edit");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => fs.readFile(template, "utf8")).toBe(original + "# template edit");
    await expect.poll(() => fs.readFile(readme, "utf8")).toBe("initial\nsecond file edit");
    await expect(page.locator(".editor-tab .dirty-dot")).toHaveCount(0);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close();
  }
});
