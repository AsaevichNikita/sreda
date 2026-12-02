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
  const { scope, type, name } = identity(id, desired, query.namespace);
  const args = ["--request-timeout=8s", "--namespace=" + scope];
  if (query.kubeconfig) args.push("--kubeconfig=" + query.kubeconfig);
  if (query.context) args.push("--context=" + query.context);
  const cmd = devopsCommand(
    await tools.require("kubectl"),
    cwd,
    await tools.environment(),
    args,
  );
  const result = await cmd([
    "get",
    type,
    name,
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

function identity(id: string, desired: Record<string, any>, namespace: string) {
  const { kind, apiVersion, metadata } = desired;
  if (
    !/^[A-Z][A-Za-z0-9]+$/.test(kind) ||
    kind === "Secret" ||
    !/^([a-z0-9.-]+\/)?v[\w]+$/.test(apiVersion) ||
    !/^[a-z0-9][a-z0-9.-]*$/.test(metadata.name)
  )
    throw new Error("Invalid Kubernetes identity");
  const declaredScope = JSON.parse(id)[2];
  const scope =
    metadata.namespace ||
    (declaredScope !== "default" && declaredScope) ||
    namespace ||
    "default";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(scope)) throw new Error("Invalid namespace");
  const type =
    kind.toLowerCase() +
    (apiVersion.includes("/") ? "." + apiVersion.split("/")[0] : "");

  return { scope, type, name: String(metadata.name) };
}

export async function compareConfigurationMap(
  config: DevOpsConfigQuery,
  query: DevOpsQuery,
  root: string | undefined,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  const groups = new Map<
    string,
    { scope: string; type: string; nodes: { id: string; name: string }[] }
  >();
  const graph = await devopsConfiguration(config, root, tools, (id, doc) => {
    const { scope, type, name } = identity(id, doc, query.namespace),
      key = JSON.stringify([scope, type]);
    const group = groups.get(key);
    if (!group) { groups.set(key,{scope,type,nodes:[{id,name}]}); return; }
    group.nodes.push({ id, name });
  });
  if (!groups.size)
    throw new Error(
      graph.notices.some((n) => n.code === "config-yaml")
        ? "DEVOPS_INVALID_YAML " +
            graph.notices
              .filter((n) => n.code === "config-yaml")
              .map((n) => n.detail)
              .join(", ")
        : "DEVOPS_NO_DECLARATIONS",
    );
  const prefix = ["--request-timeout=8s"];
  if (query.kubeconfig) prefix.push("--kubeconfig=" + query.kubeconfig);
  if (query.context) prefix.push("--context=" + query.context);
  const cmd = devopsCommand(
    await tools.require("kubectl"),
    cwd,
    await tools.environment(),
    prefix,
  );
  const added: string[] = [],
    unverified: string[] = [];
  const jobs = [...groups.values()];
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(async (g) => {
        try {
          const result = await cmd([
            "get",
            g.type,
            "--namespace=" + g.scope,
            "-o",
            "custom-columns=NAME:.metadata.name",
            "--no-headers",
          ]);
          const names = new Set(result.split(/\s+/));
          for (const n of g.nodes) if (!names.has(n.name)) added.push(n.id);
        } catch (error) {
          unverified.push(
            g.scope +
              "/" +
              g.type +
              " · " +
              (error instanceof Error ? error.message : String(error)),
          );
        }
      }),
    );
  }
  graph.comparison = { baseline: "cluster", added, unverified };
  return graph;
}
