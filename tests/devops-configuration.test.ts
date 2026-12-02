import test from "node:test";
import assert from "node:assert/strict";
import { rootCertificates } from "node:tls";
import { X509Certificate } from "node:crypto";
import { mapLayout, workloadKey } from "../src/renderer/devops-layout";
import { pagedInventory } from "../src/main/devops";
import { actionError } from "../src/shared/action-error";
import fs from "node:fs/promises";
import path from "node:path";
import { devopsConfiguration } from "../src/main/devops-config";
import { explainPod } from "../src/main/devops-inspector";
import { inspectPodWithCommand } from "../src/main/devops-inspector";
import {
  readGitHubConfigs,
  githubSourceUrl,
} from "../src/main/devops-config-files";
import { probeDevOpsKubeConnection } from "../src/main/devops-kube-connection";
import { ToolRegistry } from "../src/main/tools";
import type { Settings } from "../src/shared/types";
const tools = new ToolRegistry(() => ({ tools: {} }) as Settings);

test("Pod inspection keeps Secret values masked until requested and reads previous logs", async () => {
  const calls: string[][] = [];
  const cli = async (args: string[]) => {
    calls.push(args);
    if (args[1] === "pod")
      return JSON.stringify({
        metadata: { uid: "p" },
        spec: {
          containers: [
            {
              name: "web",
              env: [
                {
                  name: "PASSWORD",
                  valueFrom: { secretKeyRef: { name: "db", key: "pass" } },
                },
              ],
            },
          ],
        },
        status: { containerStatuses: [{ name: "web", restartCount: 2 }] },
      });
    if (args[1] === "secret")
      return JSON.stringify({
        data: { pass: Buffer.from("example").toString("base64") },
      });
    if (args.includes("--previous")) return "connection refused";
    return "";
  };
  const req = {
    uid: "p",
    namespace: "dev",
    name: "app",
    container: "web",
    tab: "environment" as const,
    reveal: false,
  };
  assert.match((await inspectPodWithCommand(cli, req)).text, /••••/);
  assert.ok(!calls.some((args) => args[1] === "secret"));
  assert.match(
    (await inspectPodWithCommand(cli, { ...req, reveal: true })).text,
    /example/,
  );
  assert.equal(
    (await inspectPodWithCommand(cli, { ...req, tab: "logs" })).findings[0]
      .evidence,
    "connection refused",
  );
  await assert.rejects(
    inspectPodWithCommand(cli, { ...req, uid: "replaced" }),
    /UID changed/,
  );
});
test("the demo maps CronJob, Service selector, Compose and Envoy and shows unsaved changes", async () => {
  const root = path.resolve("examples/devops-map"),
    file = path.join(root, "workloads.yaml");
  const snapshot = await devopsConfiguration(
    { kind: "local", drafts: [] },
    root,
    tools,
  );
  const names = new Map(snapshot.nodes.map((n) => [n.id, n.name]));
  const labels = snapshot.links.map((l) =>
    [names.get(l.from), names.get(l.to), l.kind].join(" "),
  );
  for (const label of [
    "archive web reference",
    "web api endpoint",
    "proxy api dependency",
    "ingress api_upstream route",
  ])
    assert.ok(labels.includes(label), label);
  const content = (await fs.readFile(file, "utf8")).replace(
    "selector: {app: api}",
    "selector: {app: other}",
  );
  const draft = await devopsConfiguration(
    { kind: "local", drafts: [{ path: file, content }] },
    root,
    tools,
  );
  assert.ok(draft.changes?.some((change) => change.includes("− web → api")));
});
test("GitHub source pins raw files and navigation to a commit", async () => {
  const sha = "a".repeat(40),
    tree = "b".repeat(40);
  const fetcher: typeof fetch = async (url) => {
    const u = String(url);
    if (u.includes("/commits/"))
      return Response.json({ sha, commit: { tree: { sha: tree } } });
    if (u.includes("/git/trees/"))
      return Response.json({
        tree: [{ type: "blob", mode: "100644", size: 9, path: "deploy.yaml" }],
      });
    assert.ok(u.includes(sha));
    return new Response("kind: Pod");
  };
  const inventory = await readGitHubConfigs(
    "https://github.com/acme/demo",
    "",
    ".",
    fetcher,
  );
  assert.equal(
    githubSourceUrl(inventory.files[0].url + "#L1"),
    "https://github.com/acme/demo/blob/" + sha + "/deploy.yaml#L1",
  );
});
test("connection probe checks Pod access and failure analysis cites evidence", async () => {
  const calls: string[][] = [];
  const result = await probeDevOpsKubeConnection(
    async (args) => {
      calls.push(args);
      return args[0] === "config"
        ? "https://cluster.test:6443"
        : JSON.stringify({ gitVersion: "v1.34.3" });
    },
    "lab",
    "prod",
  );
  assert.equal(result.server, "cluster.test:6443");
  assert.ok(
    calls.some((args) =>
      args.includes("--raw=/api/v1/namespaces/prod/pods?limit=1"),
    ),
  );
  const findings = explainPod(
    "Warning Failed: couldn't find key port in ConfigMap\nCrashLoopBackOff",
  );
  assert.equal(findings.length, 2);
  assert.match(findings[0].evidence, /port/);
});

