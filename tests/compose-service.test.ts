import assert from "node:assert/strict";
import test from "node:test";
import {composeActions,composeMarkers} from "../src/main/compose-service-diagnostics";

const file = "/work/observability.yaml";
const doc = (fields:string) => ({text:"services:\n  app:\n    image: busybox\n"+fields+"\n"});
test("Compose compares equivalent resource quantities and handles literal zero like Compose",()=>{
  const valid = doc("    cpus: 1.0\n    mem_limit: 1MiB\n    mem_reservation: 0\n    pids_limit: 0\n    deploy:\n      resources:\n        limits: {memory: 1024k, cpus: '1', pids: 3}\n        reservations: {memory: 16m}");
  assert.deepEqual(composeMarkers(file,valid),[]);
  assert.deepEqual(composeMarkers(file,doc("    scale: 0\n    deploy: {replicas: 2}")).map(i=>i.code),["scale"]);
});
test("Compose leaves interpolation, tagged overrides, aliases and unrelated YAML to their own contexts",()=>{
  for (const fields of [
    '    scale: ${WORKERS:-1}\n    deploy: {replicas: 2}', "    scale: &n 4\n    deploy: {replicas: *n}",
    "    scale: 2\n    deploy: !override {replicas: 4}", "    scale: 2\n    deploy: {replicas: 4",
    "    scale: 4\n  other:\n    image: busybox\n    deploy: {replicas: 1}",
    "    healthcheck: {test: 'echo ok'}",
  ]) assert.deepEqual(composeMarkers(file,doc(fields)),[]);
  assert.deepEqual(composeMarkers("/work/deployment.yaml",{text:"apiVersion: v1\nkind: ConfigMap\nservices:\n  app:\n    scale: 2\n    deploy: {replicas: 4}\n"}),[]);
});
test("either resource setting can be selected and a real executable in healthcheck is not replaced by a guessed mode",()=>{
  const cfg = doc("    cpus: 0.5\n    deploy: {resources: {limits: {cpus: '0.1'}}}");
  assert.equal(composeActions("file:///app.yaml",file,cfg,3,3).length,2);
  assert.equal(composeActions("file:///app.yaml",file,cfg,4,4).length,2);
  assert.deepEqual(composeActions("file:///app.yaml",file,cfg,2,2),[]);
  const health = doc("    healthcheck: {test: [curl, http://localhost]}");
  assert.equal(composeMarkers(file,health)[0]?.code,"health-command");
  assert.deepEqual(composeActions("file:///app.yaml",file,health,3,3),[]);
});
