import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("C++ compiler note and native Clang repair reach Problems and Alt+Enter", async () => {
  const base = await fs.mkdtemp(
    path.join(process.cwd(), ".sreda", "cpp-diagnostics-ui-"),
  );
  const root = path.join(base, "project");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "CMakeLists.txt"),
    "cmake_minimum_required(VERSION 3.20)\nproject(example LANGUAGES CXX)\nadd_executable(example main.cpp)\ntarget_compile_options(example PRIVATE -Werror=sizeof-array-argument)\n",
  );
  const file = path.join(root, "main.cpp");
  const text = [
    "#include <cstdio>",
    "enum Shade { light dark };",
    "unsigned long long bytes(const int data[3]) { return sizeof(data); }",
    'int main() { int values[3] = {}; std::printf("%d\\n", bytes(values) == sizeof(values)); }',
    "",
  ].join("\n");
  await fs.writeFile(file, text);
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
    await page
      .locator(".tree-item")
      .filter({ hasText: /^main\.cpp$/ })
      .click();
    await expect(page.getByRole("button", { name: /^Ошибки:/ })).not.toHaveText(
      "0",
    );
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Alt+Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".diagnostic-explanation")).toContainText(
      "Вставить «,",
    );
    const action = dialog.getByRole("button", { name: /^Вставить «,/ });
    await expect(action).toHaveCount(1);
    await action.click();
    await page.keyboard.press("ControlOrMeta+S");
    await expect
      .poll(() => fs.readFile(file, "utf8"))
      .toMatch(/light\s*,\s*dark/);
    await page.getByRole("button", { name: "Собрать (Ctrl+F9)" }).click();
    const built = page
      .locator(".problems-list > div")
      .filter({
        has: page.locator(".problem-row", {
          hasText: /\[-Werror,-Wsizeof-array-argument\]/,
        }),
      });
    await expect(built).toContainText("число элементов", { timeout: 20000 });
    await expect(built.locator("li")).toContainText(
      /main\.cpp:3:\d+.*declared here/i,
    );
    await expect(
      built.getByRole("button", { name: /Разбор на Stack Overflow/ }),
    ).toBeVisible();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(
      text
        .replace("light dark", "light, dark")
        .replace("int data[3]", "int (&data)[3]"),
    );
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      /\n1\s+\[exit 0\]/,
      { timeout: 20000 },
    );
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
