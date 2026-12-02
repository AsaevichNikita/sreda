import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Go editor selects the exact test and exposes navigation and project tree controls", async () => {
  test.setTimeout(180_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/go-navigation-")),
    root = path.join(base, "project");
  const pkg = path.join(root, "calc");
  await fs.mkdir(pkg, { recursive: true });
  await fs.writeFile(
    path.join(root, "go.mod"),
    "module example.test/nav\n\ngo 1.22\n",
  );
  await fs.writeFile(
    path.join(pkg, "sum.go"),
    "package calc\n\nfunc Sum(a,b int) int { return a+b }\n\ntype Adder interface { Add(a,b int) int }\n",
  );
  await fs.writeFile(
    path.join(pkg, "addition.go"),
    "package calc\n\ntype Arithmetic struct{}\nfunc (Arithmetic) Add(a,b int) int { return a+b }\n",
  );
  await fs.writeFile(
    path.join(pkg, "sum_test.go"),
    'package calc\nimport "testing"\n\nfunc TestSum(t *testing.T) {\n if Sum(15,15)!=30 { t.Fatal("wrong sum") }\n}\n\nfunc TestSumExtra(t *testing.T) { t.Log("extra-ran") }\n\nfunc BenchmarkSum(b *testing.B) { for i:=0;i<b.N;i++ { Sum(1,i) } }\n',
  );
  await fs.writeFile(
    path.join(pkg, "separate_test.go"),
    'package calc\nimport "testing"\nfunc TestOther(t *testing.T){t.Fatal("unrelated test ran")}\n',
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
    GOPROXY: "off",
    GOSUMDB: "off",
    GOTOOLCHAIN: "local",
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
    const page = await app.firstWindow(),
      tree = page.locator(".tree-item");
    await tree.filter({ hasText: /^calc$/ }).click();
    await tree.filter({ hasText: /^sum_test.go$/ }).click();
    const icon = page.locator(".glyph-margin-widgets .sreda-test-glyph");
    await expect(icon).toHaveCount(3, { timeout: 60000 });
    await icon.first().click();
    const log = page.locator(".output-log");
    await expect(log).toContainText("--- PASS: TestSum ", { timeout: 30000 });
    await expect(log).toContainText("[tests exit 0]");
    await expect(log).not.toContainText("=== RUN   TestSumExtra");
    await expect(log).not.toContainText("=== RUN   TestOther");
    await page.getByRole("button", { name: /Структура файла/ }).click();
    const picker = page.locator(".quick-input-widget:visible");
    await expect(picker).toContainText("TestSumExtra");
    await picker.locator("input").fill("@TestSumExtra");
    await page.keyboard.press("Enter");
    await expect(picker).toHaveCount(0);
    await page.keyboard.press("Control+Shift+F10");
    await expect(log).toContainText("--- PASS: TestSumExtra ", {
      timeout: 30000,
    });
    await expect(log).not.toContainText("=== RUN   TestOther");
    await page.getByRole("button", { name: /Перейти между Go-файлом/ }).click();
    await expect(page.locator(".editor-tab.selected")).toHaveText("sum.go");
    await page.getByRole("button", { name: "Свернуть все папки" }).click();
    await expect(tree.filter({ hasText: /^sum.go$/ })).toHaveCount(0);
    await page
      .getByRole("button", { name: "Показать открытый файл в дереве" })
      .click();
    await expect(tree.filter({ hasText: /^sum.go$/ })).toHaveClass(/selected/);
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("Control+F12");
    await expect(picker).toContainText("Sum");
    await picker.locator("input").fill("@Sum");
    await expect(picker.locator(".monaco-list-row.focused")).toContainText(
      "Sum",
    );
    await page.keyboard.press("Enter");
    await expect(picker).toHaveCount(0);
    await page.getByRole("button", { name: /Найти использования/ }).click();
    await expect(page.locator(".reference-zone-widget")).toContainText(
      "sum_test.go",
      { timeout: 15000 },
    );
    await page.keyboard.press("Escape");
    await editor.focus();
    await page.keyboard.press("Control+Shift+t");
    await expect(page.locator(".editor-tab.selected")).toHaveText(
      "sum_test.go",
    );
    await expect(icon).toHaveCount(3);
    await icon.last().click();
    await expect(log).toContainText("ns/op", { timeout: 30000 });
    await expect(log).not.toContainText("=== RUN   TestOther");
    await editor.focus();
    await page.keyboard.press("Control+Home");
    await page
      .getByRole("button", { name: /Запустить Go-тест под курсором/ })
      .click();
    await expect(log).toContainText(
      "-run ^(TestSum|TestSumExtra)$ -bench ^(BenchmarkSum)$",
    );
    await expect
      .poll(
        async () => (await log.innerText()).split("[tests exit 0]").length - 1,
        {timeout:60000},
      )
      .toBe(4);
    await expect(log).not.toContainText("=== RUN   TestOther");
    await page.getByRole("button", { name: /Перейти между Go-файлом/ }).click();
    await page.getByRole("button", { name: /Структура файла/ }).click();
    await picker.locator("input").fill("@Adder");
    await expect(picker.locator(".monaco-list-row.focused")).toContainText(
      "Adder",
    );
    await page.keyboard.press("Enter");
    await expect(picker).toHaveCount(0);
    await page.getByRole("button", { name: /Перейти к реализации/ }).click();
    await expect(page.locator(".editor-tab.selected")).toHaveText(
      "addition.go",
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
