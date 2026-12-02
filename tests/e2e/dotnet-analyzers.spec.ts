import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("a CA1825 warning from a real C# build explains the allocation and offers a verified edit", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda", "dotnet-analyzer-ui-"));
  const root = path.join(base, "sample");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "sample.csproj"),
    '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>',
  );
  await fs.writeFile(
    path.join(root, ".editorconfig"),
    "root=true\n[*.cs]\ndotnet_diagnostic.CA1825.severity = warning\n",
  );
  const file = path.join(root, "Program.cs");
  await fs.writeFile(
    file,
    'using System;\nvar values = new int[0]; // data\nConsole.WriteLine("length = " + values.Length);\n',
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    cwd: exe ? path.dirname(exe) : process.cwd(),
    args: exe ? [] : ["."],
    env,
  });
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("sample");
    await page.keyboard.press("Control+F9");
    await expect(page.locator(".output-log")).toContainText("CA1825", {
      timeout: 45000,
    });
    await expect(page.locator(".output-log")).toContainText("[exit 0]");
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const warn = page
      .locator(".problems-list > div")
      .filter({ hasText: "Каждый вызов создаёт ещё один массив" });
    await expect(warn).toContainText("Program.cs:2");
    await expect(
      warn.getByText("Stack Overflow", { exact: false }),
    ).toBeVisible();
    await warn.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 2,");
    const fix = page
      .getByRole("dialog")
      .getByRole("button", { name: /Использовать общий пустой массив/ });
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".view-lines")).toContainText(
      "global::System.Array.Empty<int>(); // data",
    );
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.locator(".view-lines")).toContainText(
      "new int[0]; // data",
    );
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("length = 0", {
      timeout: 45000,
    });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(page.locator(".problems-list")).not.toContainText("CA1825");
    expect(await fs.readFile(file, "utf8")).toContain(
      "global::System.Array.Empty<int>(); // data",
    );
  } catch (error) {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) =>
        w.webContents.on("will-prevent-unload", (e) => e.preventDefault()),
      ),
    );
    throw error;
  } finally {
    await app.close();
  }
});
