import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("copy terminal selection without interrupting the shell or losing multiline text", async ({}, info) => {
  const base = await fs.mkdtemp(path.resolve(".sreda/terminal-copy-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  const windows = process.platform === "win32";
  const first = "Ошибка в строке 42";
  const last = "second line";
  await fs.writeFile(path.join(root, "sample.txt"), first + "\n" + last + "\n");
  await fs.writeFile(path.join(root, "ansi.txt"), "\x1b[93mBright ANSI yellow\x1b[0m\n\x1b[97mBright ANSI white\x1b[0m\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
    env: { ...terminalTestEnvironment(), SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "profile") } });
  try {
    type Probe = { writes: string[]; nativeChecked: boolean };
    // Observe only fixture text. Exercise the OS clipboard when empty and preserve existing user formats.
    const probe = await app.evaluateHandle(({ clipboard }) => {
      const state: Probe = { writes: [], nativeChecked: false };
      const write = clipboard.writeText.bind(clipboard);
      clipboard.writeText = async text => {
        if (!state.nativeChecked && !(await clipboard.read()).some(item => item.types.length)) {
          await write(text);
          if (await clipboard.readText() !== text) throw new Error("Clipboard round trip failed");
          state.nativeChecked = true;
          clipboard.clear();
        }
        state.writes.push(text);
      };
      return state;
    });
    const page = await app.firstWindow();
    await page.getByRole("button", { name: "Терминал", exact: true }).click();
    const terminal = page.locator(".terminal-host");
    await expect(terminal).toBeVisible();
    const rows = terminal.locator(".xterm-rows > div");
    await expect(rows.filter({ hasText: windows ? "PS " : /[$#]/ }).last()).toBeVisible({ timeout: 20000 });
    await page.keyboard.type(windows ? "Get-Content -Encoding UTF8 ansi.txt" : "cat ansi.txt");
    await page.keyboard.press("Enter");
    for (const [theme, yellow, white] of [
      ["light", "rgb(133, 96, 0)", "rgb(101, 96, 105)"],
      ["dark", "rgb(239, 211, 139)", "rgb(255, 255, 255)"],
    ] as const) {
      await app.evaluate(({ nativeTheme }, value) => { nativeTheme.themeSource = value; }, theme);
      await expect(terminal.getByText("Bright ANSI yellow", { exact: true })).toHaveCSS("color", yellow);
      await expect(terminal.getByText("Bright ANSI white", { exact: true })).toHaveCSS("color", white);
    }
    await page.keyboard.type(windows ? "Get-Content -Encoding UTF8 sample.txt; Start-Sleep 90; New-Item finished" : "cat sample.txt && sleep 90 && touch finished");
    await page.keyboard.press("Enter");
    const firstRow = rows.filter({ hasText: first }), lastRow = rows.filter({ hasText: last });
    await expect(lastRow).toBeVisible();
    const from = (await firstRow.boundingBox())!;
    const to = (await lastRow.boundingBox())!;
    const y = to.y + to.height / 2;
    await page.mouse.move(from.x + 1, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width - 2, y, { steps: 8 });
    await page.mouse.up();
    await expect(terminal.locator(".xterm-selection > div").first()).toBeVisible();
    const keys = ["Control+Shift+c", "Control+Insert"];
    if (windows) keys.push("Control+c");
    if (process.platform === "darwin") keys.push("Meta+c");
    const copied = [first, last].join(windows ? "\r\n" : "\n");
    let copies = 0;
    const checkCopy = async () => {
      copies++;
      await expect.poll(() => probe.evaluate(p => p.writes)).toEqual(Array(copies).fill(copied));
    };
    for (const key of keys) {
      await page.keyboard.press(key);
      await checkCopy();
    }
    await page.mouse.click(to.x + 8, y, { button: "right" });
    await checkCopy();
    await page.mouse.click(to.x + 8, y);
    await expect(terminal.locator(".xterm-selection > div")).toHaveCount(0);
    await page.keyboard.press("Control+Shift+c");
    const nextPrompt = lastRow.locator("xpath=following-sibling::div").filter({ hasText: windows ? /PS .*>/ : /[$#]/ });
    await expect(nextPrompt).toHaveCount(0);
    await page.keyboard.press("Control+c");
    await expect(nextPrompt.first()).toBeVisible();
    await page.keyboard.type(windows ? "'interrupted' | Set-Content -Encoding ascii resumed" : "echo interrupted > resumed");
    await page.keyboard.press("Enter");
    await expect.poll(() => fs.readFile(path.join(root, "resumed"), "utf8").catch(() => ""), { timeout: 10000 })
      .toContain("interrupted");
    expect(await fs.stat(path.join(root, "finished")).catch(() => null)).toBeNull();
    expect(await probe.evaluate(p => p.writes.length)).toBe(copies);
    info.annotations.push({ type: "clipboard", description: await probe.evaluate(p => p.nativeChecked)
      ? "Verified native clipboard round trip" : "Preserved occupied system clipboard; verified native write arguments" });
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
