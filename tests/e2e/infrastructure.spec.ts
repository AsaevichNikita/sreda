import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createLanguageTemplate } from "../../src/main/templates";

test("infrastructure schemas, quick fixes and packaged language servers", async () => {
  const base = path.join(
    process.cwd(),
    ".sreda",
    `infrastructure-ui-${Date.now()}`,
  );
  await fs.mkdir(base, { recursive: true });
  const root = await createLanguageTemplate(base, "chart", "devops-helm");
  const manifest = "apiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  ports:\n    - port: true\n";
  await fs.writeFile(path.join(root,"service.yaml"),manifest);
  await fs.writeFile(
    path.join(root, "compose.yaml"),
    "services:\n  web:\n    image: nginx\n    cgroup: privte\n",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".notification")).toContainText("В этой папке нет запускаемой программы");
    await page
      .locator(".tree-item")
      .filter({ hasText: /^compose.yaml$/ })
      .click();
    await expect(
      page.getByRole("button", { name: /^Ошибки:/ }),
    ).not.toContainText(/^0$/, { timeout: 15000 });
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Alt+Enter");
    const action = page
      .getByRole("dialog")
      .getByRole("button")
      .filter({ hasText: /private/ });
    await expect(action).toBeVisible();
    await action.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".view-lines")).toContainText("private");
    await page.keyboard.press("ControlOrMeta+S");
    await expect(page.getByRole("button", { name: /^Ошибки:/ })).toContainText(
      /^0$/,
    );
    await page.screenshot({ path: path.join(base, "compose-fix.png") });
    await page.locator(".tree-item").filter({hasText:/^service.yaml$/}).click();
    await expect(page.getByRole("button",{name:/^Ошибки:/})).not.toHaveText("0");
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Alt+Enter");
    const explanation = page.getByRole("dialog").locator(".diagnostic-explanation");
    await expect(explanation).toContainText("spec.ports[0].port");
    await expect(explanation).toContainText("целое число");
    await expect(explanation.getByRole("button",{name:/Официальная документация/})).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await fs.readFile(path.join(root,"service.yaml"),"utf8")).toBe(manifest);
    for (const [file, language, content, label] of [
      ["Dockerfile", "dockerfile", "FROM alpine:3.22\nRU", "RUN"],
      [
        "main.sh",
        "shell",
        "#!/usr/bin/env bash\nhello_world() { echo hello; }\nhello_",
        "hello_world",
      ],
      ["templates/check.yaml", "helm", "{{ .Values.replica", "replicaCount"],
    ]) {
      const absolute = path.join(root, file),
        uri = pathToFileURL(absolute).href;
      await fs.writeFile(absolute, content);
      await page.evaluate(
        ({ uri, language, content }) =>
          window.sreda.lspNotify("textDocument/didOpen", {
            textDocument: {
              uri,
              languageId: language,
              version: 1,
              text: content,
            },
          }),
        { uri, language, content },
      );
      const lines = content.split("\n");
      await expect
        .poll(
          async () => {
            const result = await page.evaluate(
              ({ uri, line, character }) =>
                window.sreda.lspRequest("textDocument/completion", {
                  textDocument: { uri },
                  position: { line, character },
                }),
              { uri, line: lines.length - 1, character: lines.at(-1)!.length },
            );
            return (Array.isArray(result) ? result : (result?.items ?? []))
              .map((item: any) => item.label)
              .join(" ");
          },
          { timeout: 30000 },
        )
        .toContain(label);
    }
    expect(errors).toEqual([]);
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((window) => window.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
