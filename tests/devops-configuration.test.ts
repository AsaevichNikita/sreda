import test from "node:test";
import assert from "node:assert/strict";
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
    "",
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
