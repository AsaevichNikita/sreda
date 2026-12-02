import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Go explains a missing comma while typing and repairs an unsaved line with a comment", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/go-syntax-ui-")),
    root = path.join(base, "sample");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "go.mod"),
    "module example.local/demo\n\ngo 1.23\n",
  );
  const file = path.join(root, "main.go");
  const initial =
    'package main\n\nvar names = []string{\n "чай", // label\n}\n\nfunc main(){println(names[0])}\n';
  await fs.writeFile(file, initial);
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
    const editor = page.getByRole("textbox", { name: "Code editor" }),
      lines = page.locator(".view-lines");
    await page
      .locator(".tree-item")
      .filter({ hasText: /^main\.go$/ })
      .click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(initial.replace('"чай",', '"чай"'));
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const problem = page
      .locator(".problems-list > div")
      .filter({ hasText: "запятую после последнего элемента" });
    await expect(problem).toHaveCount(1, { timeout: 30000 });
    await expect(problem).toContainText("main.go:4");
    await expect(
      problem.getByRole("button", { name: /Stack Overflow/ }),
    ).toBeVisible();
    await problem.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 4,");
    const fix = page
      .getByRole("dialog")
      .getByRole("button", {
        name: /Поставить запятую перед переносом строки/,
      });
    async function apply() {
      await page.keyboard.press("Alt+Enter");
      await expect(fix).toHaveCount(1);
      await expect(fix).toContainText('"чай", // label');
      await fix.click();
    }
    await apply();
    await expect(lines).toContainText('"чай", // label');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines).toContainText('"чай" // label');
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(problem).toContainText("gofmt");
    await problem.locator(".problem-row").click();
    await apply();
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(problem).toHaveCount(0);
    const run = page.getByRole("button", { name: "Запустить", exact: true });
    await run.click();
    await expect(page.locator(".output-log")).toContainText(
      /чай\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    expect(await fs.readFile(file, "utf8")).toContain('"чай", // label');
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
