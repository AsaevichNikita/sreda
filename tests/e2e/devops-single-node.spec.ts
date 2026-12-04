import { _electron as electron, expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { ToolRegistry } from "../../src/main/tools";
import { terminalTestEnvironment } from "./terminal-environment";

test("K3s application Pods appear on a dual-role node through kubectl", async ({}, info) => {
  const toolRegistry = new ToolRegistry(() => ({
    tools: {},
    theme: "system",
    locale: "ru",
    fontSize: 14,
    recent: [],
  }));
  const installed = await toolRegistry.find("kubectl");
  test.skip(!installed, "requires a real kubectl binary");
  const bin = info.outputPath("tools from PATH");
  const bundled = info.outputPath("no bundled tools");
  await Promise.all([
    fs.mkdir(bin, { recursive: true }),
    fs.mkdir(bundled, { recursive: true }),
  ]);
  const pathTool = path.join(
    bin,
    process.platform === "win32" ? "kubectl.exe" : "kubectl",
  );
  await fs.copyFile(installed!, pathTool);
  if (process.platform !== "win32") await fs.chmod(pathTool, 0o755);
  const namespace = "map-lab";
  const host = "single-server";
  const pod = (
    name: string,
    space = namespace,
    annotations?: Record<string, string>,
  ) => ({
    metadata: { uid: name, name, namespace: space, annotations },
    spec: { nodeName: host },
    status: { phase: "Running" },
  });
  const rows: Record<string, unknown[]> = {
    pods: [
      ...Array.from({ length: 8 }, (_, index) => pod("web-" + index)),
      pod("system-pod", "kube-system"),
      pod("static-pod", namespace, { "kubernetes.io/config.mirror": "hash" }),
    ],
    nodes: [
      {
        metadata: {
          uid: host,
          name: host,
          labels: { "node-role.kubernetes.io/control-plane": "true" },
        },
      },
    ],
  };
  const requests: { method?: string; url: URL }[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url!, "http://127.0.0.1");
    requests.push({ method: request.method, url });
    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify(
        url.pathname === "/version"
          ? { gitVersion: "v1.35.5+k3s1" }
          : { items: rows[url.pathname.split("/").at(-1)!] ?? [] },
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const kubeconfig = info.outputPath("kubeconfig.yaml");
  await fs.writeFile(
    kubeconfig,
    JSON.stringify({
      apiVersion: "v1",
      kind: "Config",
      "current-context": "lab",
      clusters: [
        {
          name: "test",
          cluster: {
            server:
              "http://127.0.0.1:" + (server.address() as AddressInfo).port,
          },
        },
      ],
      contexts: [{ name: "lab", context: { cluster: "test" } }],
    }),
  );
  const profile = info.outputPath("profile");
  await fs.mkdir(profile, { recursive: true });
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron
    .launch({
      executablePath,
      args: executablePath ? [] : [process.env.SREDA_TEST_APP ?? "."],
      env: {
        ...terminalTestEnvironment(),
        PATH: ['"' + bin + '"', process.env.PATH ?? ""].join(path.delimiter),
        SREDA_TOOLS: bundled,
        KUBECONFIG: kubeconfig,
        SREDA_USER_DATA: profile,
      },
    })
    .catch((error) => {
      server.close();
      throw error;
    });
  try {
    const page = await app.firstWindow();
    const detected = await page.evaluate(
      async () =>
        (await window.sreda.tools()).find(({ name }) => name === "kubectl")
          ?.path,
    );
    expect(detected).toBe(pathTool);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("DevOps").click();
    await page.getByLabel("Среда", { exact: true }).selectOption("kubernetes");
    await page
      .getByLabel("Пространство имён", { exact: true })
      .selectOption("@custom");
    await page.getByLabel("Имя namespace").fill(namespace);
    await button("Обновить").click();
    const cards = page.locator(".devops-node");
    await expect(cards).toHaveCount(8);
    await expect(cards.first()).toContainText(host);
    await expect(
      page.getByLabel("Рабочая нода").locator("option").last(),
    ).toHaveText(host);
    await page.getByLabel("Рабочая нода").selectOption(host);
    await expect
      .poll(() =>
        requests.some(
          ({ url }) =>
            url.pathname === "/api/v1/namespaces/" + namespace + "/pods" &&
            url.searchParams.get("fieldSelector") === "spec.nodeName=" + host,
        ),
      )
      .toBe(true);
    await expect(cards).toHaveCount(8);
    await button("Назад ко всем нодам").click();
    await button("Настройки карты").click();
    await button("Проверить подключение").click();
    await expect(page.locator("output.map-connection-status")).toContainText(
      "v1.35.5+k3s1",
    );
    expect(requests.every(({ method }) => method === "GET")).toBe(true);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
    server.closeAllConnections();
    server.close();
  }
});
