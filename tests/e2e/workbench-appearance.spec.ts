import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("workbench themes and compact DevOps controls", async ({}, info) => {
  test.setTimeout(60_000);
  const project = info.outputPath("imported-project-with-a-long-workspace-name");
  const profile = info.outputPath("profile");
  const kubeconfig = info.outputPath("empty-kubeconfig.yaml");
  await Promise.all([
    fs.mkdir(project, { recursive: true }),
    fs.mkdir(profile, { recursive: true }),
  ]);
  await fs.writeFile(
    path.join(profile, "settings.json"),
    JSON.stringify({ locale: "ru", theme: "system" }),
  );
  await fs.writeFile(kubeconfig, "apiVersion: v1\nkind: Config\n");
  await fs.writeFile(
    path.join(project, "Demo.cs"),
    `using System;

namespace Demo;

public sealed class WorkspaceSummary
{
    // Readable comment
    public string Name { get; set; } = "Sreda";
    public int Count { get; set; } = 42;

    public void Print()
    {
        if (Count > 0)
        {
            Console.WriteLine($"{Name}: {Count} files");
        }
    }
}
`,
  );
  await fs.writeFile(
    path.join(project, "compose.yaml"),
    "services:\n  app:\n    image: nginx:alpine\n",
  );

  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    args: exe ? [] : [process.env.SREDA_TEST_APP ?? "."],
    env: {
      ...terminalTestEnvironment(),
      KUBECONFIG: kubeconfig,
      SREDA_WORKSPACE: project,
      SREDA_USER_DATA: profile,
    },
  });
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(1400, 880);
    });
    const appIcon = page.locator(".brand img");
    await expect(appIcon).toBeVisible();
    await expect.poll(() =>
      appIcon.evaluate(image => (image as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);
    const favicon = page.locator('link[rel="icon"]');
    expect(await favicon.evaluate(link => (link as HTMLLinkElement).href))
      .toBe(await appIcon.evaluate(image => (image as HTMLImageElement).src));
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const setAppearance = async (value: "dark" | "light") => {
      await app.evaluate(({ nativeTheme }, theme) => {
        nativeTheme.themeSource = theme;
      }, value);
      await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    };
    await page
      .locator(".tree-item")
      .getByText("Demo.cs", { exact: true })
      .click();
    const editor = page.locator('.monaco-editor[data-uri$="/Demo.cs"]');
    await expect(editor).toBeVisible();
    const dock = page.getByRole("complementary", { name: "Рабочие панели" });
    const divider = page.getByRole("separator", { name: "Ширина рабочих панелей" });
    const main = (await page.locator(".main-area").boundingBox())!;
    expect((await dock.boundingBox())!.x).toBeGreaterThanOrEqual(main.x + main.width - 1);
    await divider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(divider).toHaveAttribute("aria-valuenow", "306");
    await page.keyboard.press("ArrowRight");
    await expect(divider).toHaveAttribute("aria-valuenow", "290");
    await dock.getByRole("button", { name: "Git", exact: true }).click();
    await expect(dock.getByRole("button", { name: "Git", exact: true })).toHaveAttribute("aria-pressed", "true");
    await dock.getByRole("button", { name: "Проект", exact: true }).click();
    await expect(dock.getByRole("button", { name: "Проект", exact: true })).toHaveAttribute("aria-pressed", "true");
    for (const [theme, background, comment, keyword] of [
      ["dark", "rgb(30, 30, 30)", "rgb(104, 166, 88)", "rgb(86, 156, 214)"],
      ["light", "rgb(255, 255, 255)", "rgb(0, 112, 0)", "rgb(0, 0, 192)"],
    ] as const) {
      await setAppearance(theme);
      await expect(
        editor.locator(".monaco-editor-background").first(),
      ).toHaveCSS("background-color", background);
      await expect(
        editor.getByText("// Readable comment", { exact: true }),
      ).toHaveCSS("color", comment);
      await expect(
        editor.getByText("public", { exact: true }).first(),
      ).toHaveCSS("color", keyword);
      await page.screenshot({ path: info.outputPath(`editor-${theme}.png`) });
    }

    const newProject = button("Новый проект");
    await newProject.focus();
    await page.keyboard.press("Enter");
    const create = page.getByRole("dialog", { name: "Новый проект" });
    await expect(create.getByRole("textbox").first()).toBeFocused();
    const firstControl = create.getByRole("button").first();
    const lastControl = create.getByRole("button").last();
    await lastControl.focus();
    await page.keyboard.press("Tab");
    await expect(firstControl).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(lastControl).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(create).toBeHidden();
    await expect(newProject).toBeFocused();

    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await page.keyboard.type("System.Console.WriteL");
    await page.keyboard.press("Control+Space");
    const activeSuggestion = page.locator(".suggest-widget.visible .monaco-list-row.focused");
    await expect(activeSuggestion).toContainText("WriteLine");
    await expect(activeSuggestion).toHaveCSS("color", "rgb(37, 35, 42)");
    await expect(activeSuggestion.locator(".label-name .highlight").first()).toHaveCSS("color", "rgb(93, 57, 142)");
    await page.screenshot({ path: info.outputPath("completion-light.png") });
    await page.keyboard.press("Escape");

    await page.locator(".tree-item").getByText("compose.yaml", { exact: true }).click();
    await expect(page.locator('.monaco-editor[data-uri$="/compose.yaml"]')).toBeVisible();
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await page.keyboard.type("# Added comment");
    await button("Сравнить с файлом на диске").click();
    const diff = page.locator(".diff-view .modified");
    for (const [theme, color] of [
      ["dark", "rgb(104, 166, 88)"],
      ["light", "rgb(0, 112, 0)"],
    ] as const) {
      await setAppearance(theme);
      await expect(diff.getByText("# Added comment", { exact: true })).toHaveCSS("color", color);
      await expect(diff.locator(".line-insert").first()).toBeVisible();
      await page.screenshot({ path: info.outputPath(`diff-${theme}.png`) });
    }
    await page.locator(".diff-toolbar").getByRole("button", { name: "×" }).click();

    await newProject.focus();
    await page.keyboard.press("Enter");
    const unsaved = page.getByRole("dialog", { name: "Есть несохранённые изменения" });
    const cancel = unsaved.getByRole("button", { name: "Отмена" });
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Alt+F12");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(unsaved).toBeHidden();
    await expect(newProject).toBeFocused();
    await expect(page.locator('.monaco-editor[data-uri$="/compose.yaml"]').getByText("# Added comment", { exact: true })).toBeVisible();
    expect(await fs.readFile(path.join(project, "compose.yaml"), "utf8")).not.toContain("# Added comment");

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(900, 600);
    });
    await expect(page.locator(".topbar .toolbar-actions")).toBeInViewport({
      ratio: 1,
    });
    await expect(appIcon).toBeInViewport({ ratio: 1 });
    const toolbar = page.locator(".topbar");
    const accessibleSettings = toolbar.locator(".toolbar-actions button").last();
    await accessibleSettings.focus();
    await expect(accessibleSettings).toBeInViewport({ ratio: 1 });
    expect(await toolbar.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(
      await toolbar.evaluate(el => el.clientWidth),
    );
    await button("DevOps").click();
    await page.getByLabel("Среда", { exact: true }).selectOption("kubernetes");
    const settings = button("Настройки карты");
    const compare = button("Сравнить");
    await expect(button("Выбрать kubeconfig")).toBeInViewport({ ratio: 1 });
    await expect(button("Сравнить YAML с кластером")).toBeHidden();
    await settings.focus();
    await page.keyboard.press("Enter");
    await expect(button("Проверить подключение")).toBeVisible();
    const settingsBounds = (await settings.boundingBox())!;
    const optionsBounds = (await page.locator("#map-options").boundingBox())!;
    expect(optionsBounds.y).toBeGreaterThanOrEqual(
      settingsBounds.y + settingsBounds.height,
    );
    expect(Math.abs(optionsBounds.x - settingsBounds.x)).toBeLessThan(160);
    await page.getByLabel("Наблюдение").selectOption("hubble");
    await button("Применить наблюдение").click();
    const map = page.getByRole("region", { name: "Карта инфраструктуры" });
    await expect(map.locator("#map-relay-error")).toContainText(
      "Укажите адрес Hubble Relay",
    );
    await expect(page.getByLabel("Адрес Hubble Relay")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button("Проверить подключение")).toBeHidden();
    await expect(button("Выбрать kubeconfig")).toBeVisible();
    await compare.click();
    await expect(button("Сравнить YAML с кластером")).toBeVisible();
    const bounds = await page.locator("#map-compare").boundingBox();
    const viewport = await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
    }));
    expect(bounds).toBeTruthy();
    const compareBounds = (await compare.boundingBox())!;
    expect(bounds!.y).toBeGreaterThanOrEqual(
      compareBounds.y + compareBounds.height,
    );
    expect(Math.abs(bounds!.x - compareBounds.x)).toBeLessThan(160);
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
    await page.keyboard.press("Escape");
    await expect(button("Сравнить YAML с кластером")).toBeHidden();
    await expect(compare).toBeFocused();
    await page.getByLabel("Источник карты").selectOption("local");
    await expect(
      page.locator(".devops-node").getByText("app", { exact: true }),
    ).toBeVisible();
    await setAppearance("light");
    await expect(map).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.screenshot({ path: info.outputPath("devops-light.png") });
    await setAppearance("dark");
    await expect(map).toHaveCSS("background-color", "rgb(30, 30, 30)");
    await page.screenshot({ path: info.outputPath("devops-dark.png") });
    await compare.click();
    await button("Сравнить YAML с кластером").click();
    await expect(button("Сравнить YAML с кластером")).toBeHidden();
    await expect(map.getByRole("alert")).toContainText(
      "нет ресурсов Kubernetes для сравнения",
    );
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
});
