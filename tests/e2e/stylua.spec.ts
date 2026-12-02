import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("formatting finds a Lua error in an unsaved script in a Maven project and Alt+Enter repairs it", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/stylua-ui-"));
  const root = path.join(base, "workspace");
  const dir = path.join(root, "скрипты");
  const file = path.join(dir, "пример.lua");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(root, "pom.xml"),
    "<project><modelVersion>4.0.0</modelVersion><groupId>local</groupId><artifactId>sample</artifactId><version>1</version></project>",
  );
  const initial = "return 1\n";
  await fs.writeFile(file, initial);
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    args: exe ? [] : ["."],
    cwd: exe ? path.dirname(exe) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^скрипты$/ })
      .click();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^пример\.lua$/ })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const lines = page.locator(".view-lines");
    const prefix = 'if "чай🌱" ';
    const invalid = prefix + '!= "" then return 1 end -- итог';
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText("-- проверка\n" + invalid);
    await page.keyboard.press("ControlOrMeta+Alt+l");
    const problem = page
      .locator(".problems-list > div")
      .filter({ hasText: "Для сравнения на неравенство в Lua" });
    await expect(problem).toContainText("пример.lua:2");
    await expect(
      problem.getByRole("button", { name: /Stack Overflow/ }),
    ).toBeVisible();
    await expect(lines).toContainText(invalid);
    await problem.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText(
      "Ln 2, Col " + (prefix.length + 1),
    );
    async function apply() {
      await page.keyboard.press("Alt+Enter");
      const choice = page
        .getByRole("dialog")
        .getByRole("button", { name: "Заменить != на ~=", exact: true });
      await expect(choice).toContainText(invalid.replace("!=", "~="));
      await choice.focus();
      await page.keyboard.press("Enter");
    }
    await apply();
    await expect(lines).toContainText(invalid.replace("!=", "~="));
    await expect(problem).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines).toContainText(invalid);
    await expect(problem).toHaveCount(1);
    await problem.locator(".problem-row").click();
    await apply();
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(lines).toContainText('if "чай🌱" ~= "" then');
    await expect(lines).not.toContainText(invalid.replace("!=", "~="));
    await expect(lines).toContainText("-- итог");
    await expect(problem).toHaveCount(0);
    expect(await fs.readFile(file, "utf8")).toBe(initial);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
