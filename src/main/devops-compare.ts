import { stringify } from "yaml";
import type { DevOpsConfigQuery, DevOpsQuery } from "../shared/devops";
import type { ToolRegistry } from "./tools";
import { devopsConfiguration } from "./devops-config";
import { checkDevOpsQuery, devopsCommand } from "./devops";
export async function compareConfiguration(
  config: DevOpsConfigQuery,
  query: DevOpsQuery,
  id: string,
  root: string | undefined,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  let desired: Record<string, any> | undefined;
  await devopsConfiguration(config, root, tools, (key, doc) => {
    if (key === id) desired = doc;
  });
  if (!desired) throw new Error("Missing Kubernetes declaration");
  const { kind, apiVersion, metadata } = desired;
  if (
    !/^[A-Z][A-Za-z0-9]+$/.test(kind) ||
    kind === "Secret" ||
    !/^([a-z0-9.-]+\/)?v[\w]+$/.test(apiVersion) ||
    !/^[a-z0-9][a-z0-9.-]*$/.test(metadata.name)
  )
    throw new Error("Invalid Kubernetes identity");
  const scope = metadata.namespace || JSON.parse(id)[2] || "default";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(scope)) throw new Error("Invalid namespace");
  const args = ["--request-timeout=8s", "--namespace=" + scope];
  if (query.kubeconfig) args.push("--kubeconfig=" + query.kubeconfig);
  if (query.context) args.push("--context=" + query.context);
  const cmd = devopsCommand(
    await tools.require("kubectl"),
    cwd,
    await tools.environment(),
    args,
  );
  const type =
    kind.toLowerCase() +
    (apiVersion.includes("/") ? "." + apiVersion.split("/")[0] : "");
  const result = await cmd([
    "get",
    type,
    metadata.name,
    "--ignore-not-found",
    "-o",
    "json",
  ]);
  const clean = (doc: Record<string, any>) => {
    delete doc.status;
    for (const key of [
      "uid",
      "resourceVersion",
      "generation",
      "creationTimestamp",
      "managedFields",
    ])
      delete doc.metadata[key];
    if (doc.metadata.annotations) {
      delete doc.metadata.annotations[
        "kubectl.kubernetes.io/last-applied-configuration"
      ];
      delete doc.metadata.annotations["config.kubernetes.io/origin"];
      if (!Object.keys(doc.metadata.annotations).length)
        delete doc.metadata.annotations;
    }
    return stringify(doc, { sortMapEntries: true });
  };
  return {
    original: result.trim() ? clean(JSON.parse(result)) : "",
    modified: clean(desired),
  };
}
