import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
} from "@playwright/test";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

async function closeWorkspaceWindow(app: ElectronApplication) {
  const child = app.process();
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  await app.close();
  expect(await exited).toEqual([0, null]);
}

test("creating a project while the old project's build is finishing opens the new folder", async () => {
  const base = path.join(
    process.cwd(),
    ".sreda",
    "switch-during-build-" + Date.now(),
  );
  const old = path.join(base, "old");
  await fs.mkdir(old, { recursive: true });
  const marker = path.join(old, "started");
  await fs.writeFile(
    path.join(old, "CMakeLists.txt"),
    [
      "cmake_minimum_required(VERSION 3.20)",
      "project(before_switch NONE)",
      'add_custom_target(hold COMMAND cmake -E touch "' +
        marker.replaceAll("\\", "/") +
        '" COMMAND cmake -E sleep 3)',
      "",
    ].join("\n"),
  );
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const env = {
    ...process.env,
    SREDA_WORKSPACE: old,
    SREDA_USER_DATA: path.join(base, "settings"),
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole("combobox", { name: "Цель сборки" }),
    ).toHaveValue("hold", { timeout: 30000 });
    await app.evaluate(({ dialog }, parent) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [parent],
      });
    }, base);
    await page.locator(".new-project-button").click();
    const wizard = page.getByRole("dialog");
    await wizard.getByRole("textbox").fill("cluster");
    await wizard.getByLabel("Язык").selectOption("devops");
    await wizard.getByRole("combobox").nth(1).selectOption("devops-kubernetes");
    const building = page.evaluate(() => window.sreda.build("hold"));
    await expect
      .poll(() =>
        fs.access(marker).then(
          () => true,
          () => false,
        ),
      )
      .toBe(true);
    await wizard
      .getByRole("button", { name: "Выбрать папку и создать" })
      .click();
    expect((await building).code).toBe(0);
    await expect(page.locator(".project-root")).toContainText("cluster");
    await expect(
      page.locator(".tree-item").filter({ hasText: "deployment.yaml" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        async () => (await window.sreda.bootstrap()).workspace?.name,
      ),
    ).toBe("cluster");
  } finally {
    await closeWorkspaceWindow(app);
  }
});

test("project context menu creates files in the chosen directory and last project survives a restart", async () => {
  const base = path.join(process.cwd(), ".sreda", `workspace-ui-${Date.now()}`);
  const first = path.join(base, "alpha"),
    last = path.join(base, "beta");
  await fs.mkdir(first, { recursive: true });
  await fs.mkdir(last);
  const env = {
    ...terminalTestEnvironment(),
    SREDA_USER_DATA: path.join(base, "settings"),
  } as Record<string, string>;
  delete env.SREDA_WORKSPACE;
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const launch = () =>
    electron.launch({
      args: packaged ? [] : ["."],
      executablePath: packaged,
      cwd: packaged ? path.dirname(packaged) : process.cwd(),
      env,
    });
  let app = await launch();
  try {
    let page = await app.firstWindow();
    await app.evaluate(({ dialog }, first) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [first],
      });
    }, first);
    await page
      .getByRole("complementary")
      .getByRole("button", { name: "Открыть проект", exact: true })
      .click();
    await expect(page.locator(".project-root")).toContainText("alpha");
    await page
      .locator(".file-tree")
      .click({ button: "right", position: { x: 30, y: 100 } });
    await page.getByRole("menuitem", { name: "Новая папка" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("новая папка");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Новая папка", exact: true })
      .click();
    const folder = page
      .locator(".tree-item")
      .filter({ hasText: /^новая папка$/ });
    await expect(folder).toBeVisible();
    await folder.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Новый файл" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("first.txt");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Новый файл", exact: true })
      .click();
    await expect(
      page.locator(".tree-item").filter({ hasText: /^first.txt$/ }),
    ).toBeVisible();
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    const source = path.join(first, "новая папка", "first.txt");
    expect(await fs.readFile(source, "utf8")).toBe("");
    await fs.writeFile(source, "keep this file");
    await page
      .locator(".tree-item")
      .filter({ hasText: /^first.txt$/ })
      .click({ button: "right" });
    await page.getByRole("menuitem", { name: "Новый файл" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("first.txt");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Новый файл", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator(".notification")).toContainText("EEXIST");
    expect(await fs.readFile(source, "utf8")).toBe("keep this file");
    await page.getByRole("dialog").getByRole("textbox").fill("second.txt");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Новый файл", exact: true })
      .click();
    await expect(
      page.locator(".tree-item").filter({ hasText: /^second.txt$/ }),
    ).toBeVisible();
    expect(
      await fs.readFile(path.join(first, "новая папка", "second.txt"), "utf8"),
    ).toBe("");
    await page.keyboard.press("Escape");
    await folder.click({ button: "right" });
    await page.screenshot({ path: path.join(base, "project-menu.png") });
    await page.keyboard.press("Escape");

    // Opening a different folder updates the saved project, not just the first
    // folder opened during the process lifetime.
    await app.evaluate(({ dialog }, last) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [last],
      });
    }, last);
    await page.keyboard.press("ControlOrMeta+O");
    await expect(page.locator(".project-root")).toContainText("beta");
    await closeWorkspaceWindow(app);
    app = await launch();
    page = await app.firstWindow();
    await expect(page.locator(".project-root")).toContainText("beta");
    const state = await page.evaluate(() => window.sreda.bootstrap());
    expect(state.workspace?.root).toBe(await fs.realpath(last));
    await page.getByRole("button", { name: "Терминал", exact: true }).click();
    // A file written by the shell proves execution in the restored directory.
    // The terminal may echo typed commands before its shell has initialized.
    const pidFile = path.join(last, ".sreda-shell-pid");
    const command = process.platform === "win32"
      ? "Set-Content -LiteralPath .sreda-shell-pid -Encoding ascii -Value $PID"
      : 'printf "%s" "$$" > .sreda-shell-pid';
    await expect(async () => {
      await page.evaluate(line => window.sreda.terminalWrite(line + "\r"), command);
      expect(await fs.readFile(pidFile, "utf8").catch(() => "")).toMatch(/^\d+\s*$/);
    }).toPass({ timeout: 15000, intervals: [300, 600, 1200] });
    const shellPid = Number((await fs.readFile(pidFile, "utf8")).trim());
    await closeWorkspaceWindow(app);
    await expect.poll(() => {
      try {
        process.kill(shellPid, 0);
        return false;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        return true;
      }
    }).toBe(true);

    // An unavailable most-recent folder must not prevent the window opening or
    // silently switch the user to an older, unrelated project.
    const settingsFile = path.join(base, "settings", "settings.json");
    const settings = JSON.parse(await fs.readFile(settingsFile, "utf8"));
    settings.recent.unshift(path.join(base, "missing-folder"));
    await fs.writeFile(settingsFile, JSON.stringify(settings));
    app = await launch();
    page = await app.firstWindow();
    await expect(
      page
        .getByRole("complementary")
        .getByRole("button", { name: "Открыть проект", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".notification")).toContainText(
      "Не удалось открыть последний проект",
    );
    expect(
      (await page.evaluate(() => window.sreda.bootstrap())).workspace,
    ).toBeNull();
  } finally {
    await closeWorkspaceWindow(app);
  }
});
