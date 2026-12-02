import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("CMake list index warning in an included file survives Run and can be fixed with the keyboard", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/cmake-policy-ui-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "CMakeLists.txt"),
    "cmake_minimum_required(VERSION 3.10)\nproject(sample C)\ninclude(choices.cmake)\nadd_executable(sample main.c)\n",
  );
  await fs.writeFile(
    path.join(root, "main.c"),
    '#include <stdio.h>\nint main(void) { puts("cmake-ready"); return 0; }\n',
  );
  const input = path.join(root, "choices.cmake");
  const original =
    'set(items zero one two)\nlist(GET items "2junk" selected) # выбор\nif(NOT selected STREQUAL "two")\n message(FATAL_ERROR "wrong item")\nendif()\n';
  await fs.writeFile(input, original);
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
    const run = page.getByRole("button", { name: "Запустить", exact: true });
    await expect(
      page.getByRole("combobox", {name:"Цель сборки"}),
    ).toHaveValue("sample");
    await run.click();
    await expect(page.locator(".output-log")).toContainText("cmake-ready", {
      timeout: 30000,
    });
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    await problems.click();
    const issue = page
      .locator(".problems-list > div")
      .filter({ hasText: "CMP0121" });
    await expect(issue).toHaveCount(1);
    await expect(issue).toContainText("choices.cmake:2");
    await expect(issue).toContainText("Индекс списка должен быть целым");
    await issue.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 2,");
    const editorLines = page.locator(".view-lines");
    async function repair() {
      await page.keyboard.press("Alt+Enter");
      const action = page
        .getByRole("dialog")
        .getByRole("button", { name: "Использовать индекс 2" });
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await repair();
    await expect(editorLines).toContainText('items "2" selected');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorLines).toContainText('items "2junk" selected');
    await repair();
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(() => fs.readFile(input, "utf8"))
      .toBe(original.replace("2junk", "2"));
    await run.click();
    await expect(run).toBeEnabled({ timeout: 30000 });
    await problems.click();
    await expect(issue).toHaveCount(0);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
