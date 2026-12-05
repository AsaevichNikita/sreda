import assert from "node:assert/strict";
import test from "node:test";
import { kubernetesSettings } from "../src/main/kubernetes-settings";

const deployment = (spec: object) => ({ kind: "Deployment", spec });

test("replicas use the live desired count and support zero; unset replicas keep autoscaling", () => {
  const live = deployment({ replicas: 5 });
  assert.deepEqual(kubernetesSettings("api", deployment({ replicas: 0 }), live).replicas, { before: 5, after: 0 });
  assert.equal(kubernetesSettings("api", deployment({}), live).replicas, undefined);
  assert.equal(kubernetesSettings("api", deployment({ replicas: "0" }), live).replicas, undefined);
  const previouslyApplied = { ...live, apiVersion: "apps/v1", metadata: { name: "api", annotations: {
    "kubectl.kubernetes.io/last-applied-configuration": JSON.stringify({ ...live, apiVersion: "apps/v1", metadata: { name: "api" } }),
  } } };
  assert.deepEqual(kubernetesSettings("api", deployment({}), previouslyApplied).replicas, { before: 5, after: 1 });
});

test("CronJob compares init sidecar settings and environment order without serializing values", () => {
  const cron = (env: object[], envFrom: object[], ports: object[]) => ({ kind: "CronJob", spec: {
    jobTemplate: {
      spec: { template: { spec: { initContainers: [{ name: "sidecar", env, envFrom, ports }] } } },
    },
  } });
  const name = "sidecar";
  const old = [{ name: "A", value: "private-old" }, { name: "B", value: "$(A)" }];
  const current = [{ name: "B", value: "$(A)" }, { name: "A", value: "private-new" }];
  const change = kubernetesSettings("cron",
    cron(current, [{ secretRef: { name: "application" }, prefix: "APP_" }], [{ name: "health", containerPort: 9000, protocol: "UDP" }]),
    cron(old, [{ configMapRef: { name: "settings" } }], [{ name: "health", containerPort: 9000 }]),
  );
  const container = { kind: "init", name };
  assert.deepEqual(change.fields, [
    { kind: "port", name: "health", before: "9000/TCP", after: "9000/UDP", container },
    { kind: "environment", name: "A", before: "", after: "", container },
    { kind: "environment", name: "env", container, order: true },
    { kind: "environment", name: "envFrom · Secret/application", before: undefined, after: "Secret/application · prefix APP_", container },
    { kind: "environment", name: "envFrom · ConfigMap/settings", before: "ConfigMap/settings", container },
  ]);
  assert.doesNotMatch(JSON.stringify(change), /private|\$\(A\)/);
});

test("Service compares named target and explicitly declared NodePort but ignores allocation and TCP defaults", () => {
  const service = (port: object) => ({ kind: "Service", spec: { ports: [port] } });
  const desired = { name: "web", port: 80 };
  const live = service({ ...desired, protocol: "TCP", targetPort: 80, nodePort: 30_080 });
  assert.deepEqual(kubernetesSettings("svc", service(desired), live).fields, []);
  const changed = service({ ...desired, targetPort: "http", nodePort: 30_081 });
  assert.deepEqual(kubernetesSettings("svc", changed, live).fields, [{
    kind: "port", name: "web", container: undefined,
    before: "80/TCP (targetPort 80) · NodePort 30080", after: "80/TCP (targetPort http) · NodePort 30081",
  }]);
});
