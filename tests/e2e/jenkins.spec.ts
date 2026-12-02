import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Alt+Enter wraps Jenkins steps in a Groovy file inside a Python workspace", async () => {
  const base = await fs.mkdtemp(
    path.join(process.cwd(), ".sreda", "jenkins-ui-"),
  );
  const project = path.join(base, "project");
  await fs.mkdir(project);
  await fs.writeFile(path.join(project, "main.py"), "print('hello')\n");
  const file = path.join(project, "build.groovy");
  const lines = [
    "pipeline {",
    "    agent any",
    "    stages {",
    "        stage('Сборка 🚀') {",
    "            sh 'make'",
    "            echo 'готово'",
    "        }",
    "    }",
    "}",
    "",
  ];
  const before = lines.join("\n");
  await fs.writeFile(file, before);
  const env = {
    ...process.env,
    SREDA_WORKSPACE: project,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .filter({ hasText: /^build\.groovy$/ })
      .click();
    const errors = page.getByRole("button", { name: /^Ошибки:/ });
    await expect(errors).toHaveText("2");
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Home");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Alt+Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".diagnostic-explanation")).toContainText(
      "Команды сборки",
    );
    await expect(
      dialog.getByRole("button", { name: /Разбор на Stack Overflow/ }),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: "Обернуть команды в steps", exact: true })
      .click();
    await expect(errors).toHaveText("0");
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+S");
    const saved = () =>
      fs.readFile(file, "utf8").then((text) => text.replace(/\r\n/g, "\n"));
    await expect
      .poll(saved)
      .toBe(
        before.replace(
          lines.slice(4, 6).join("\n"),
          [
            "            steps {",
            "    " + lines[4],
            "    " + lines[5],
            "            }",
          ].join("\n"),
        ),
      );
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(errors).toHaveText("2");
    await page.keyboard.press("ControlOrMeta+S");
    await expect.poll(saved).toBe(before);
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(
      "node { stage('Scripted') { echo 'ok' } }\n",
    );
    await expect(errors).toHaveText("0");
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
