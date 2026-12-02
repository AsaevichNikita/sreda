import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";

test("Run rechecks a nested Python requirement and repairs its operator without changing the parent", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/pip-window-"));
  const root = path.join(base, "проект"),
    dir = path.join(root, "списки пакетов"),
    feed = path.join(base, "wheelhouse");
  await fs.mkdir(dir, { recursive: true });
  const tools = new ToolRegistry(() => ({
    locale: "ru",
    theme: "system",
    tools: {},
    recent: [],
    fontSize: 14,
  }));
  const pack = await execute(
    await tools.require("python"),
    [path.resolve("scripts/diagnostics/pip-wheels.py"), feed],
    base,
  );
  expect(pack.code, pack.stderr).toBe(0);
  const requirements = path.join(root, "requirements.txt"),
    nested = path.join(dir, "deps.in");
  const include =
    "--no-index\n--find-links " +
    pathToFileURL(feed).href +
    '\n-r "списки пакетов/deps.in"\n';
  await fs.writeFile(requirements, include);
  await fs.writeFile(nested, "# зависимости\nsreda-demo==2.0\n");
  await fs.writeFile(
    path.join(root, "main.py"),
    "import sreda_demo\nprint('library-' + sreda_demo.installed_version())\n",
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
    env,
  });
  try {
    const page = await app.firstWindow(),
      run = page.getByRole("button", { name: "Запустить", exact: true });
    const output = page.locator(".output-log");
    await run.click();
    await expect(output).toContainText(/library-2\.0\s+\[exit 0\]/, {
      timeout: 35000,
    });
    const bad = "# зависимости\n  sreda-demo=<1.0  # оставить комментарий 🌱\n";
    await fs.writeFile(nested, bad);
    await run.click();
    const row = page
      .locator(".problems-list > div")
      .filter({ hasText: "Проверьте знак после имени пакета" });
    await expect(row).toContainText("deps.in:2", { timeout: 25000 });
    await row.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 2,");
    const choice = page
      .getByRole("dialog")
      .getByRole("button", { name: /Использовать <=/ });
    async function apply() {
      await page.keyboard.press("Alt+Enter");
      await expect(choice).toBeFocused();
      await expect(choice).toContainText("sreda-demo<=1.0");
      await page.keyboard.press("Enter");
    }
    await apply();
    const lines = page.locator(".view-lines");
    await expect(lines).toContainText("sreda-demo<=1.0");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(lines).toContainText("sreda-demo=<1.0");
    await row.locator(".problem-row").click();
    await apply();
    await run.click();
    await expect(output).toContainText(/library-1\.0\s+\[exit 0\]/, {
      timeout: 30000,
    });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(row).toHaveCount(0);
    expect((await fs.readFile(nested, "utf8")).replaceAll("\r\n", "\n")).toBe(
      bad.replace("=<", "<="),
    );
    expect(await fs.readFile(requirements, "utf8")).toBe(include);
  } finally {
    await app.close();
  }
});
