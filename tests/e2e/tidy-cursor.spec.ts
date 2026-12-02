import {test, expect, _electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Alt+Enter repairs the selected assertion in a dirty CRLF buffer", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/tidy-cursor-"));
  const root = path.join(base, "лабораторная");
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, "compile_flags.txt"), "-std=c++20\n");
  const original = '/* код 🔎 */ static_assert(true, ""); static_assert(true, /* оставить */ "");';
  const file = path.join(root, "main.cpp");
  await fs.writeFile(file, original + "\r\nint main() {}\r\n");
  const env = {...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath, args:executablePath ? [] : ["."], env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow();
    await page.locator(".tree-item").getByText("main.cpp", {exact:true}).click();
    const editor = page.getByRole("textbox", {name:"Code editor"});
    await expect(page.locator(".monaco-editor .view-lines")).toContainText("оставить");
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Shift+a");
    await page.getByRole("button", {name:"Настроить проверки C/C++ (clang-tidy)"}).click();
    await expect(page.locator(".editor-tab.selected")).toHaveText(".clang-tidy");
    expect(await fs.readFile(path.join(root,".clang-tidy"),"utf8")).toContain("modernize-unary-static-assert");
    await page.locator(".editor-tab").filter({hasText:"main.cpp"}).click();
    await expect(page.locator(".monaco-editor .view-lines")).toContainText("оставить");
    await editor.focus();
    await page.keyboard.press("Control+Home");
    await page.keyboard.insertText("/* набрано */ ");
    await expect(page.locator(".editor-tab.selected .dirty-dot")).toBeVisible();
    await page.getByRole("button", {name:/^Проблемы/}).click();
    const rows = page.locator(".problems-list .problem-row").filter({hasText:"static_assert"});
    await expect(rows).toHaveCount(2);
    await rows.last().click();
    await editor.focus();
    await page.keyboard.press("Alt+Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("button:has(svg.lucide-wrench)").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(rows).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(async () => (await fs.readFile(file,"utf8")).split(/\r?\n/)[0])
      .toMatch(/^\/\* набрано \*\/ .*static_assert\(true, ""\); static_assert\(true\s*\/\* оставить \*\/\s*\);$/u);
    await page.getByRole("button", {name:"Запустить", exact:true}).click();
    await expect(page.locator(".output-log")).toContainText(/main(?:\.exe)?\s+\[exit 0\]\s*$/);
  } finally {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(()=>{});
    await app.close();
  }
});
