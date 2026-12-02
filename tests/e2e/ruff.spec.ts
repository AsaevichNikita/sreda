import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Ruff previews a behavior-changing Python edit in an imported folder and undo restores the source", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/ruff-ui-")),
    root = path.join(base, "sample");
  await fs.mkdir(root);
  const file = path.join(root, "main.py"),
    original =
      'try:\n    int("x")\nexcept ValueError:\n    pass\nvalue = "чай"\nprint("%s" % (value,))\n';
  await fs.writeFile(file, original);
  const whitespaceFile = path.join(root, "spacing.py");
  const whitespace = 'label = "🙂"   \nprint(label)';
  await fs.writeFile(whitespaceFile, whitespace);
  await fs.writeFile(
    path.join(root, "ruff.toml"),
    '[lint]\nselect = ["UP031", "SIM105", "W291", "W292"]\n',
  );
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
      .filter({ hasText: /^main\.py$/ })
      .click();
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    await problems.click();
    const rule = page
      .locator(".problems-list > div")
      .filter({ hasText: "UP031" });
    await expect(rule).toContainText("форматирование оператором %");
    await expect(
      rule.getByRole("button", { name: /Разбор на Stack Overflow/ }),
    ).toBeVisible();
    await rule.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 6,");
    const fix = page
      .getByRole("dialog")
      .getByRole("button", {
        name: /Заменить форматирование через %.*может изменить поведение/,
      });
    const apply = async () => {
      await page.keyboard.press("Alt+Enter");
      await expect(fix.locator("code")).toContainText("→");
      await fix.click();
    };
    await apply();
    await expect(page.locator(".view-lines")).toContainText(".format(");
    await expect(rule).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rule).toHaveCount(1);
    await rule.locator(".problem-row").click();
    await apply();
    const suppression = page
      .locator(".problems-list > div")
      .filter({ hasText: "SIM105" });
    await suppression.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const multi = page
      .getByRole("dialog")
      .getByRole("button", {
        name: /contextlib\.suppress.*может изменить поведение/,
      });
    await expect(multi.locator("code")).toContainText("import contextlib");
    await multi.click();
    await expect(suppression).toHaveCount(0);
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      /чай\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    const saved = await fs.readFile(file, "utf8");
    expect(saved).toMatch(
      /^import contextlib\r?\n[\s\S]*with contextlib\.suppress\(ValueError\):/,
    );
    expect(saved).toContain(".format(");

    await page.locator(".tree-item").filter({hasText:/^spacing\.py$/}).click();
    await problems.click();
    const trailing = page.locator(".problems-list > div").filter({hasText:"W291"});
    const newline = page.locator(".problems-list > div").filter({hasText:"W292"});
    await expect(trailing).toContainText("В конце строки остались пробелы");
    await expect(newline).toContainText("spacing.py:2");
    await trailing.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const removeSpaces=page.getByRole("dialog").getByRole("button",{name:/Remove trailing whitespace/});
    await expect(removeSpaces.locator("code")).toContainText('"   "');
    await removeSpaces.click();
    await expect(trailing).toHaveCount(0);
    await newline.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const addNewline=page.getByRole("dialog").getByRole("button",{name:/Add trailing newline/});
    await expect(addNewline.locator("code")).toContainText('\\n');
    await addNewline.click();
    await expect(newline).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(()=>fs.readFile(whitespaceFile,"utf8")).toBe('label = "🙂"\nprint(label)\n');
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