test("each certificate in a mounted TLS chain exposes its own expiry", async () => {
  const bundle = rootCertificates.slice(0, 2);
  const cli = async (args: string[]) => {
    if (args[1] === "pod")
      return JSON.stringify({
        metadata: { uid: "p" },
        spec: {
          containers: [{ name: "web", volumeMounts: [{ name: "keypair" }] }],
          volumes: [{ name: "keypair", secret: { secretName: "web-tls" } }],
        },
      });
    if (args[1] === "secret")
      return JSON.stringify({
        data: {
          "tls.crt": Buffer.from(bundle.join("\n")).toString("base64"),
          "tls.key": "never-render",
        },
      });
    return '{"items":[]}';
  };
  const report = await inspectPodWithCommand(cli, {
    uid: "p",
    name: "app",
    namespace: "dev",
    container: "web",
    tab: "certificates",
    reveal: false,
  });
  assert.deepEqual(
    report.certificates.map((c) => c.validTo),
    bundle
      .map((p) => new Date(new X509Certificate(p).validTo).toISOString())
      .sort(),
  );
  assert.equal(report.text, "");
  assert.ok(!JSON.stringify(report).includes("never-render"));
});

test("layout groups 100 replicas by namespace and workload independently of worker count", () => {
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    kind: "pod" as const,
    resourceKind: "Pod",
    name: "pod-" + i,
    owner: "Deployment/worker-" + Math.floor(i / 5),
    host: "worker-" + (i % 7),
    scope: "dev",
    sources: [],
  }));
  const full = mapLayout(nodes, [], 720);
  assert.equal(full.frames.length, 20);
  assert.equal(
    new Set([...full.positions.values()].map(({ x, y }) => x + "," + y)).size,
    100,
  );
  const focus = mapLayout(
    nodes.filter((n) => workloadKey(n) === "dev/Deployment/worker-0"),
    [],
    720,
  );
  assert.equal(focus.positions.size, 5);
  assert.ok(focus.width < full.width && focus.height < full.height);
});

test("worker placement reaches the Kubernetes API field selector before pagination", async () => {
  const commands: string[][] = [];
  const request = pagedInventory(async (args) => {
    commands.push(args);
    return '{"items":[],"metadata":{}}';
  });
  await request([
    "get",
    "pods",
    "--all-namespaces",
    "--field-selector=spec.nodeName=gpu-node-7",
    "-o",
    "json",
  ]);
  const params = new URLSearchParams(commands[0][1].split("?")[1]);
  assert.match(params.get("fieldSelector")!, /spec.nodeName=gpu-node-7/);
  assert.match(params.get("fieldSelector")!, /metadata.namespace!=kube-system/);
  assert.match(
    actionError(
      new Error(
        "Error invoking remote method 'sreda': Error: DEVOPS_GITHUB_FOLDER",
      ),
      "ru",
    ),
    /Папка/,
  );
});

test("draft map marks an added ConfigMap even without any new edges", async () => {
  const root = path.resolve("examples/devops-map"),
    file = path.join(root, "workloads.yaml");
  const content =
    (await fs.readFile(file, "utf8")) +
    "\n---\napiVersion: v1\nkind: ConfigMap\nmetadata: {name: draft-preview}\n";
  const graph = await devopsConfiguration(
    { kind: "local", drafts: [{ path: file, content }] },
    root,
    tools,
  );
  assert.equal(graph.comparison?.baseline, "disk");
  assert.deepEqual(graph.comparison?.added, [
    graph.nodes.find((n) => n.name === "draft-preview")!.id,
  ]);
});
test("invalid inputs explain the field and the action to take", async () => {
  await assert.rejects(readGitHubConfigs("not github", "", "."), (e) =>
    actionError(e, "ru").includes("GitHub URL"),
  );
  await assert.rejects(
    readGitHubConfigs("https://github.com/acme/demo", "", "../escape"),
    (e) => actionError(e, "en").includes("repository-relative"),
  );
  await assert.rejects(
    devopsConfiguration(
      { kind: "local", valuesFile: "./missing.yaml", drafts: [] },
      path.resolve("examples/devops-map"),
      tools,
    ),
    (e) => actionError(e, "ru").includes("Values YAML"),
  );
  assert.match(
    actionError("DEVOPS_INVALID_YAML deploy.yaml:3", "ru"),
    /deploy.yaml:3/,
  );
  assert.match(
    actionError("Error from server (Forbidden)", "ru"),
    /разрешённый namespace/,
  );
});
