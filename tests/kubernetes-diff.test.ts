import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { kubernetesDiff } from "../src/main/kubernetes-diff";

const api = {
  apiVersion: "apps/v1",
  kind: "Deployment",
  metadata: { name: "api", namespace: "lab" },
};

test("Kubernetes diff shows an undeployed manifest as an addition", () => {
  const redis = { ...api, metadata: { name: "redis", namespace: "lab" } };
  const diff = kubernetesDiff(redis);
  assert.equal(diff.original, "");
  assert.deepEqual(parse(diff.modified), redis);
});

test("Kubernetes diff keeps real drift and previously declared removals", () => {
  const previous = {
    ...api,
    spec: { replicas: 1, revisionHistoryLimit: 3, template: {
      spec: { containers: [{ name: "api", image: "nginx:1.26" }, { name: "worker", image: "redis:7" }] },
    } },
  };
  const desired = {
    ...api,
    spec: { replicas: 3, template: { spec: { containers: [{ name: "api", image: "nginx:1.28" }] } } },
  };
  const live = {
    ...previous,
    metadata: {
      ...api.metadata,
      resourceVersion: "10",
      annotations: {
        "deployment.kubernetes.io/revision": "4",
        "kubectl.kubernetes.io/last-applied-configuration": JSON.stringify(previous),
      },
    },
    spec: { ...previous.spec, replicas: 2, progressDeadlineSeconds: 600, template: {
      spec: { dnsPolicy: "ClusterFirst", containers: [
        { name: "injected-proxy", image: "envoy", imagePullPolicy: "IfNotPresent" },
        { name: "api", image: "nginx:1.27", imagePullPolicy: "IfNotPresent" },
        { name: "worker", image: "redis:7" },
      ] },
    } },
    status: { readyReplicas: 2 },
  };
  const diff = kubernetesDiff(desired, live);
  assert.deepEqual(parse(diff.modified), desired);
  assert.deepEqual(parse(diff.original), {
    ...previous,
    spec: { ...previous.spec, replicas: 2, template: { spec: {
      containers: [{ name: "api", image: "nginx:1.27" }, { name: "worker", image: "redis:7" }],
    } } },
  });
});

test("a manifest outside kubectl apply compares declared fields and ignores the assigned namespace", () => {
  const desired = { ...api, metadata: { name: "api" }, spec: { replicas: 1 } };
  const diff = kubernetesDiff(desired, {
    ...api,
    metadata: { ...api.metadata, annotations: { "kubectl.kubernetes.io/last-applied-configuration": "bad json" } },
    spec: { replicas: 1, strategy: { type: "RollingUpdate" } },
  });
  assert.equal(diff.original, diff.modified);
});

test("controller template diff retains deleted containers without last-applied", () => {
  const desired = {
    ...api, spec: { template: { spec: { containers: [{ name: "web", image: "nginx:1.28" }] } } },
  };
  const live = {
    ...api, spec: { template: { spec: { containers: [
      { name: "web", image: "nginx:1.27", imagePullPolicy: "IfNotPresent" },
      { name: "cache", image: "redis:7.4", imagePullPolicy: "IfNotPresent" },
    ] } } },
  };
  const diff = kubernetesDiff(desired, live);
  assert.deepEqual(parse(diff.original).spec.template.spec.containers, [
    { name: "web", image: "nginx:1.27" },
    { name: "cache", image: "redis:7.4" },
  ]);
  assert.deepEqual(parse(diff.modified), desired);
});

test("the YAML diff keeps removed ports and environment declarations without last-applied", () => {
  const { kind, apiVersion, metadata } = api;
  const manifest = (container: object) => ({
    kind, apiVersion, metadata,
    spec: { template: { spec: { containers: [{ name: "web", image: "nginx:1.28", ...container }] } } },
  });
  const desired = manifest({ ports: [{ name: "http", containerPort: 8080 }] });
  const live = manifest({
    ports: [{ name: "http", containerPort: 80, protocol: "TCP" }, { name: "health", containerPort: 9090 }],
    envFrom: [{ configMapRef: { name: "legacy" } }],
  });
  const diff = kubernetesDiff(desired, live);
  assert.deepEqual(parse(diff.original), manifest({
    ports: [{ name: "http", containerPort: 80 }, { name: "health", containerPort: 9090 }],
    envFrom: [{ configMapRef: { name: "legacy" } }],
  }));
  assert.deepEqual(parse(diff.modified), desired);
});
