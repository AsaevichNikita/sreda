import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { ToolRegistry } from "../../src/main/tools";
import {
  configureNugetExample,
  initNugetFeed,
  nugetProjects,
} from "../../scripts/diagnostics/nuget-projects";

test("a successful package restore exposes the selected version as a reversible fix in an imported C# project", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/nuget-ui-"));
  const root = path.join(base, "проекты");
  await fs.mkdir(root);
  const tools = new ToolRegistry(() => ({
    locale: "ru",
    theme: "system",
    tools: {},
    recent: [],
    fontSize: 14,
  }));
  const feed = await initNugetFeed(base, await tools.require("dotnet"));
  const sample = nugetProjects().find((x) => x.code === "NU1603")!;
  const file = path.join(root, "App.csproj");
  await configureNugetExample(sample.code, root, feed);
  await fs.writeFile(file, sample.bad);
  await fs.writeFile(
    path.join(root, "Program.cs"),
    'System.Console.WriteLine("nuget-" + Samples.Msg.Value);',
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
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
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    const output = page.locator(".output-log");
    await expect(output).toContainText(/nuget-package\s+\[exit 0\]/, {
      timeout: 30000,
    });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const row = page
      .locator(".problems-list > div")
      .filter({ hasText: "NuGet выбрал другую версию" });
    await expect(row).toHaveCount(1);
    await row.locator(".problem-row").click();
    await expect(page.locator(".view-lines")).toContainText('Version="0.8.0"');
    const choice = page
      .getByRole("dialog")
      .getByRole("button", {
        name: /Указать выбранную при восстановлении версию 1\.0\.0/,
      });
    async function apply() {
      await page.keyboard.press("Alt+Enter");
      await expect(choice).toBeFocused();
      await expect(choice).toContainText('Version="1.0.0"');
      await page.keyboard.press("Enter");
    }
    await apply();
    await expect(page.locator(".view-lines")).toContainText('Version="1.0.0"');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(".view-lines")).toContainText('Version="0.8.0"');
    await row.locator(".problem-row").click();
    await apply();
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(output).toContainText(/nuget-package\s+\[exit 0\]/, {
      timeout: 30000,
    });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(row).toHaveCount(0);
    expect(
      (await fs.readFile(file, "utf8")).replaceAll("\r\n", "\n").trimEnd(),
    ).toBe(sample.good.trimEnd());
  } finally {
    await app.close();
  }
});
