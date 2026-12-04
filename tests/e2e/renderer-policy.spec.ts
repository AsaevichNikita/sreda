import { _electron as electron, expect, test } from "@playwright/test";
import { terminalTestEnvironment } from "./terminal-environment";

test("the desktop loads its local renderer with the production security policy", async ({}, info) => {
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    env: {
      ...terminalTestEnvironment(),
      SREDA_USER_DATA: info.outputPath("profile"),
      SREDA_DEV_URL: executablePath
        ? "http://127.0.0.1:5173"
        : "http://127.0.0.1:0",
    },
  });
  try {
    if (executablePath)
      expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
    const page = await app.firstWindow();
    await expect(page.locator(".app-shell")).toBeVisible();
    expect(page.url()).toMatch(/^file:.*\/renderer\/index\.html$/);
    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(policy).toContain("frame-src 'none'");
    expect(policy).toContain("connect-src 'self';");
    expect(await page.evaluate(() => "require" in globalThis)).toBe(false);
    expect(
      await page.evaluate(() =>
        navigator.permissions
          .query({ name: "geolocation" })
          .then((permission) => permission.state),
      ),
    ).toBe("denied");
    expect(
      await page.evaluate(() =>
        window.sreda.bootstrap().then((info) => info.platform),
      ),
    ).toBe(process.platform);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
});
