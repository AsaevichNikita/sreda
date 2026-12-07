import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { stringify } from "yaml";
import { ToolRegistry } from "../../src/main/tools";
import { terminalTestEnvironment } from "./terminal-environment";

test("the Kubernetes map previews project drafts and compares declared YAML without platform defaults", async ({}, info) => {
  const tools = new ToolRegistry(() => ({ tools: {}, theme: "system", locale: "ru", fontSize: 14, recent: [] }));
  test.skip(!await tools.find("kubectl"), "requires kubectl to exercise the loopback Kubernetes API");
  const workspace = info.outputPath("project");
  const profile = info.outputPath("profile");
  const toolDirectory = info.outputPath("tools");
  await Promise.all([fs.mkdir(path.join(workspace, "chart"), { recursive: true }),
    fs.mkdir(profile, { recursive: true }), fs.mkdir(toolDirectory, { recursive: true })]);
  await fs.writeFile(path.join(workspace, "chart", "Chart.yaml"),
    "apiVersion: v2\nname: test-chart\nversion: 0.1.0\n");
  const namespace = "map-lab";
  const deployment = (name: string, image: string) => ({
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name, namespace },
    spec: { selector: { matchLabels: { app: name } }, template: {
      metadata: { labels: { app: name } }, spec: { containers: [{ name, image }] },
    } },
  });
  const current = deployment("api", "nginx:1.26");
  const next = deployment("api", "nginx:1.28");
  const sidecar = { name: "redis-sidecar", image: "redis:7.2" };
  next.spec.template.spec.containers.push(sidecar);
  const newRedis = deployment("new-redis", "redis:7.4");
  const idle = deployment("idle", "nginx:1.28");
  const webService = {
    apiVersion: "v1", kind: "Service", metadata: { name: "web", namespace },
    spec: { ports: [{ name: "http", port: 80, targetPort: "http" }] },
  };
  const file = path.join(workspace, "workloads.yaml");
  await fs.writeFile(file, stringify(current));
  const live = {
    ...current,
    metadata: { ...current.metadata, uid: "deployment-api", annotations: {
      "deployment.kubernetes.io/revision": "3",
    } },
    spec: { ...current.spec, replicas: 1, progressDeadlineSeconds: 600, template: {
      ...current.spec.template, spec: {
        dnsPolicy: "ClusterFirst",
        containers: [{ name: "api", image: "nginx:1.26", imagePullPolicy: "IfNotPresent" }],
      },
    } },
  };
  let podUpdated = false;
  const pod = (name: string, scope: string, owner?: string) => ({
    metadata: { uid: name, name, namespace: scope, ownerReferences: owner ? [{
      apiVersion: "apps/v1", kind: "Deployment", name: owner, uid: "deployment-" + owner, controller: true,
    }] : [], creationTimestamp: "2026-12-07T04:22:13Z",
      labels: name === "unrelated" ? { "app.kubernetes.io/managed-by": "ArgoCD" } : undefined },
    spec: { nodeName: "desktop-worker", containers: owner === "api"
      ? [{ name: "api", image: podUpdated ? "nginx:1.28" : "nginx:1.26" }, ...(podUpdated ? [sidecar] : [])]
      : [] },
    status: { phase: "Running" },
  });
  const groupVersion = { groupVersion: "apps/v1", version: "v1" };
  const methods: string[] = [];
  let denyDeploymentListing = false;
  let newInSnapshot = false;
  const server = createServer((request, response) => {
    methods.push(request.method ?? "");
    response.setHeader("Content-Type", "application/json");
    const url = new URL(request.url!, "http://127.0.0.1");
    const list = (items: unknown[], kind = "List", apiVersion = "v1") => ({ kind, apiVersion, items, metadata: {} });
    const resources: Record<string, unknown> = {
      "/api": { kind: "APIVersions", apiVersion: "v1", versions: ["v1"] },
      "/api/v1": { kind: "APIResourceList", apiVersion: "v1", groupVersion: "v1",
        resources: [{ name: "services", singularName: "service", namespaced: true, kind: "Service", verbs: ["get", "list"] }] },
      "/apis": { kind: "APIGroupList", apiVersion: "v1", groups: [{ name: "apps", versions: [groupVersion], preferredVersion: groupVersion }] },
      "/apis/apps/v1": { kind: "APIResourceList", apiVersion: "v1", groupVersion: "apps/v1",
        resources: [{ name: "deployments", singularName: "deployment", namespaced: true, kind: "Deployment", verbs: ["get", "list"] }] },
      "/api/v1/pods": list([
        pod("api-123", namespace, "api"), pod("unrelated", namespace),
        pod("local-path-provisioner-123", "local-path-storage", "local-path-provisioner"),
        pod("dns", "kube-system"),
        ...(newInSnapshot ? [pod("manual-job", namespace)] : []),
      ]),
      "/apis/apps/v1/deployments": list([live], "DeploymentList", "apps/v1"),
      [`/apis/apps/v1/namespaces/${namespace}/deployments`]: list([live, { ...idle, spec: { ...idle.spec, replicas: 0 } }], "DeploymentList", "apps/v1"),
      [`/apis/apps/v1/namespaces/${namespace}/deployments/api`]: live,
      [`/api/v1/namespaces/${namespace}/services`]: list([webService], "ServiceList"),
    };
    if (url.pathname.endsWith("/deployments/new-redis")) {
      response.statusCode = 404;
      response.end(JSON.stringify({ kind: "Status", apiVersion: "v1", code: 404, reason: "NotFound" }));
    } else if (denyDeploymentListing && url.pathname === `/apis/apps/v1/namespaces/${namespace}/deployments`) {
      response.statusCode = 403;
      response.end(JSON.stringify({ kind: "Status", apiVersion: "v1", code: 403, reason: "Forbidden", message: "listing denied by fixture" }));
    } else {
      response.end(JSON.stringify(resources[url.pathname] ?? list([])));
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const kubeconfig = info.outputPath("kubeconfig.yaml");
  const context = "docker-desktop-test";
  const serverUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await fs.writeFile(kubeconfig, stringify({
    apiVersion: "v1", kind: "Config", "current-context": context,
    clusters: [{ name: "test", cluster: { server: serverUrl } }],
    contexts: [{ name: context, context: { cluster: "test", namespace } }],
  }));
  await fs.writeFile(path.join(profile, "settings.json"), JSON.stringify({
    locale: "ru", devops: { runtime: "kubernetes", kubernetes: { context, namespace: "", kubeconfig } },
  }));
  const exe = process.env.SREDA_PACKAGED_EXE;
  let app;
  try {
    app = await electron.launch({
      executablePath: exe, args: exe ? [] : ["."],
      env: { ...terminalTestEnvironment(), KUBECONFIG: kubeconfig, SREDA_WORKSPACE: workspace,
        SREDA_USER_DATA: profile, SREDA_TOOLS: toolDirectory },
    });
    const page = await app.firstWindow();
    const invalidSchemeErrors: string[] = [];
    page.on("pageerror", (error) => {
      if (error.message.includes("ERR_INVALID_URL_SCHEME")) invalidSchemeErrors.push(error.message);
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.locator(".tree-item").getByText("workloads.yaml", { exact: true }).click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const pasteDraft = async (manifest: string) => {
      await editor.focus();
      await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
      await editor.evaluate((input, text) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", text);
        input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      }, manifest);
    };
    await pasteDraft(stringify(next) + "---\n" + stringify(newRedis));
    await expect(page.locator(".dirty-dot")).toBeVisible();
    await button("DevOps").click();
    const api = button("Pod api-123");
    const redis = button("Deployment new-redis");
    await expect(api).toBeVisible();
    await expect(api.locator(".devops-node-containers")).toHaveText("+1 ↻1 · YAML");
    const search = page.getByRole("textbox", { name: "Найти ресурс" });
    await search.fill("redis-sidecar");
    await expect(api).toBeVisible();
    await search.clear();
    const card = page.locator(".devops-detail");
    await api.click();
    await expect(card.getByRole("heading", { name: "Изменения в локальном YAML" })).toBeVisible();
    await expect(card.getByText("redis:7.2", { exact: true })).toBeVisible();
    await expect(card.getByText("nginx:1.26 → nginx:1.28", { exact: true })).toBeVisible();
    await button(`Сравнить с кластером · ${context}`).click();
    const diff = page.locator(".diff-view");
    await expect(diff.locator(".modified .view-lines")).toContainText("redis-sidecar");
    await expect(diff.locator(".original .view-lines")).not.toContainText("redis-sidecar");
    for (const [side, token] of [["original", "nginx:1.26"], ["modified", "redis-sidecar"]]) {
      const code = diff.locator(`.${side} .view-lines`).getByText(token, { exact: true });
      await code.click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("ControlOrMeta+c");
      await page.keyboard.press("ControlOrMeta+End");
      await code.hover();
      await page.waitForTimeout(600); // Monaco waits before asking hover providers for a result.
    }
    expect(invalidSchemeErrors).toEqual([]);
    await diff.getByRole("button", { name: "×" }).click();
    await button("DevOps").click();
    await expect(redis).toHaveAttribute("data-added", "true");
    await expect(button("Pod unrelated")).toBeVisible();
    await expect(button("Pod local-path-provisioner-123")).toBeVisible();
    await expect(button("Pod dns")).toBeVisible();
    const sourceFilter = page.getByLabel("Сопоставление", { exact: false });
    await sourceFilter.selectOption("matched");
    await expect(button("Pod unrelated")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Скрыто" })).toBeVisible();
    await sourceFilter.selectOption("unmatched");
    await expect(api).toHaveCount(0);
    await button("Pod unrelated").click();
    await expect(card).toContainText("Источник не установлен");
    await expect(card).toContainText("ArgoCD");
    await expect(card.locator("time")).toHaveAttribute("datetime", "2026-12-07T04:22:13Z");
    newInSnapshot = true;
    await button("Обновить").click();
    await expect(button("Pod manual-job").locator(".map-live-added-sign")).toHaveAttribute("aria-label", "Впервые в этом снимке");
    await sourceFilter.selectOption("all");
    const helmMissing = await page.evaluate(async () =>
      (await window.sreda.tools()).some(tool => tool.name === "helm" && !tool.path));
    if (helmMissing) {
      await button("Настроить Helm").click();
      const settings = page.locator(".settings-modal");
      const input = settings.locator(".tool-setting").filter({ hasText: /^helm(?!_)/ }).locator("input");
      await expect(input).toBeVisible();
      const helmPath = path.join(toolDirectory, process.platform === "win32" ? "helm.exe" : "helm");
      await input.fill(helmPath);
      await input.press("Tab");
      await expect.poll(async () => JSON.parse(await fs.readFile(path.join(profile, "settings.json"), "utf8")).tools?.helm)
        .toBe(helmPath);
      await page.keyboard.press("Escape");
      await expect(settings).toHaveCount(0);
    }
    await redis.click();
    await expect(card).toContainText("Не развёрнут");
    await expect(card.getByText("Логи и причины")).toHaveCount(0);
    await button(`Сравнить с кластером · ${context}`).click();
    await expect(diff.locator(".modified .view-lines")).toContainText("redis:7.4");
    await expect(diff.locator(".original .view-lines")).not.toContainText("new-redis");
    await diff.getByRole("button", { name: "×" }).click();
    await button("Сравнить YAML с кластером").click();
    const picker = page.getByLabel("Локальный ресурс");
    await expect(picker.locator("option:checked")).toContainText("new-redis");
    const apiOption = await picker.locator("option").filter({ hasText: "Deployment/api" }).getAttribute("value");
    await picker.selectOption(apiOption!);
    await button(`Показать diff · ${context}`).click();
    await expect(diff.locator(".original .view-lines")).toContainText("nginx:1.26");
    await expect(diff.locator(".modified .view-lines")).toContainText("nginx:1.28");
    await expect(diff.locator(".original .view-lines")).not.toContainText(/progressDeadlineSeconds|imagePullPolicy|ClusterFirst|revision:/);
    expect(await fs.readFile(file, "utf8")).toBe(stringify(current));
    await diff.getByRole("button", { name: "×" }).click();
    await button("DevOps").click();
    live.spec.template.spec.containers.push({ ...sidecar, imagePullPolicy: "IfNotPresent" });
    live.spec.template.spec.containers[0].image = "nginx:1.28";
    await button("Обновить").click();
    await expect(api.locator(".devops-node-containers")).toHaveText("+1 ↻1 · шаблон");
    await api.click();
    const templateChanges = card.getByRole("heading", { name: "Изменения шаблона, которых ещё нет в Pod" });
    await expect(templateChanges).toBeVisible();
    podUpdated = true;
    await button("Обновить").click();
    await expect(api.locator(".devops-node-containers")).toHaveText("api, redis-sidecar");
    await expect(card.getByText("redis:7.2", { exact: true })).toBeVisible();
    await expect(templateChanges).toHaveCount(0);
    await button("Разработчик").click();
    await pasteDraft(stringify(deployment("api", "nginx:1.28")));
    await button("DevOps").click();
    await expect(api.locator(".devops-node-containers")).toHaveText("− redis-sidecar · YAML");
    await api.click();
    await expect(card.getByText("− redis-sidecar", { exact: true })).toBeVisible();
    await button(`Сравнить с кластером · ${context}`).click();
    await expect(diff.locator(".original .view-lines")).toContainText("redis-sidecar");
    await expect(diff.locator(".modified .view-lines")).not.toContainText("redis-sidecar");
    await diff.getByRole("button", { name: "×" }).click();
    const replacement = deployment("api", "nginx:1.29");
    replacement.spec.template.spec.containers.push(sidecar);
    await pasteDraft(stringify(replacement));
    await button("DevOps").click();
    await expect(api.locator(".devops-node-containers")).toHaveText("↻ api · YAML");
    await api.click();
    await expect(card.getByText("nginx:1.28 → nginx:1.29", { exact: true })).toBeVisible();
    Object.assign(live.spec.template.spec.containers[0], {
      ports: [{ name: "http", containerPort: 80, protocol: "TCP" }, { name: "metrics", containerPort: 9090 }],
      env: [{ name: "LOG_LEVEL", value: "private-old-test" }, { name: "REMOVED", value: "private-removed-test" }],
    });
    const settingsDraft = {
      ...replacement, spec: { ...replacement.spec, replicas: 3, template: {
        ...replacement.spec.template, spec: { containers: [{
          ...replacement.spec.template.spec.containers[0],
          ports: [{ name: "http", containerPort: 8080 }],
          env: [{ name: "LOG_LEVEL", value: "private-new-test" }, {
            name: "TOKEN", valueFrom: { secretKeyRef: { name: "app-secret", key: "token" } },
          }],
        }, sidecar] },
      } },
    };
    const serviceDraft = { ...webService, spec: { ports: [{ name: "http", port: 443, targetPort: "http" }] } };
    const idleDraft = { ...idle, spec: { ...idle.spec, replicas: 2 } };
    await button("Разработчик").click();
    await pasteDraft([settingsDraft, serviceDraft, idleDraft].map(value => stringify(value)).join("---\n"));
    await button("DevOps").click();
    await expect(api.locator(".devops-node-settings")).toHaveText("Порты · Окружение · YAML");
    const replicaChanges = page.locator(".map-replica-change");
    await expect(replicaChanges.filter({ hasText: "Реплики 1 → 3" })).toBeVisible();
    await expect(replicaChanges.filter({ hasText: "Реплики 0 → 2" })).toBeVisible();
    await api.click();
    await expect(card.getByText("80/TCP → 8080/TCP", { exact: true })).toBeVisible();
    await expect(card.getByText("− metrics", { exact: true })).toBeVisible();
    await expect(card.getByText("− REMOVED", { exact: true })).toBeVisible();
    await expect(card.getByText("Значение изменено", { exact: true })).toBeVisible();
    await expect(card.getByText("Secret/app-secret:token", { exact: true })).toBeVisible();
    await expect(card).not.toContainText(/private-(old|new|removed)-test/);
    await button("Service web").click();
    await expect(card.getByText("80/TCP (targetPort http) → 443/TCP (targetPort http)", { exact: true })).toBeVisible();
    await button("Deployment idle").click();
    await expect(card.getByText("Реплики 0 → 2", { exact: true })).toBeVisible();
    expect(await fs.readFile(file, "utf8")).toBe(stringify(current));
    denyDeploymentListing = true;
    await button("Обновить").click();
    await expect(page.getByText("Не удалось проверить", { exact: false })).toBeVisible();
    await expect(redis).toHaveCount(0);
    expect(methods.length).toBeGreaterThan(0);
    expect(methods.every(method => method === "GET")).toBe(true);
    expect(invalidSchemeErrors).toEqual([]);
  } finally {
    await app?.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app?.close().catch(() => {});
    server.close();
  }
});
