import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("a Python file in a Maven project shows Pyright examples and applies an unused import fix", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/pyright-example-window-"));
  const root = path.join(base, "смешанный проект");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "pom.xml"),
    "<project><modelVersion>4.0.0</modelVersion><groupId>local</groupId><artifactId>demo</artifactId><version>1</version></project>",
  );
  const file = path.join(root, "helpers.py");
  const text = [
    "# pyright: reportUnusedImport=warning",
    "import math",
    "def label(value: str | None) -> str:",
    "    return value.strip()",
    "",
  ].join("\n");
  await fs.writeFile(file, text);
  await fs.writeFile(
    path.join(root, "inventory.pyi"),
    "# pyright: reportInvalidStubStatement=warning\nsize: int\nprint(size)\n",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    cwd: exe ? path.dirname(exe) : process.cwd(),
    args: exe ? [] : ["."],
    env,
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^helpers\.py$/ })
      .click();
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const rows = page.locator(".problems-list > div");
    const optional = rows.filter({ hasText: "Перед обращением к атрибуту" });
    await expect(optional).toBeVisible({ timeout: 30000 });
    await optional.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Пример исправления", { exact: true }).click();
    await expect(dialog.locator("details[open] pre").first()).toContainText(
      "return value.strip()",
    );
    await expect(dialog.locator("details[open] pre").nth(1)).toContainText(
      "if value is None:",
    );
    await page.keyboard.press("Escape");
    expect(await fs.readFile(file, "utf8")).toBe(text);
    const unused = rows.filter({
      has: page.getByRole("button", { name: /Import "math" is not accessed/ }),
    });
    await expect(unused).toContainText(
      "Импортированное имя нигде не используется",
    );
    await unused.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const remove = dialog.getByRole("button", {
      name: /(?:[Уу]далить|[Rr]emove).*math/,
    });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(unused).toHaveCount(0);
    await expect(optional).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(unused).toHaveCount(1);
    await page
      .locator(".tree-item")
      .filter({ hasText: /^inventory\.pyi$/ })
      .click();
    const stub = rows.filter({
      hasText: "В файле описания типов находится исполняемая инструкция",
    });
    await expect(stub).toBeVisible();
    await stub.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    await dialog.getByText("Пример исправления", { exact: true }).click();
    await expect(dialog.locator("details[open] code").first()).toHaveText(
      "inventory.pyi",
    );
    await expect(dialog.locator("details[open] pre").nth(1)).toHaveText(
      "size: int",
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
