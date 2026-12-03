import { test, expect, _electron as electron } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

test("chat sends selected MCP resources, previews code, supports undo and works on the infrastructure map", async () => {
  const base = path.join(process.cwd(), ".sreda", "assistant-" + Date.now()),
    workspace = path.join(base, "project");
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(path.join(workspace, "sample.py"), "print(1)\n");
  await fs.writeFile(
    path.join(workspace, "service.yaml"),
    "apiVersion: v1\nkind: Service\nmetadata: {name: frontend}\nspec: {ports: [{port: 80}]}\n",
  );
  const calls: string[] = [];
  const provider = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push(body);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            message: { content: "```python\nprint(2)\n```" },
            finish_reason: "stop",
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) =>
    provider.listen(0, "127.0.0.1", resolve),
  );
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env: {
      ...terminalTestEnvironment(),
      SREDA_WORKSPACE: workspace,
      SREDA_USER_DATA: path.join(base, "profile"),
    },
  });
  try {
    const page = await app.firstWindow(),
      button = (name: string) =>
        page.getByRole("button", { name, exact: true });
    await page
      .locator(".tree-item")
      .getByText("sample.py", { exact: true })
      .click();
    await button("ИИ-чат").click();
    await page.locator(".assistant-chat summary").click();
    await page
      .getByLabel("API URL")
      .fill(
        "http://127.0.0.1:" + (provider.address() as AddressInfo).port + "/v1",
      );
    await page.getByLabel("Предложить правку файла").check();
    await page.getByLabel("Сообщение модели").fill("Выведи 2");
    await button("Отправить").click();
    await button("Посмотреть правку").click();
    await expect(page.locator(".diff-after")).toContainText("Предложение ИИ");
    await button("Применить в редактор").click();
    await expect(page.locator(".dirty-dot")).toBeVisible();
    expect(await fs.readFile(path.join(workspace, "sample.py"), "utf8")).toBe(
      "print(1)\n",
    );
    await page.getByRole("textbox", { name: "Code editor" }).focus();
    await page.keyboard.press(process.platform==="darwin"?"Meta+z":"Control+z");
    await expect(page.locator(".dirty-dot")).toHaveCount(0);
    expect(calls[0]).toContain("sreda://editor/active");
    expect(calls[0]).not.toContain("sreda://infra/topology");
    await button("DevOps").click();
    await page.getByLabel("Источник карты").selectOption("local");
    await expect(button("Service frontend")).toBeVisible();
    await button("ИИ-чат").click();
    await button("Новый чат").click();
    await page.getByLabel("Предложить правку файла").uncheck();
    await page.getByLabel("Приложить ресурсы и связи карты").check();
    await page.getByLabel("Сообщение модели").fill("Какие сервисы есть?");
    await button("Отправить").click();
    await expect(page.locator(".assistant-transcript article")).toHaveCount(2);
    expect(calls[1]).toContain("sreda://infra/topology");
    expect(calls[1]).toContain("frontend");
    expect(calls[1]).not.toContain("sreda://editor/active");
  } finally {
    await app.close();
    provider.closeAllConnections();
    provider.close();
  }
});
