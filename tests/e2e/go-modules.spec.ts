import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Go replacement error navigates to go.mod, previews and undoes the version edit, then runs the local library", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/go-modules-window-"));
  const root = path.join(base, "импорт"),
    lib = path.join(root, "местная библиотека"),
    file = path.join(root, "go.mod");
  await fs.mkdir(lib, { recursive: true });
  const prefix =
    "module example.test/app\n\ngo 1.24.0\nrequire example.test/lib v1.0.0\n";
  const line =
    'replace example.test/lib => "./местная библиотека" v1.0.0  // оставить 🌱';
  const fixed = line.replace('" v1.0.0', '"');
  await fs.writeFile(file, prefix + line + "\n");
  await fs.writeFile(
    path.join(lib, "go.mod"),
    "module example.test/lib\n\ngo 1.24.0\n",
  );
  await fs.writeFile(
    path.join(lib, "lib.go"),
    'package lib\nfunc Value() string{return "local-module-ready"}\n',
  );
  await fs.writeFile(
    path.join(root, "main.go"),
    'package main\nimport ("fmt"; "example.test/lib")\nfunc main(){fmt.Println(lib.Value())}\n',
  );
  const env = {
    ...process.env,
    GOPROXY: "off",
    GOSUMDB: "off",
    GOTOOLCHAIN: "local",
    GOWORK: "off",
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
    await run.click();
    const issue = page
      .locator(".problems-list > div")
      .filter({ hasText: "Локальный каталог уже определяет" });
    await expect(issue).toContainText("go.mod:5", { timeout: 25000 });
    const choose = async () => {
      await issue.locator(".problem-row").click();
      await expect(page.locator(".statusbar")).toContainText("Ln 5,");
      await page.keyboard.press("Alt+Enter");
      const action = page
        .getByRole("dialog")
        .getByRole("button", { name: /Убрать версию после локального пути/ });
      await expect(action).toBeFocused();
      await expect(action).toContainText('=> "./местная библиотека"');
      await page.keyboard.press("Enter");
    };
    await choose();
    const editor = page.locator(".view-lines");
    await expect(editor).not.toContainText('" v1.0.0');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor).toContainText('" v1.0.0');
    await choose();
    await run.click();
    await expect(page.locator(".output-log")).toContainText(
      /local-module-ready\s+\[exit 0\]/,
      { timeout: 30000 },
    );
    expect((await fs.readFile(file, "utf8")).replaceAll("\r\n", "\n")).toBe(
      prefix + fixed + "\n",
    );
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(issue).toHaveCount(0);
  } finally {
    await app.close();
  }
});
