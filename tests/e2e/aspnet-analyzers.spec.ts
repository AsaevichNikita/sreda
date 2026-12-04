import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

for (const append of [true, false]) {
  test(
    "ASP0019 " +
      (append ? "appends to" : "replaces") +
      " an existing HTTP response header",
    async () => {
      const base = await fs.mkdtemp(
        path.resolve(".sreda", "aspnet-header-ui-"),
      );
      const root = path.join(base, "web");
      await fs.mkdir(root);
      await fs.writeFile(
        path.join(root, "web.csproj"),
        '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><NuGetAudit>false</NuGetAudit></PropertyGroup></Project>',
      );
      const file = path.join(root, "Program.cs");
      const original =
        'ctx.Response.Headers.Add("X-Example", "new"); // комментарий';
      await fs.writeFile(
        file,
        [
          "var ctx = new DefaultHttpContext();",
          'ctx.Response.Headers["X-Example"] = "existing";',
          original,
          'Console.WriteLine("RESULT=" + string.Join("|", ctx.Response.Headers["X-Example"].ToArray()) + "!");',
          "",
        ].join("\n"),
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
        env: env as Record<string, string>,
      });
      try {
        const page = await app.firstWindow();
        await expect(
          page.getByRole("combobox", { name: "Цель сборки" }),
        ).toHaveValue("web", { timeout: 45000 });
        await page.keyboard.press("Control+F9");
        const log = page.locator(".output-log");
        await expect(log).toContainText("[exit 0]", { timeout: 45000 });
        await page.getByRole("button", { name: /^Проблемы/ }).click();
        const row = page
          .locator(".problems-list > div")
          .filter({ hasText: "Add выбрасывает исключение" });
        await expect(row).toContainText("Program.cs:3");
        await row.locator(".problem-row").click();
        await expect(page.locator(".statusbar")).toContainText("Ln 3,");
        const dialog = page.getByRole("dialog");
        const keep = dialog.getByRole("button", {
          name: /Добавить значение, сохранив прежние/,
        });
        const replace = dialog.getByRole("button", {
          name: /Заменить значения заголовка/,
        });
        const choose = async () => {
          await page.keyboard.press("Alt+Enter");
          await expect(keep).toBeFocused();
          if (!append) await page.keyboard.press("ArrowDown");
          await expect(append ? keep : replace).toBeFocused();
          await page.keyboard.press("Enter");
        };
        await choose();
        const expected = append
          ? 'Append(ctx.Response.Headers, "X-Example", "new"); // комментарий'
          : 'Headers["X-Example"] = "new"; // комментарий';
        await expect(page.locator(".view-lines")).toContainText(expected);
        await page.keyboard.press("ControlOrMeta+Z");
        await expect(page.locator(".view-lines")).toContainText(original);
        await choose();
        await page
          .getByRole("button", { name: "Запустить", exact: true })
          .click();
        await expect(log).toContainText(
          append ? "RESULT=existing|new!" : "RESULT=new!",
          { timeout: 45000 },
        );
        await page.getByRole("button", { name: /^Проблемы/ }).click();
        await expect(page.locator(".problems-list")).not.toContainText(
          "ASP0019",
        );
        expect(await fs.readFile(file, "utf8")).toContain(expected);
      } finally {
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().forEach((w) =>
            w.webContents.on("will-prevent-unload", (e) => e.preventDefault()),
          ),
        );
        await app.close();
      }
    },
  );
}
