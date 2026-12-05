import type { DevOpsConfigQuery, DevOpsQuery, DevOpsSnapshot } from "../shared/devops";
import type { ToolRegistry } from "./tools";
import { devopsConfiguration } from "./devops-config";
import { checkDevOpsQuery, devopsCommand } from "./devops";
import { kubernetesDiff } from "./kubernetes-diff";
import { kubeContainerFields, kubeContainerKinds, kubePodSpecPath, type KubeContainer } from "../shared/kubernetes-containers";

function containerColumns(kind: string) {
  const spec = "." + kubePodSpecPath(kind).join(".");
  return kubeContainerKinds.flatMap(role => {
    const field = `${spec}.${kubeContainerFields[role]}[*]`;
    return [`${role}:${field}.name`, `${role}Image:${field}.image`];
  });
}

function parseContainerColumns(columns: string[]): KubeContainer[] {
  return kubeContainerKinds.flatMap((kind, index) => {
    const names = columns[index * 2].split(",");
    const images = columns[index * 2 + 1].split(",");
    return names.flatMap((name, position) => name && name !== "<none>" ? [{
      kind,
      name,
      image: names.length === images.length && images[position] !== "<none>" ? images[position] : undefined,
    }] : []);
  });
}

async function comparisonKube(query: DevOpsQuery, cwd: string, tools: ToolRegistry) {
  const args = ["--request-timeout=8s"];
  if (query.kubeconfig) args.push("--kubeconfig=" + query.kubeconfig);
  if (query.context) args.push("--context=" + query.context);
  return devopsCommand(await tools.require("kubectl"), cwd, await tools.environment(), args);
}

async function contextNamespace(kube: Awaited<ReturnType<typeof comparisonKube>>, query: DevOpsQuery) {
  if (query.namespace) return query.namespace;
  const value = await kube(["config", "view", "--minify", "-o", "jsonpath={.contexts[0].context.namespace}"])
    .catch(() => "");
  const namespace = value.trim();
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(namespace) ? namespace : "default";
}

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
    if (key === id && !desired) desired = doc;
  });
  if (!desired) throw new Error("Missing Kubernetes declaration");
  const cmd = await comparisonKube(query, cwd, tools);
  const { scope, type, name } = identity(id, desired, await contextNamespace(cmd, query));
  const result = await cmd([
    "get",
    type,
    name,
    "--namespace=" + scope,
    "--ignore-not-found",
    "-o",
    "json",
  ]);
  return kubernetesDiff(desired, result.trim() ? JSON.parse(result) : undefined);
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
  const resolvedScopes = new Map<string, string>();
  const declarations = new Map<string, Record<string, any>>();
  const groups = new Map<
    string,
    { scope: string; type: string; kind: string; nodes: { id: string; name: string }[] }
  >();
  const graph = await devopsConfiguration(config, root, tools, (id, doc) => {
    if (!declarations.has(id)) declarations.set(id, doc);
  });
  if (!declarations.size)
    throw new Error(
      graph.notices.some((n) => n.code === "config-yaml")
        ? "DEVOPS_INVALID_YAML " +
            graph.notices
              .filter((n) => n.code === "config-yaml")
              .map((n) => n.detail)
              .join(", ")
        : "DEVOPS_NO_DECLARATIONS",
    );
  const cmd = await comparisonKube(query, cwd, tools);
  const namespace = await contextNamespace(cmd, query);
  const added: string[] = [],
    unverified: string[] = [];
  const workloadContainers: NonNullable<NonNullable<DevOpsSnapshot["comparison"]>["workloadContainers"]> = [];
  const withContainers = new Set(graph.nodes.filter(node => node.containers !== undefined).map(node => node.id));
  for (const [id, declaration] of declarations) {
    let resource: ReturnType<typeof identity>;
    try {
      resource = identity(id, declaration, namespace);
    } catch (error) {
      unverified.push(String(error instanceof Error ? error.message : error));
      continue;
    }
    const { scope, type, name } = resource;
    if (query.namespace && scope !== query.namespace) continue;
    resolvedScopes.set(id, scope);
    const key = JSON.stringify([scope, type]);
    const group = groups.get(key);
    if (group) group.nodes.push({ id, name });
    else groups.set(key, { scope, type, kind: declaration.kind, nodes: [{ id, name }] });
  }
  const jobs = [...groups.values()];
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(async (g) => {
        try {
          const columns = ["NAME:.metadata.name"];
          if (g.nodes.some(node => withContainers.has(node.id))) columns.push(...containerColumns(g.kind));
          const result = await cmd([
            "get",
            g.type,
            "--namespace=" + g.scope,
            "-o",
            "custom-columns=" + columns.join(","),
            "--no-headers",
          ]);
          const rows = new Map(result.trim().split(/\r?\n/).map(line => {
            const [name, ...values] = line.trim().split(/\s+/);
            return [name, values];
          }));
          for (const node of g.nodes) {
            const names = rows.get(node.name);
            if (!names) added.push(node.id);
            else if (withContainers.has(node.id) && names.length === kubeContainerKinds.length * 2) {
              workloadContainers.push({ id: node.id, containers: parseContainerColumns(names) });
            }
          }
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
  for (const node of graph.nodes) {
    const scope = resolvedScopes.get(node.id);
    if (scope) node.scope = scope;
  }
  if (query.namespace) {
    graph.nodes = graph.nodes.filter(node => resolvedScopes.has(node.id));
    graph.links = graph.links.filter(link => resolvedScopes.has(link.from) && resolvedScopes.has(link.to));
  }
  graph.comparison = { baseline: "cluster", added, unverified, workloadContainers };
  return graph;
}
