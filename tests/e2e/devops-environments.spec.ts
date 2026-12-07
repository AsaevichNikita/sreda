import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { stringify } from "yaml";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { terminalTestEnvironment } from "./terminal-environment";

test("environment tabs isolate kubeconfigs, namespaces, snapshots, Helm sources and diffs", async ({}, info) => {
  const tools = new ToolRegistry(() => ({ tools: {}, theme: "system", locale: "ru", fontSize: 14, recent: [] }));
  const [kubectl, helm, git] = await Promise.all(
    (["kubectl", "helm", "git"] as const).map(name => tools.find(name)),
  );
  test.skip(!kubectl || !helm || !git, "requires kubectl, Helm and Git");
  const workspace = info.outputPath("repository");
  const profile = info.outputPath("profile");
  await Promise.all([fs.mkdir(path.join(workspace, "chart", "templates"), { recursive: true }),
    fs.mkdir(path.join(workspace, "values"), { recursive: true }), fs.mkdir(profile, { recursive: true })]);
  expect((await execute(git!, ["init", "-b", "main"], workspace)).code).toBe(0);
  const template = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-api
  namespace: {{ .Release.Namespace }}
spec:
  replicas: {{ .Values.replicas }}
  selector:
    matchLabels: {app: api}
  template:
    metadata:
      labels: {app: api}
    spec:
      containers:
        - name: api
          image: {{ .Values.image }}
`;
  await Promise.all([
    fs.writeFile(path.join(workspace, "chart", "Chart.yaml"), "apiVersion: v2\nname: api\nversion: 0.1.0\n"),
    fs.writeFile(path.join(workspace, "chart", "templates", "app.yaml"), template),
    fs.writeFile(path.join(workspace, "values", "base.yaml"), "replicas: 2\nimage: test/base:1\n"),
    fs.writeFile(path.join(workspace, "values", "stage.yaml"), "image: test/stage:2\n"),
    fs.writeFile(path.join(workspace, "values", "prod.yaml"), "image: test/prod:4\n"),
  ]);
  const requests: { cluster: string; path: string; method?: string }[] = [];
  let releaseStage: (() => void) | undefined;
  let pausedStage: Promise<void> | undefined;
  async function cluster(name: string) {
    const namespace = name + "-ns";
    const deployed = {
      apiVersion: "apps/v1", kind: "Deployment",
      metadata: { uid: "shared-deployment", name: "test-api", namespace },
      spec: { replicas: 1, selector: { matchLabels: { app: "api" } },
        template: { metadata: { labels: { app: "api" } }, spec: { containers: [{ name: "api", image: "test/" + name + ":1" }] } } },
    };
    const pod = {
      apiVersion: "v1", kind: "Pod",
      metadata: { uid: "shared-pod", name: name + "-pod", namespace,
        ownerReferences: [{ uid: "shared-deployment", name: "test-api", apiVersion: "apps/v1", kind: "Deployment", controller: true }] },
      spec: { nodeName: name + "-worker", containers: deployed.spec.template.spec.containers },
      status: { phase: "Running" },
    };
    const list = (items: unknown[], kind = "List", apiVersion = "v1") => ({ items, kind, apiVersion, metadata: {} });
    const version = { groupVersion: "apps/v1", version: "v1" };
    const paths: Record<string, unknown> = {
      "/api": { kind: "APIVersions", apiVersion: "v1", versions: ["v1"] },
      "/api/v1": { kind: "APIResourceList", apiVersion: "v1", groupVersion: "v1", resources: [] },
      "/apis": { kind: "APIGroupList", apiVersion: "v1", groups: [{ name: "apps", versions: [version], preferredVersion: version }] },
      "/apis/apps/v1": { kind: "APIResourceList", apiVersion: "v1", groupVersion: "apps/v1",
        resources: [{ name: "deployments", singularName: "deployment", namespaced: true, kind: "Deployment", verbs: ["get", "list"] }] },
      [`/api/v1/namespaces/${namespace}/pods`]: list([pod]),
      [`/apis/apps/v1/namespaces/${namespace}/deployments`]: list([deployed], "DeploymentList", "apps/v1"),
      [`/apis/apps/v1/namespaces/${namespace}/deployments/test-api`]: deployed,
    };
    const server = createServer(async (request, response) => {
      const pathname = new URL(request.url!, "http://127.0.0.1").pathname;
      requests.push({ cluster: name, path: pathname, method: request.method });
      if (name === "stage" && pathname.endsWith("/pods") && pausedStage) await pausedStage;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(paths[pathname] ?? list([])));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const kubeconfig = info.outputPath(name + "-config.yaml");
    await fs.writeFile(kubeconfig, stringify({
      apiVersion: "v1", kind: "Config", "current-context": "shared-context",
      clusters: [{ name: "c", cluster: { server: "http://127.0.0.1:" + port } }],
      contexts: [{ name: "shared-context", context: { cluster: "c", namespace } }],
    }));
    return { server, namespace, kubeconfig };
  }
  const stage = await cluster("stage"), prod = await cluster("prod");
  const settings = () => fs.readFile(path.join(profile, "settings.json"), "utf8").then(JSON.parse);
  await fs.writeFile(path.join(profile, "settings.json"), JSON.stringify({
    locale: "ru", tools: { kubectl, helm, git },
  }));
  const exe = process.env.SREDA_PACKAGED_EXE;
  const launch = () => electron.launch({ executablePath: exe, args: exe ? [] : ["."],
    env: { ...terminalTestEnvironment(), SREDA_WORKSPACE: workspace, SREDA_USER_DATA: profile,
      KUBECONFIG: info.outputPath("no-default-config") } });
  let app: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    app = await launch();
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("DevOps").click();
    const createProfile = async (label: string, cluster: typeof stage, name: string) => {
      await app!.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, cluster.kubeconfig);
      await button("Новое окружение").click();
      const dialog = page.getByRole("dialog", { name: "Профиль окружения" });
      await dialog.getByLabel("Название").fill(label);
      await dialog.getByRole("button", { name: "Выбрать kubeconfig" }).click();
      await expect(dialog.getByLabel("kubeconfig", { exact: true })).toHaveValue(cluster.kubeconfig);
      await expect(dialog.getByLabel("Контекст")).toHaveValue("shared-context");
      await dialog.getByLabel("Namespace").fill(cluster.namespace);
      await dialog.getByLabel("Ветка Git").fill("main");
      await dialog.getByLabel("Каталог чарта").fill("chart");
      await dialog.getByLabel("Имя Helm-релиза").fill("test");
      await dialog.getByLabel("Файлы values по порядку, по одному пути на строку").fill(`values/base.yaml\nvalues/${name}.yaml`);
      await dialog.getByRole("button", { name: "Сохранить" }).click();
      await expect(page.getByRole("tab", { name: label })).toHaveAttribute("aria-selected", "true");
      await expect(button("Pod " + name + "-pod")).toBeVisible();
    };
    await createProfile("BandHelper Stage", stage, "stage");
    await button("Pod stage-pod").click();
    const details = page.locator(".devops-detail").filter({ visible: true });
    await expect(details).toContainText("Совпадение с рендером выбранного профиля");
    await expect(details).toContainText("test/stage:1 → test/stage:2");
    await expect(details).toContainText("Реплики 1 → 2");
    await createProfile("BandHelper Production", prod, "prod");
    await button("Pod prod-pod").click();
    await expect(details).toContainText("test/prod:1 → test/prod:4");
    await expect(button("Pod stage-pod")).toBeHidden();
    await page.getByRole("tab", { name: "BandHelper Stage" }).click();
    await expect(details.getByRole("heading", { name: "stage-pod", exact: true })).toBeVisible();
    const stagePodRequests = () => requests.filter(entry => entry.cluster === "stage" && entry.path.endsWith("/pods")).length;
    const beforeRefresh = stagePodRequests();
    pausedStage = new Promise(resolve => { releaseStage = resolve; });
    await button("Обновить").click();
    await expect.poll(stagePodRequests).toBeGreaterThan(beforeRefresh);
    await page.getByRole("tab", { name: "BandHelper Production" }).click();
    releaseStage?.();
    pausedStage = undefined;
    await expect(details.getByRole("heading", { name: "prod-pod", exact: true })).toBeVisible();
    await button("Сравнить с кластером · shared-context").click();
    const diff = page.locator(".diff-view");
    await expect(diff.locator(".modified .view-lines")).toContainText("test/prod:4");
    await expect(diff.locator(".original .view-lines")).toContainText("test/prod:1");
    await expect(diff.locator(".diff-before")).toContainText("BandHelper Production");
    await button("DevOps").click();
    await page.getByRole("tab", { name: "BandHelper Stage" }).click();
    await button("Профиль").click();
    const stageDialog = page.getByRole("dialog", { name: "Профиль окружения" });
    await stageDialog.getByLabel("Ветка Git").fill("stage-release");
    await stageDialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Откройте рабочую копию ветки «stage-release»" })).toBeVisible();
    await expect(button("Pod stage-pod")).toBeVisible();
    await page.getByRole("tab", { name: "BandHelper Production" }).click();
    await expect.poll(async () => (await settings()).devops.environments.length).toBe(2);
    await expect.poll(async () => {
      const { environments, activeEnvironment } = (await settings()).devops;
      return activeEnvironment === environments[1].id;
    }).toBe(true);
    const stored = (await settings()).devops;
    expect(stored.environments.map((entry: { connection: { kubeconfig: string } }) => entry.connection.kubeconfig))
      .toEqual([stage.kubeconfig, prod.kubeconfig]);
    expect(stored.activeEnvironment).toBe(stored.environments[1].id);
    expect(requests.every(entry => entry.method === "GET" && !entry.path.includes("/secrets"))).toBe(true);
    expect(requests.some(entry => entry.cluster === "prod" && entry.path.endsWith("/prod-ns/deployments/test-api"))).toBe(true);
    expect(requests.every(entry => !entry.path.includes("/" + (entry.cluster === "stage" ? "prod" : "stage") + "-ns/"))).toBe(true);
    await app.close();
    const legacy = await settings();
    legacy.devops.environments[1].tunnel = {
      destination: "user@legacy.example", sshPort: 22, localPort: 16443,
      remoteHost: "127.0.0.1", remotePort: 6443,
    };
    await fs.writeFile(path.join(profile, "settings.json"), JSON.stringify(legacy));
    app = await launch();
    const reopened = await app.firstWindow();
    await reopened.getByRole("button", { name: "DevOps", exact: true }).click();
    await expect(reopened.getByRole("tab", { name: "BandHelper Production" })).toHaveAttribute("aria-selected", "true");
    await expect(reopened.getByRole("button", { name: "Pod prod-pod" })).toBeVisible();
    const restored = await reopened.evaluate(async () => (await window.sreda.bootstrap()).settings.devops);
    expect(restored?.environments?.[1]).toEqual(stored.environments[1]);
    await reopened.getByRole("button", { name: "Профиль", exact: true }).click();
    await expect(reopened.getByRole("dialog").getByLabel("kubeconfig", { exact: true })).toHaveValue(prod.kubeconfig);
    await expect(reopened.getByRole("dialog").getByLabel("SSH-туннель")).toHaveCount(0);
  } finally {
    releaseStage?.();
    await app?.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app?.close().catch(() => {});
    stage.server.closeAllConnections();
    prod.server.closeAllConnections();
    stage.server.close();
    prod.server.close();
  }
});
