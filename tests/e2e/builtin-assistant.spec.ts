import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("the packaged assistant answers locally on first use and recovers from cancellation", async ({}, info) => {
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  test.skip(
    !executablePath,
    "requires a desktop package with the built-in assistant",
  );
  test.setTimeout(180_000);
  const project = info.outputPath("project");
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, "sample.py"), 'print("cobalt")\n');
  const app = await electron.launch({
    executablePath,
    args: [],
    env: {
      ...terminalTestEnvironment(),
      SREDA_WORKSPACE: project,
      SREDA_USER_DATA: info.outputPath("profile"),
    },
  });
  try {
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
    const page = await app.firstWindow();
    await page
      .locator(".tree-item")
      .getByText("sample.py", { exact: true })
      .click();
    await page.getByRole("button", { name: "ИИ-чат", exact: true }).click();
    const chat = page.locator(".assistant-chat");
    const summary = chat.locator("summary");
    await summary.click();
    await expect(
      chat.getByRole("combobox", { name: "Обработка запросов" }),
    ).toHaveValue("builtin");
    await expect(chat.locator("details")).not.toContainText(/qwen|llama/i);
    await expect(chat.getByLabel("API URL")).toBeHidden();
    await expect(chat.getByLabel("Модель", { exact: true })).toBeHidden();
    await summary.click();

    const prompt = chat.getByLabel("Сообщение модели");
    const send = chat.getByRole("button", { name: "Отправить", exact: true });
    const messages = chat.locator(".assistant-transcript article");
    await prompt.fill("Write a detailed Python tutorial with ten examples.");
    await send.click();
    await chat.getByRole("button", { name: "Отменить запрос" }).click();
    await expect(chat.getByRole("alert")).toContainText(/отменён/i, {
      timeout: 15_000,
    });
    await expect(messages).toHaveCount(0);

    await chat.getByLabel("Приложить файл").check();
    await prompt.fill(
      "What does the attached Python file print? Reply with just the output.",
    );
    await send.click();
    await expect(send).toBeVisible({ timeout: 120_000 });
    await expect(chat.getByRole("alert")).toBeHidden();
    await expect(messages).toHaveCount(2);
    await expect(messages.last().locator("strong")).not.toContainText(
      /qwen|llama/i,
    );
    await expect(messages.last().locator("pre")).toHaveText(/\S/);
  } finally {
    await app.close();
  }
});
