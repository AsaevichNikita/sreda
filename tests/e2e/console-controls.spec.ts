import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("console buttons preserve the line being read while a real process prints more output", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/console-controls-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, "main.py"), [
    'print("first batch", flush=True)',
    'for i in range(120): print(i, "x" * 200)',
    'print("waiting for input", flush=True)',
    'input()',
    'for i in range(120): print(i, "y" * 200)',
    'print("second batch finished", flush=True)',
  ].join("\n"));
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "profile") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env,
  });
  try {
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const log = page.locator(".output-log");
    const distanceToEnd = () => log.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
    const wrap = button("Переносить длинные строки");
    const follow = button("Прокручивать к новым сообщениям");
    await page.locator(".tree-item").filter({hasText: "main.py"}).click();
    await button("Запустить").click();
    await expect(log).toContainText("waiting for input");
    await expect.poll(distanceToEnd).toBeLessThan(2);
    await wrap.click();
    await expect(wrap).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => log.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await follow.click();
    await log.evaluate(el => el.scrollTo(0, 0));
    await page.getByRole("textbox", {name: "Ввод для программы"}).fill("continue");
    await button("Отправить").click();
    await expect(log).toContainText("second batch finished");
    await expect.poll(() => log.evaluate(el => el.scrollTop)).toBe(0);
    await button("Языковой сервер").click();
    await expect(follow).toHaveAttribute("aria-pressed", "true");
    await expect(wrap).toHaveAttribute("aria-pressed", "true");
    await button("Сборка и запуск").click();
    await expect(follow).toHaveAttribute("aria-pressed", "false");
    await follow.click();
    await expect.poll(distanceToEnd).toBeLessThan(2);
    await wrap.click();
    await expect.poll(() => log.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const panel = page.locator(".bottom-panel");
    const height = await panel.evaluate(el => el.clientHeight);
    await button("Развернуть панель").click();
    await expect.poll(() => panel.evaluate(el => el.clientHeight)).toBeGreaterThan(height);
    await button("Восстановить размер панели").click();
    await expect.poll(() => panel.evaluate(el => el.clientHeight)).toBe(height);
    await button("Развернуть панель").click();
    await page.locator(".editor-tab").getByText("main.py").click();
    await expect(page.locator(".editor-area")).toBeVisible();
    await expect(panel).not.toHaveClass(/maximized/);
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
