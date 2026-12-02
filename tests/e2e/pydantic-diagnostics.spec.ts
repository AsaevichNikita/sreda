import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

async function openPythonProject(
  family: "pydantic" | "fastapi",
  source: string[],
) {
  await fs.mkdir(".sreda", { recursive: true });
  const base = await fs.mkdtemp(path.resolve(".sreda", family + "-ui-"));
  const root = path.join(base, "sample");
  const profile = path.join(base, "profile");
  await fs.mkdir(root);
  await fs.mkdir(profile);
  const file = path.join(root, "main.py");
  await fs.writeFile(file, source.join("\n") + "\n");
  const python = path.resolve(
    ".tools/python-tools",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const packages = path.resolve(
    ".sreda/diagnostic-sources",
    family + "-distribution",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: profile,
    PYTHONUTF8: "1",
  } as Record<string, string>;
  if (
    (await fs.stat(python).then(
      (s) => s.isFile(),
      () => false,
    )) &&
    (await fs.stat(packages).then(
      (s) => s.isDirectory(),
      () => false,
    ))
  ) {
    await fs.writeFile(
      path.join(profile, "settings.json"),
      JSON.stringify({ tools: { python } }),
    );
    env.PYTHONPATH = packages;
  } else {
    await fs.writeFile(
      path.join(root, "requirements.txt"),
      family === "pydantic"
        ? "pydantic==2.14.4\n"
        : "fastapi==0.165.0\npydantic==2.14.4\nuvicorn==0.54.0\n",
    );
  }
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    cwd: exe ? path.dirname(exe) : process.cwd(),
    args: exe ? [] : ["."],
    env,
  });
  return { app, file };
}

test("a Python project navigates from Pydantic model and data errors to the source and clears them on rerun", async () => {
  test.setTimeout(150000);
  const { app, file } = await openPythonProject("pydantic", [
    "from typing import Literal",
    "from pydantic import BaseModel, Field, RootModel",
    'class Labels(RootModel[list[str]]): model_config = {"extra": "allow"}',
    'class Cat(BaseModel): kind: Literal["cat"]',
    'class Dog(BaseModel): kind: Literal["dog"]',
    'class Request(BaseModel): animal: Cat | Dog = Field(discriminator="kind")',
    "data = {}",
    'print("kind =", Request(animal=data).animal.kind)',
  ]);
  try {
    const page = await app.firstWindow();
    await expect(page.locator(".project-root")).toContainText("sample");
    const run = page.getByRole("button", { name: "Запустить", exact: true });
    const log = page.locator(".output-log");
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    const problem = page.locator(".problems-list > div");
    async function replaceLine(text: string) {
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.keyboard.insertText(text);
    }
    await run.click();
    await expect(log).toContainText("/u/root-model-extra", { timeout: 60000 });
    await problems.click();
    const rootModel = problem.filter({ hasText: "Уберите параметр extra" });
    await expect(rootModel).toContainText("main.py:3");
    await rootModel.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 3,");
    await replaceLine("class Labels(RootModel[list[str]]): pass");
    await run.click();
    await expect(log).toContainText("type=union_tag_not_found", {
      timeout: 30000,
    });
    await problems.click();
    const discriminator = problem.filter({
      hasText: "Проверьте имя и вложенность discriminator",
    });
    await expect(discriminator).toContainText("animal");
    await expect(discriminator).toContainText("main.py:8");
    await expect(
      discriminator.getByText("Stack Overflow", { exact: false }),
    ).toBeVisible();
    await expect(rootModel).toHaveCount(0);
    await discriminator.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 8,");
    await page.keyboard.press("ArrowUp");
    await replaceLine('data = {"kind": "cat"}');
    await run.click();
    await expect(log).toContainText("kind = cat");
    await expect(log).toContainText("[exit 0]");
    await problems.click();
    await expect(discriminator).toHaveCount(0);
    expect(await fs.readFile(file, "utf8")).toContain('data = {"kind": "cat"}');
  } catch (error) {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) =>
        w.webContents.on("will-prevent-unload", (e) => e.preventDefault()),
      ),
    );
    throw error;
  } finally {
    await app.close();
  }
});

test("FastAPI prefix error navigates, previews an undoable fix, then serves the corrected URL", async () => {
  test.setTimeout(150000);
  const { app, file } = await openPythonProject("fastapi", [
    "from fastapi import FastAPI, APIRouter",
    "app = FastAPI()",
    'router = APIRouter(prefix="/api/")  # external URL',
    '@router.get("/check")',
    'def check(): return {"ready": True}',
    "app.include_router(router)",
  ]);
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("FastAPI", { timeout: 60000 });
    const run = page.getByRole("button", { name: "Запустить", exact: true }),
      log = page.locator(".output-log");
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    const args = page.getByRole("button", { name: /Аргументы запуска/ });
    async function setArguments(text: string) {
      await args.click();
      await page.getByRole("dialog").locator("textarea").fill(text);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Применить" })
        .click();
    }
    await setArguments("--port\n0\n--factory");
    await run.click();
    await expect(log).toContainText("A path prefix must not end with");
    await problems.click();
    const prefix = page
      .locator(".problems-list > div")
      .filter({ hasText: "Уберите завершающий / из префикса" });
    await expect(prefix).toContainText("main.py:3");
    await prefix.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 3,");
    const fix = page
      .getByRole("dialog")
      .getByRole("button", { name: "Исправить префикс роутера" });
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toContainText("/api");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".view-lines")).toContainText('prefix="/api")');
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.locator(".view-lines")).toContainText('prefix="/api/")');
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await run.click();
    await expect(log).toContainText("Error loading ASGI app factory");
    await problems.click();
    await expect(prefix).toHaveCount(0);
    const factory = page
      .locator(".problems-list > div")
      .filter({ hasText: "Проверьте её сигнатуру" });
    await expect(factory).toContainText("уберите --factory");
    await setArguments("--port\n0");
    await run.click();
    await expect(log).toContainText("Uvicorn running on http://127.0.0.1:");
    const url = /Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/.exec(
      await log.innerText(),
    )![1];
    const response = await fetch(url + "/api/check", {
      signal: AbortSignal.timeout(5000),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ready: true });
    await page.getByRole("button", { name: "Остановить", exact: true }).click();
    await problems.click();
    await expect(factory).toHaveCount(0);
    expect(await fs.readFile(file, "utf8")).toContain(
      'prefix="/api")  # external URL',
    );
  } catch (error) {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) =>
        w.webContents.on("will-prevent-unload", (e) => e.preventDefault()),
      ),
    );
    throw error;
  } finally {
    await app.close();
  }
});
