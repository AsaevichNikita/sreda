import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("an imported C# project opens the restore error and repairs a duplicate MSBuild item without losing its metadata", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/sdk-project-ui-"));
  const root = path.join(base, "workspace"),
    dir = path.join(root, "модули", "Sample");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(root, "NuGet.Config"),
    "<configuration><packageSources><clear/></packageSources></configuration>",
  );
  const file = path.join(dir, "Sample.csproj");
  const manifest = [
    '<Project Sdk="Microsoft.NET.Sdk">',
    "  <PropertyGroup>",
    "    <TargetFramework>netten</TargetFramework>",
    "    <OutputType>Exe</OutputType>",
    "  </PropertyGroup>",
    "  <ItemGroup>",
    '    <Compile Include="Program.cs"><Link>Главная.cs</Link></Compile> <!-- пример -->',
    "  </ItemGroup>",
    "</Project>",
    "",
  ].join("\n");
  await fs.writeFile(file, manifest);
  await fs.writeFile(
    path.join(dir, "Program.cs"),
    'System.Console.OutputEncoding = new System.Text.UTF8Encoding(false);\nSystem.Console.WriteLine("сборка прошла");',
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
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
    const build = page.getByRole("button", { name: /^Собрать/ });
    const rows = page.locator(".problems-list > div");
    await build.click();
    const framework = rows.filter({
      hasText: "SDK не распознал целевую платформу",
    });
    await expect(framework).toContainText("Sample.csproj:3", {
      timeout: 20000,
    });
    await framework.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 3,");
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    const corrected = manifest.replace("netten", "net10.0");
    await page.keyboard.press("End");
    for (const _ of "</TargetFramework>") await page.keyboard.press("ArrowLeft");
    for (const _ of "netten") await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.insertText("net10.0");
    await expect(page.locator(".view-lines")).toContainText("<TargetFramework>net10.0</TargetFramework>");
    await page.keyboard.press("Control+F9");
    const duplicate = rows.filter({
      hasText: "SDK уже включил указанный файл",
    });
    await expect(duplicate).toContainText("Sample.csproj:7", {
      timeout: 30000,
    });
    await expect(
      duplicate.getByRole("button", { name: /Stack Overflow/ }),
    ).toBeVisible();
    await expect(framework).toHaveCount(0);
    const choice = page
      .getByRole("dialog")
      .getByRole("button", { name: /Заменить Include на Update/ });
    async function apply() {
      await duplicate.locator(".problem-row").click();
      await page.keyboard.press("Alt+Enter");
      await expect(choice).toBeFocused();
      await expect(choice).toContainText(
        '<Compile Update="Program.cs"><Link>Главная.cs</Link>',
      );
      await page.keyboard.press("Enter");
    }
    await apply();
    const lines = page.locator(".view-lines");
    await expect(lines).toContainText('<Compile Update="Program.cs">');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines).toContainText('<Compile Include="Program.cs">');
    await apply();
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText(
      /сборка прошла\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(duplicate).toHaveCount(0);
    expect(
      (await fs.readFile(file, "utf8")).replaceAll("\r\n", "\n").trimEnd(),
    ).toBe(corrected.replace("Compile Include", "Compile Update").trimEnd());
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
