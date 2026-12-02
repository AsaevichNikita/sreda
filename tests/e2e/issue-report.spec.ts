import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("a signed-in browser can receive a masked screenshot and diagnostics from the report button", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/report-ui-"));
  const project = path.join(base, "private-project-name");
  await fs.mkdir(project);
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const env = terminalTestEnvironment();
  // Model an installation with browser login and no GitHub CLI on PATH.
  for (const key of Object.keys(env))
    if (key.toLowerCase() === "path") delete env[key];
  env.PATH =
    process.platform === "win32"
      ? path.join(env.SystemRoot || "C:\\Windows", "System32")
      : base;
  const app = await electron.launch({
    executablePath: packaged,
    args: packaged ? [] : ["."],
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env: {
      ...env,
      SREDA_WORKSPACE: project,
      SREDA_USER_DATA: path.join(base, "profile"),
    },
  });
  try {
    const page = await app.firstWindow();
    const button = page.getByRole("button", { name: "Сообщить об ошибке" });
    await expect(button).toBeVisible();
    await app.evaluate(({ clipboard, shell }) => {
      const state = globalThis as typeof globalThis & {
        reportTest?: { url: string; image: number };
      };
      state.reportTest = { url: "", image: 0 };
      clipboard.write = async (items) => {
        const blob = await items[0].getType("image/png");
        state.reportTest!.image = blob.size;
      };
      shell.openExternal = async (url) => {
        state.reportTest!.url = url;
      };
    });
    // The bright marker simulates sensitive foreground text in an inspector.
    await page.evaluate(() => {
      const node = document.createElement("div");
      node.id = "screenshot-marker";
      node.textContent = "PRIVATE";
      node.style.cssText =
        "position:fixed;left:5px;top:80px;width:220px;height:80px;z-index:10000;background:black;color:magenta;font:bold 48px monospace;pointer-events:none";
      document.body.append(node);
    });
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Сообщить об ошибке" });
    await expect(dialog).toBeVisible();
    const preview = dialog.getByRole("img");
    await expect(preview).toHaveAttribute("src", /^data:image\/jpeg;base64,/);
    const pink = await preview.evaluate(async (el) => {
      const img = el as HTMLImageElement;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const ratio = canvas.width / window.innerWidth;
      const pixels = ctx.getImageData(
        Math.round(5 * ratio),
        Math.round(80 * ratio),
        Math.round(215 * ratio),
        Math.round(75 * ratio),
      ).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 150 && pixels[i + 1] < 100 && pixels[i + 2] > 150)
          count++;
      return count;
    });
    expect(pink).toBe(0);
    expect(
      await page
        .locator("#screenshot-marker")
        .evaluate((el) => getComputedStyle(el).color),
    ).toBe("rgb(255, 0, 255)");
    const note = "Проверка формы";
    await dialog.getByRole("textbox").fill(note);
    const browser = dialog.getByRole("button", {
      name: "Скопировать снимок и открыть GitHub",
    });
    await browser.click();
    await expect(dialog.getByRole("status")).toContainText(
      "Снимок в буфере обмена",
    );
    const result = await app.evaluate(
      () =>
        (
          globalThis as unknown as {
            reportTest: { url: string; image: number };
          }
        ).reportTest,
    );
    expect(result.image).toBeGreaterThan(100);
    const url = new URL(result.url);
    expect(url.origin + url.pathname).toBe(
      "https://github.com/AsaevichNikita/sreda/issues/new",
    );
    expect(url.searchParams.get("body")).toContain(note);
    expect(url.searchParams.get("body")).not.toMatch(
      /PRIVATE|private-project-name/,
    );
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await expect(dialog).toBeHidden();
  } finally {
    await app.close();
  }
});
