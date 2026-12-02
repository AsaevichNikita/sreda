import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import type { DevOpsSnapshot } from "../../src/shared/devops";
import { terminalTestEnvironment } from "./terminal-environment";

test("the project configuration map opens a CronJob declaration without deploying", async()=>{
  const base=path.join(process.cwd(),".sreda",`config-map-ui-${Date.now()}`);
  const workspace=path.join(base,"project");
  await fs.cp(path.resolve("examples/devops-map"),workspace,{recursive:true});
  const packaged=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({args:packaged?[]:["."],executablePath:packaged,cwd:packaged?path.dirname(packaged):process.cwd(),
    env:{...terminalTestEnvironment(),SREDA_WORKSPACE:workspace,SREDA_USER_DATA:path.join(base,"settings")}});
  try{
    const page=await app.firstWindow();
    await page.getByRole("button",{name:"DevOps",exact:true}).click();
    await page.getByLabel("Источник карты").selectOption("local");
    const cron=page.getByRole("button",{name:"CronJob archive",exact:true});
    await cron.click();
    await expect(page.locator(".devops-detail")).toContainText("web");
    await cron.dblclick();
    await expect(page.locator(".editor-tab.selected")).toContainText("workloads.yaml");
  }finally{await app.close();}
});

test("the DevOps map opens a deployment at its container declaration and keeps an editor draft", async () => {
  const base = path.join(process.cwd(), ".sreda", `devops-ui-${Date.now()}`);
  const workspace = path.join(base, "workspace");
  await fs.mkdir(workspace, { recursive: true });
  const manifest = path.join(workspace, "deployment.yaml");
  const content = [
    "apiVersion: apps/v1",
    "kind: Deployment",
    "metadata:",
    "  name: web",
    "spec:",
    "  template:",
    "    spec:",
    "      containers:",
    "        - name: app",
    "          image: nginx",
  ].join("\n");
  await fs.writeFile(manifest, content);
  const snapshot: DevOpsSnapshot = {
    contexts: ["docker-desktop"],
    sampledAt: Date.now(),
    notices: [],
    nodes: [
      {
        id: "p",
        kind: "pod",
        resourceKind: "Pod",
        name: "web-a",
        scope: "dev",
        state: "Running",
        host: "desktop-worker",
        sources: [
          {
            path: manifest,
            relativePath: "deployment.yaml",
            line: 9,
            column: 11,
            label: "Deployment/web · app",
          },
        ],
      },
      {
        id: "s",
        kind: "service",
        resourceKind: "Service",
        name: "web",
        sources: [],
      },
    ],
    links: [
      { from: "s", to: "p", kind: "endpoint", ready: false, detail: "TCP :80" },
    ],
  };
  const packaged = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    args: packaged ? [] : ["."],
    executablePath: packaged,
    cwd: packaged ? path.dirname(packaged) : process.cwd(),
    env: {
      ...terminalTestEnvironment(),
      SREDA_WORKSPACE: workspace,
      SREDA_USER_DATA: path.join(base, "settings"),
    },
  });
  try {
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await app.evaluate(({ ipcMain }, data) => {
      // Only inventory is simulated. The rest goes through the real preload and editor handlers.
      type Handler = (
        event: unknown,
        method: string,
        args: unknown[],
      ) => unknown;
      const handlers = (
        ipcMain as unknown as { _invokeHandlers: Map<string, Handler> }
      )._invokeHandlers;
      const original = handlers.get("sreda")!;
      handlers.set("sreda", (event, method, args) =>
        method === "devopsTopology" ? data : original(event, method, args),
      );
    }, snapshot);
    await page
      .locator(".tree-item")
      .getByText("deployment.yaml", { exact: true })
      .click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("End");
    await page.keyboard.insertText(" # unsaved draft");
    await expect(page.locator(".dirty-dot")).toBeVisible();
    await page.getByRole("button", { name: "DevOps", exact: true }).click();
    const view = page.getByRole("region", { name: "Карта инфраструктуры" });
    await expect(view).toBeVisible();
    await expect(editor).toBeHidden();
    await view.getByLabel("Среда", { exact: true }).selectOption("kubernetes");
    const pod = view.getByRole("button", { name: "Pod web-a", exact: true });
    await pod.click();
    await expect(
      view.getByRole("button", {
        name: "Открыть в редакторе deployment.yaml:9",
      }),
    ).toBeVisible();
    await expect(
      view.getByText("Эндпоинт не готов", { exact: false }),
    ).toBeVisible();
    await page.screenshot({ path: path.join(base, "map.png") });
    await pod.dblclick();
    await expect(view).toBeHidden();
    await expect(page.locator(".editor-tab.selected")).toContainText(
      "deployment.yaml",
    );
    await expect(page.locator(".dirty-dot")).toBeVisible();
    await expect(page.locator(".statusbar")).toContainText("Ln 9, Col 11");
    expect(await fs.readFile(manifest, "utf8")).toBe(content);
    await page.getByRole("button", { name: "DevOps", exact: true }).click();
    await pod.focus();
    await page.keyboard.press("Enter");
    await expect(view).toBeHidden();
    expect(errors).toEqual([]);
    await page.keyboard.press("ControlOrMeta+S");
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close();
  }
});
