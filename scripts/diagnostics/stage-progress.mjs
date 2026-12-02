// These proof families were added in successive releases after 0.4.36.
// A later example must not change the recorded increment for an earlier release.
const releaseOrder = ["cmake-import/", "cmake-find/", "cpp-binding/", "cpp-special-member/", "cpp-constant/", "cpp-concept/", "stdio/", "cmake-probe/", "cpp-coroutine/", "msvc-link/", "cpp-cast/", "c-declaration/", "cpp-owner/", "cmake-genex/", "compose-service/", "cpp-chrono/", "cpp-optional-variant/", "cpp-runtime/", "tidy-library/", "cmake-install/", "tidy-container/", "clang-flow/", "kube-workload/", "elf-script/", "compose-mount/", "kustomize/", "helm-chart/", "actions-workflow/", "actions-call/", "prometheus-rules/", "prometheus-config/", "prometheus-test/", "prometheus-operator/", "prometheus-monitor/", "shell-command/", "shell-portability/", "hadolint/", "gitlab-pipeline/", "ansible-collections/", "ansible-platform/", "ansible-nested/", "ansible-container/", "jenkins-directives/", "logstash-pipeline/", "loki-config/", "alloy-config/"];
export function proofsBeforeRelease(reviewed, baselineProofs, provider) {
  const index = releaseOrder.indexOf(provider);
  if (index < 0) throw new Error("Unknown release proof family " + provider);
  const later = releaseOrder.slice(index);
  return [...baselineProofs, ...Object.values(reviewed).flat().filter(key => !later.some(prefix => key.startsWith(prefix)))];
}

// A reviewed cause can have several compiler or server codes. Count it once
// when at least one live proof passes and none of its aliases predates the stage.
export function newVerifiedCauses(reviewed, baselineProofs, currentProofs) {
  const baseline = new Set(baselineProofs);
  const owners = new Map();
  const confirmed = new Set();
  for (const [cause, proofs] of Object.entries(reviewed)) {
    if (!cause.trim() || !Array.isArray(proofs) || !proofs.length)
      throw new Error("Missing diagnostic proof for " + cause);
    for (const proof of proofs) {
      if (typeof proof !== "string" || !proof.includes("/"))
        throw new Error("Invalid diagnostic proof for " + cause);
      if (owners.has(proof))
        throw new Error("Diagnostic proof belongs to multiple entries: " + proof);
      owners.set(proof, cause);
    }
    if (!proofs.some(id => baseline.has(id)) && proofs.some(id => currentProofs.has(id)))
      confirmed.add(cause);
  }
  return confirmed;
}
