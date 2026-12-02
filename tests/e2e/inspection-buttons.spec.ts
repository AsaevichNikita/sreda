import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("inspection buttons follow the active file and open the same fix as Alt+Enter", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/inspection-buttons-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  const file = path.join(root, "main.cpp");
  await fs.writeFile(file, "// sizes\nint first[-2];\nint second[2.5];\nint main() {}\n");
  await fs.writeFile(path.join(root, "notes.txt"), "notes\n");
  await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify([
    { directory: root, file, arguments: ["clang++", "-std=c++20", "-pedantic-errors", "-c", file] },
  ]));
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env });
  try {
    const page = await app.firstWindow();
    const entry = (name: string) => page.locator(".tree-item").filter({ hasText: name });
    const button = (name: RegExp) => page.getByRole("button", { name });
    await entry("main.cpp").click();
    const next = button(/Следующая проблема в файле/), previous = button(/Предыдущая проблема в файле/);
    const fix = button(/^Исправления и импорты \(Alt\+Enter\)$/);
    await expect(next).toBeVisible();
    await expect(fix).toBeDisabled();
    await next.click();
    await expect(page.getByText(/^Ln 2, Col/)).toBeVisible();
    await next.click();
    await expect(page.getByText(/^Ln 3, Col/)).toBeVisible();
    await previous.click();
    await expect(page.getByText(/^Ln 2, Col/)).toBeVisible();
    await fix.click();
    await expect(page.getByRole("dialog")).toContainText("Сделать размер массива положительным");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+S");
    await expect.poll(() => fs.readFile(file, "utf8")).toContain("first[2]");
    const problems = button(/Показать или скрыть панель проблем/), terminal = button(/Показать или скрыть терминал/);
    await problems.click();
    await expect(problems).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".problems-list .problem-row")).toHaveCount(1);
    await terminal.click();
    await expect(terminal).toHaveAttribute("aria-pressed", "true");
    await expect(problems).toHaveAttribute("aria-pressed", "false");
    await terminal.click();
    await expect(terminal).toHaveAttribute("aria-pressed", "false");
    await entry("notes.txt").click();
    await expect(next).toHaveCount(0);
    await entry("main.cpp").click();
    await expect(next).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Alt+s");
    const settings = page.getByRole("dialog");
    await settings.locator("select").filter({ has: page.locator('option[value="light"]') }).selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await settings.locator("select").filter({ has: page.locator('option[value="en"]') }).selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.keyboard.press("Escape");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 680));
    const englishNext = button(/Next problem in file/);
    await expect(englishNext).toBeInViewport();
    await expect(button(/Show or hide Problems/)).toBeInViewport();
    await englishNext.click();
    await expect(page.getByText(/^Ln 3, Col/)).toBeVisible();
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
