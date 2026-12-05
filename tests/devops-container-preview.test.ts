import assert from "node:assert/strict";
import test from "node:test";
import type { DevOpsNode, DevOpsSnapshot } from "../src/shared/devops";
import { workloadContainerPreviews } from "../src/renderer/devops-project-view";

test("rollout marks a removed ReplicaSet container and leaves injected Pod containers alone", () => {
  const web = { kind: "app", name: "web", image: "nginx:1.28" } as const;
  const cache = { kind: "app", name: "cache", image: "redis:7.4" } as const;
  const proxy = { kind: "app", name: "proxy", image: "envoy:1.37" } as const;
  const manifest: DevOpsNode = {
    id: "local", kind: "pod", resourceKind: "Deployment", name: "web", scope: "lab",
    sources: [], containers: [web],
  };
  const plan: DevOpsSnapshot = {
    nodes: [manifest], links: [], contexts: [], notices: [], sampledAt: 0,
    comparison: { baseline: "cluster", added: [], unverified: [], workloadContainers: [
      { id: manifest.id, containers: [web] },
    ] },
  };
  const pod: DevOpsNode = {
    id: "pod", kind: "pod", resourceKind: "Pod", name: "old-pod", scope: "lab", owner: "Deployment/web",
    sources: [], containers: [web, cache, proxy], revisionContainers: [web, cache],
  };
  assert.deepEqual(workloadContainerPreviews([pod], plan).get(pod.id), {
    manifest, local: [], template: [{ action: "remove", container: cache }],
  });
  assert.equal(workloadContainerPreviews([{ ...pod, revisionContainers: undefined }], plan).size, 0);
});
