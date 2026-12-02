import {
  _electron as electron,
  expect,
  test,
  type Locator,
} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

async function menuSurface(menu: Locator) {
  return menu.evaluate(
    (el) => getComputedStyle(el.parentElement!).backgroundColor,
  );
}

async function textContrast(label: Locator) {
  return label.evaluate((el) => {
    const channels = (css: string) => css.match(/[\d.]+/g)!.map(Number);
    const luminance = (rgb: number[]) =>
      rgb.slice(0, 3).reduce((sum, value, i) => {
        const s = value / 255;
        return (
          sum +
          [0.2126, 0.7152, 0.0722][i] *
            (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    const ink = channels(getComputedStyle(el).color);
    let opacity = ink[3] ?? 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const bg = channels(style.backgroundColor);
      if ((bg[3] ?? 1) === 1) {
        const blended = ink
          .slice(0, 3)
          .map((v, i) => v * opacity + bg[i] * (1 - opacity));
        const a = luminance(blended),
          b = luminance(bg);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      }
      opacity *= Number(style.opacity);
    }
    return 0;
  });
}

test("right-click on a selection keeps editor commands readable and usable in both themes", async ({}, info) => {
  await fs.mkdir(path.resolve(".sreda"), { recursive: true });
  const base = await fs.mkdtemp(path.resolve(".sreda/editor-menu-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "compose.yaml"),
    "services:\n  web:\n    image: nginx\n    ports:\n      - '8080:80'\n",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    env,
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: "compose.yaml" })
      .click();
    const line = page.locator(".view-lines .view-line").first();
    const menus = page.locator(".monaco-menu:visible");
    for (const theme of ["dark", "light"] as const) {
      await app.evaluate(({ nativeTheme }, mode) => {
        nativeTheme.themeSource = mode;
      }, theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const surface =
        theme === "dark" ? "rgb(43, 48, 60)" : "rgb(255, 255, 255)";
      await line.click({ position: { x: 24, y: 8 } });
      await page.keyboard.press("ControlOrMeta+a");
      await line.click({ button: "right", position: { x: 24, y: 8 } });
      await expect(page.locator(".selected-text").first()).toBeVisible();
      const menu = menus.first();
      await expect.poll(() => menuSurface(menu)).toBe(surface);
      const command = menu.getByRole("menuitem", { name: /Go to Symbol/ });
      await expect
        .poll(() => textContrast(command.locator(".action-label")))
        .toBeGreaterThanOrEqual(4.5);
      await expect
        .poll(() => textContrast(command.locator(".keybinding")))
        .toBeGreaterThanOrEqual(4.5);
      await command.hover();
      await expect(command.locator("..")).toHaveClass(/focused/);
      await expect(command).toHaveCSS(
        "background-color",
        theme === "dark" ? "rgb(67, 84, 122)" : "rgb(220, 229, 255)",
      );
      expect(
        await textContrast(command.locator(".action-label")),
      ).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({
        path: info.outputPath("context-menu-" + theme + ".png"),
      });
      const peek = menu.getByRole("menuitem", { name: "Peek", exact: true });
      await peek.click();
      await expect(peek).toHaveAttribute("aria-expanded", "true");
      const submenu = menus.nth(1);
      await expect.poll(() => menuSurface(submenu)).toBe(surface);
      expect(
        await textContrast(submenu.locator(".action-label").first()),
      ).toBeGreaterThanOrEqual(4.5);
      await page.keyboard.press("ArrowLeft");
      await expect(submenu).toHaveCount(0);
      await command.click();
      await expect(page.locator(".quick-input-widget:visible")).toBeVisible();
      await expect(menus).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((win) => win.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
