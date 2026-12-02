export const resource="apiVersion: v1\nkind: ConfigMap\nmetadata: {name: demo}\ndata: {key: original}\n";
export const patch="apiVersion: v1\nkind: ConfigMap\nmetadata: {name: demo}\ndata: {patched: applied}\n";
export const replacement="sourceValue: changed\ntargets: [{select: {name: demo}, fieldPaths: [data.key]}]\n";
export const proofFiles=["src/main/kustomize-diagnostics.ts","src/shared/kustomize-help.ts","resources/schemas/kustomize.json","scripts/diagnostics/kustomize-cases.json","scripts/diagnostics/kustomize-fixtures.mjs","tests/e2e/kustomize.spec.ts"];
export function source(part) {
  const header=["apiVersion: kustomize.config.k8s.io/v1beta1","kind: Kustomization","resources: [cm.yaml]"];
  return [...header.filter(line=>line.split(":")[0]!==part.split(":")[0]),part].join("\n")+"\n";
}
