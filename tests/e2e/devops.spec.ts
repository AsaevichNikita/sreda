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
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(900, 600);
    });
    await page.getByRole("button",{name:"DevOps",exact:true}).click();
    await page.getByLabel("Источник карты").selectOption("local");
    const cron=page.getByRole("button",{name:"CronJob archive",exact:true});
    await cron.click();
    await expect(page.locator(".devops-detail")).toContainText("web");
    const compare = page.getByRole("button", {
      name: "Сравнить с кластером · Текущий контекст CLI",
      exact: true,
    });
    await expect(compare).toBeVisible();
    const labelFits = await compare.evaluate((button) => {
      const card = button.closest(".devops-detail")!;
      const cardBounds = card.getBoundingClientRect();
      const buttonBounds = button.getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(button);
      return [...label.getClientRects()].every((line) =>
        line.left >= buttonBounds.left && line.right <= buttonBounds.right &&
        line.left >= cardBounds.left && line.right <= cardBounds.right,
      ) && card.scrollWidth === card.clientWidth;
    });
    expect(labelFits).toBe(true);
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
    await view.getByRole("button", { name: "Закрыть карточку ресурса" }).click();
    await expect(pod).toHaveAttribute("aria-pressed", "false");
    await pod.focus();
    await page.keyboard.press("Enter");
    await expect(view).toBeVisible();
    await expect(pod).toBeFocused();
    await expect(pod).toHaveAttribute("aria-pressed", "true");
    const source = view.getByRole("button", {
      name: "Открыть в редакторе deployment.yaml:9",
    });
    await expect(source).toBeVisible();
    await source.press("Enter");
    await expect(view).toBeHidden();
    await expect(page.locator(".statusbar")).toContainText("Ln 9, Col 11");
    expect(errors).toEqual([]);
    await page.keyboard.press("ControlOrMeta+S");
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close();
  }
});

test("Secret reveal toggles, clearing selection hides the value, and invalid form inputs explain the field",async()=>{
  const base=await fs.mkdtemp(path.join(process.cwd(),".sreda","inspector-ui-"));
  await fs.mkdir(path.join(base,"project"));
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env:{...terminalTestEnvironment(),SREDA_WORKSPACE:path.join(base,"project"),SREDA_USER_DATA:path.join(base,"settings")}});
  try {
    const page=await app.firstWindow(),btn=(name:string)=>page.getByRole("button",{name,exact:true});
    await expect(btn("DevOps")).toBeVisible();
    await app.evaluate(({ipcMain})=>{
      const handlers=(ipcMain as any)._invokeHandlers,old=handlers.get("sreda");
      handlers.set("sreda",(e:unknown,m:string,a:any[])=>{
        if(m==="devopsTopology")return {nodes:["one","two"].map(name=>({name,id:name,scope:"demo",resourceKind:"Pod",kind:"pod",sources:[]})),links:[],sampledAt:Date.now(),notices:[],contexts:["test"]};
        if(m==="inspectDevOpsPod")return {container:"app",containers:["app"],hasSecretReferences:true,findings:[],text:a[1].reveal?"DEMO = visible-test-value":"DEMO · ••••"};
        return old(e,m,a);
      });
    });
    await btn("DevOps").click();
    await page.getByLabel("Среда",{exact:true}).selectOption("kubernetes");
    await btn("Pod one").click();await btn("Окружение").click();
    await btn("Раскрыть значения Secret").click();
    await expect(btn("Скрыть значения Secret")).toHaveAttribute("aria-pressed","true");
    await expect(page.locator(".pod-report-text")).toContainText("visible-test-value");
    await btn("Скрыть значения Secret").click();
    await expect(page.locator(".pod-report-text")).toContainText("••••");
    await btn("Раскрыть значения Secret").click();await btn("Pod two").click();
    await expect(page.getByText("DEMO = visible-test-value",{exact:true})).toHaveCount(0);
    await page.getByLabel("Источник карты").selectOption("github");await btn("Построить карту").click();
    await expect(page.locator(".devops-error[role=alert]")).toContainText("HTTPS-ссылку");
    await page.getByLabel("GitHub URL").fill("https://github.com/acme/demo");
    await page.getByLabel("Папка",{exact:true}).fill("../bad");await btn("Построить карту").click();
    await expect(page.locator(".devops-error[role=alert]")).toContainText("от корня репозитория");
  }finally{await app.close();}
});
