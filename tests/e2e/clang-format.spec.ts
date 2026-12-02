import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("formatting C++ points to the style file and offers an undoable LLVM value", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/clang-format-ui-"));
  const root = path.join(base, "sample");
  await fs.mkdir(root);
  const cpp = path.join(root, "main.cpp"),
    style = path.join(root, ".clang-format");
  const original = "int main(){return 0;}\n";
  const initialStyle =
    "BasedOnStyle: LLVM\nIndentWidth: twice  # local style\n";
  await fs.writeFile(cpp, original);
  await fs.writeFile(style, initialStyle);
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    const openSource = page
      .locator(".tree-item")
      .filter({ hasText: /^main\.cpp$/ });
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const lines = page.locator(".view-lines");
    await openSource.click();
    await expect(lines).toContainText(original.trim());
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const issue = page
      .locator(".problems-list > div")
      .filter({ hasText: "invalid number" });
    await expect(issue).toContainText(".clang-format:2");
    await expect(issue).toContainText("целое число");
    await expect(lines).toContainText(original.trim());
    await issue.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 2,");
    const action = page
      .getByRole("dialog")
      .getByRole("button", {
        name: /Подставить значение стиля LLVM для IndentWidth/,
      });
    async function applyValue() {
      await page.keyboard.press("Alt+Enter");
      await expect(action).toContainText("2");
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await applyValue();
    await expect(lines).toContainText("IndentWidth: 2 # local style");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines).toContainText("IndentWidth: twice # local style");
    await applyValue();
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(() => fs.readFile(style, "utf8"))
      .toBe(initialStyle.replace("twice", "2"));
    await openSource.click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(lines).toContainText("int main() { return 0; }");
    await expect(issue).toHaveCount(0);
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("[exit 0]", {
      timeout: 30000,
    });
    await expect
      .poll(() => fs.readFile(cpp, "utf8"))
      .toMatch(/int main\(\) \{ return 0; \}/);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
