import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { collectDocker, collectKubernetes } from "../src/main/devops";
import { deploymentSources } from "../src/main/devops-sources";
import type { DevOpsQuery } from "../src/shared/devops";

async function workspace(t: TestContext, files: Record<string, string>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-devops-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(root, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, text);
  }
  return root;
}

const query: DevOpsQuery = {
  runtime: "kubernetes",
  context: "lab",
  namespace: "dev",
  relay: "",
  observations: false,
};
const object = (
  uid: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({ uid, name, namespace: "dev", ...extra });
const deployment = [
  "apiVersion: apps/v1",
  "kind: Deployment",
  "metadata:",
  "  name: web",
  "  namespace: dev",
  "spec:",
  "  template:",
  "    spec:",
  "      containers:",
  "        - name: app",
  "          image: nginx",
].join("\n");

test("Kubernetes follows live UIDs and maps Service endpoints to the exact container declaration", async (t) => {
  const root = await workspace(t, {
    "base/web.yaml": deployment,
    "other/web.yaml": deployment.replace("dev", "prod"),
  });
  const rows: Record<string, unknown[]> = {
    pods: [
      {
        metadata: object("p", "web-a", {
          ownerReferences: [
            {
              uid: "r",
              kind: "ReplicaSet",
              apiVersion: "apps/v1",
              name: "web-r",
              controller: true,
            },
          ],
        }),
        spec: {
          nodeName: "worker",
          containers: [{ name: "app", image: "nginx" }],
        },
        status: { podIP: "10.1.0.3", phase: "Running" },
      },
    ],
    "replicasets.apps": [
      {
        metadata: object("r", "web-r", {
          ownerReferences: [
            {
              uid: "d",
              kind: "Deployment",
              apiVersion: "apps/v1",
              name: "web",
              controller: true,
            },
          ],
        }),
      },
    ],
    "deployments.apps": [{ metadata: object("d", "web") }],
    services: [{ metadata: object("s", "website") }],
    "endpointslices.discovery.k8s.io": [
      {
        metadata: object("es", "website-1", {
          labels: { "kubernetes.io/service-name": "website" },
        }),
        endpoints: [
          {
            targetRef: { uid: "p", kind: "Pod" },
            conditions: { ready: false },
          },
          { targetRef: { uid: "missing", kind: "Pod" } },
        ],
        ports: [{ port: 8080 }],
      },
    ],
    nodes: [{ metadata: { uid: "w", name: "worker" } }],
  };
  const commands: string[][] = [];
  const snapshot = await collectKubernetes(
    async (args) => {
      commands.push(args);
      if (args[0] === "config") return "lab\n";
      return JSON.stringify({ items: rows[args[1]] ?? [] });
    },
    root,
    query,
  );
  const pod = snapshot.nodes.find((node) => node.id === "p")!;
  assert.equal(pod.host, "worker");
  assert.equal(pod.owner, "Deployment/web");
  assert.deepEqual(
    pod.sources.map((source) => [source.relativePath, source.line]),
    [["base/web.yaml", 10]],
  );
  assert.equal(snapshot.workers, 1);
  assert.ok(snapshot.nodes.some(node => node.resourceKind === "Deployment"));
  assert.ok(
    snapshot.links.every(link=>link.kind!=="owner"),
  );
  assert.deepEqual(
    snapshot.links.filter((link) => link.kind === "endpoint"),
    [
      {
        from: "s",
        to: "p",
        kind: "endpoint",
        detail: "TCP :8080",
        ready: false,
      },
    ],
  );
  assert.ok(
    commands.every((args) => args[0] === "config" || args[0] === "get"),
  );
});

test("Kubernetes keeps workloads on a single control-plane node, including when node list access is denied", async () => {
  const replicas = Array.from({ length: 8 }, (_, index) => "app-" + index);
  const control = "single-node";
  const pod = (name: string, space = "dev", annotations?: Record<string, string>) => ({
    metadata: object(name, name, { namespace: space, annotations }),
    spec: { nodeName: control },
  });
  const rows: Record<string, unknown[]> = {
    pods: [
      ...replicas.map((name) => pod(name)),
      pod("system", "kube-system"),
      pod("mirror", "dev", { "kubernetes.io/config.mirror": "hash" }),
    ],
    services: [{ metadata: object("svc", "web") }],
    "endpointslices.discovery.k8s.io": [{
      metadata: object("slice", "web-1", {
        labels: { "kubernetes.io/service-name": "web" },
      }),
      endpoints: replicas.map(uid => ({ targetRef: { uid, kind: "Pod" } })),
      ports: [{ port: 8080 }],
    }],
    nodes: [{ metadata: {
      uid: control, name: control, labels: { "node-role.kubernetes.io/control-plane": "true" },
    } }],
  };
  for (const canListNodes of [true, false]) {
    const snapshot = await collectKubernetes(async ([command, resource, ...flags]) => {
      if (command === "config") return "lab";
      assert.equal(command, "get");
      if (resource === "nodes" && !canListNodes) throw new Error("Forbidden");
      if (resource === "pods")
        assert.ok(flags.includes("--field-selector=spec.nodeName=" + control));
      return JSON.stringify({ items: rows[resource] ?? [] });
    }, undefined, { ...query, worker: control });
    assert.deepEqual(snapshot.nodes.filter(node => node.kind === "pod").map(node => node.name), replicas);
    assert.deepEqual(snapshot.workerNames, [control]);
    assert.equal(snapshot.workers, canListNodes ? 1 : undefined);
    assert.equal(snapshot.notices.some(notice => notice.code === "worker-access"), !canListNodes);
    assert.equal(snapshot.links.filter(link => link.kind === "endpoint").length, 8);
  }
});

test("Kubernetes reads namespaced custom resources declared in the workspace", async (t) => {
  const root = await workspace(t, {
    "service.yaml":
      "apiVersion: delivery.example.com/v1alpha1\nkind: Rollout\nmetadata:\n  name: blog\n  namespace: dev",
    "config.yaml": "apiVersion: v1\nkind: Secret\nmetadata:\n  name: skip",
  });
  const commands: string[][] = [];
  const snapshot = await collectKubernetes(
    async (args) => {
      commands.push(args);
      if (args[0] === "config") return "lab";
      return JSON.stringify({
        items:
          args[1] === "rollout.delivery.example.com"
            ? [{ metadata: object("r", "blog") }]
            : [],
      });
    },
    root,
    query,
  );
  assert.equal(snapshot.nodes.length, 1);
  assert.equal(snapshot.nodes[0].id, "r");
  assert.equal(snapshot.nodes[0].sources[0]?.relativePath, "service.yaml");
  assert.ok(
    commands.some(
      (args) =>
        args[1] === "rollout.delivery.example.com" &&
        args.includes("--namespace=dev"),
    ),
  );
  assert.ok(
    commands.every((args) => args[1] !== "secret" && args[1] !== "secrets"),
  );
});

test("cluster overview keeps pending, system and manually installed resources visible", async (t) => {
  const root = await workspace(t, { "chart/Chart.yaml": "apiVersion: v2\nname: api\nversion: 0.1.0\n" });
  const rows: Record<string, unknown[]> = {
    pods: [
      { metadata: object("pending", "pending"), status: { phase: "Pending" } },
      { metadata: object("dns", "dns", { namespace: "kube-system" }) },
    ],
    services: [{ metadata: object("orphan", "manual-service", { creationTimestamp: "2026-12-07T04:22:13Z" }) }],
    "deployments.apps": [{
      metadata: object("helm", "helm-app", {
        labels: { "app.kubernetes.io/managed-by": "Helm" },
        annotations: { "meta.helm.sh/release-name": "stage", "meta.helm.sh/release-namespace": "dev" },
      }),
    }],
    configmaps: [{ metadata: object("config", "config") }],
  };
  const requests: string[] = [];
  const snapshot = await collectKubernetes(async ([command, resource]) => {
    if (command === "config") return "lab";
    assert.equal(command, "get");
    requests.push(resource);
    if (resource === "roles.rbac.authorization.k8s.io") throw new Error("Forbidden");
    return JSON.stringify({ items: rows[resource] ?? [] });
  }, root, { ...query, namespace: "" });
  const byId = new Map(snapshot.nodes.map(node => [node.id, node]));
  assert.equal(byId.get("pending")?.state, "Pending");
  assert.equal(byId.get("dns")?.scope, "kube-system");
  assert.equal(byId.get("orphan")?.createdAt, "2026-12-07T04:22:13Z");
  assert.equal(byId.get("orphan")?.sourceIssue, "no-match");
  assert.equal(byId.get("config")?.resourceKind, "ConfigMap");
  assert.equal(byId.get("helm")?.managedBy, "Helm");
  assert.equal(byId.get("helm")?.sourceIssue, "helm-missing");
  assert.ok(snapshot.notices.some(notice => notice.code === "helm-missing"));
  assert.ok(snapshot.notices.some(notice => notice.code === "owners" && notice.detail === "Role"));
  assert.ok(!requests.some(type => type.startsWith("secret")));
});

test("Helm release comments preserve the template and prefer a literal container name over the document header", async (t) => {
  const root = await workspace(t, {
    "chart/Chart.yaml": "apiVersion: v2\nname: webchart\nversion: 0.1.0\n",
    "chart/templates/workload.yaml":
      deployment.replace("name: web", "name: {{ .Release.Name }}") +
      "\n---\nkind: Service\n",
  });
  const index = await deploymentSources(root);
  const resolve = index.helmManifest(
    (
      "# Source: webchart/templates/workload.yaml\n" +
      deployment.replace("name: web", "name: installed")
    ).replaceAll("\n", "\r\n"),
    "dev",
  );
  const ref = {
    kind: "Deployment",
    apiVersion: "apps/v1",
    namespace: "dev",
    name: "installed",
  };
  await assert.doesNotReject(async () => {
    const [source] = await resolve(ref, ["app"]);
    assert.equal(source.line, 10);
    assert.equal(source.relativePath, "chart/templates/workload.yaml");
    assert.equal(
      (await resolve(ref, ["name-that-only-exists-after-render"]))[0].line,
      2,
    );
    assert.deepEqual(await resolve({ ...ref, namespace: "prod" }, ["app"]), []);
  });
  assert.deepEqual(await index.explicit("../other.yaml#L1"), []);
  assert.equal(
    (await index.explicit("chart/templates/workload.yaml#L10"))[0].line,
    10,
  );
});

test("Docker resolves a relocated Compose file and counts each real established socket once", async (t) => {
  const root = await workspace(t, {
    "compose.yaml":
      "name: sample\nservices:\n  web:\n    image: nginx\n  api:\n    image: nginx\n",
  });
  const ids = ["a".repeat(64), "b".repeat(64)];
  const labels = {
    "com.docker.compose.project": "sample",
    "com.docker.compose.project.working_dir": "/srv/sample",
    "com.docker.compose.project.config_files": "/srv/sample/compose.yaml",
  };
  const records = ids.map((id, i) => ({
    id,
    name: "/" + ["web", "api"][i],
    state: "running",
    image: "nginx",
    labels: { ...labels, "com.docker.compose.service": ["web", "api"][i] },
    networks: {
      sample: { NetworkID: "region", IPAddress: "172.21.0." + (i + 2) },
    },
  }));
  let samples = 0;
  const snapshot = await collectDocker(
    async ([cmd, ...args]) => {
      if (cmd === "ps") return ids.join("\n");
      if (cmd === "context") return "desktop-linux\nlab\n";
      if (cmd === "inspect")
        return records.map((data) => JSON.stringify(data)).join("\n");
      assert.deepEqual(args.slice(1), [
        "/bin/cat",
        "/proc/net/tcp",
        "/proc/net/tcp6",
      ]);
      const endpoints =
        args[0] === ids[0]
          ? "020015AC:C000 030015AC:0050"
          : "030015AC:0050 020015AC:C000";
      samples++;
      return (
        "sl local_address rem_address st\n0: " +
        endpoints +
        " 01\n1: " +
        endpoints +
        " 06"
      );
    },
    root,
    true,
  );
  assert.equal(samples, 2);
  assert.deepEqual(snapshot.observation, {
    coverage: 2,
    total: 2,
    unavailableReaders: 0,
    deniedReaders: 0,
  });
  assert.equal(snapshot.nodes[0].sources[0].relativePath, "compose.yaml");
  assert.equal(snapshot.nodes[0].sources[0].line, 3);
  assert.equal(
    snapshot.links.filter((link) => link.kind === "network").length,
    2,
  );
  assert.deepEqual(
    snapshot.links.filter((link) => link.kind === "tcp"),
    [
      {
        from: ids[0],
        to: ids[1],
        kind: "tcp",
        count: 1,
        detail: "TCP 49152 ↔ 80",
      },
    ],
  );
});

test("Hubble shows a directed observed request and ignores records for a replaced Pod IP", async () => {
  const pods = ["client", "server"].map((name, i) => ({
    metadata: object(name, name),spec:{nodeName:"worker"},
    status: { podIP: "10.0.0." + (i + 2) },
  }));
  const flow = {
    verdict: "FORWARDED",
    IP: { source: "10.0.0.2", destination: "10.0.0.3" },
    source: { namespace: "dev", pod_name: "client" },
    destination: { namespace: "dev", pod_name: "server" },
    l4: { TCP: { destination_port: 443 } },
  };
  const snapshot = await collectKubernetes(
    async ([cmd, resource]) => {
      assert.match(cmd, /^(get|config)$/);
      return cmd === "config"
        ? "lab"
        : JSON.stringify({ items: resource === "pods" ? pods : resource==="nodes"?[{metadata:{uid:"n",name:"worker"}}]:[] });
    },
    undefined,
    { ...query, observations: true, relay: "localhost:4245" },
    async (args) => {
      assert.deepEqual(args, [
        "--server=localhost:4245",
        "observe",
        "--last=600",
        "--output=json",
      ]);
      return [
        flow,
        {
          ...flow,
          verdict: "DROPPED",
          IP: { ...flow.IP, destination: "10.0.0.9" },
        },
      ]
        .map((row) => JSON.stringify({ flow: row }))
        .join("\n");
    },
  );
  assert.deepEqual(snapshot.links, [
    {
      from: "client",
      to: "server",
      kind: "forwarded",
      count: 1,
      detail: "TCP :443",
    },
  ]);
});
