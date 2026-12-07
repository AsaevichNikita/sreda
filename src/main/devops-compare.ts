import type { DevOpsConfigQuery, DevOpsQuery, DevOpsSnapshot, KubernetesSettingsPreview } from "../shared/devops";
import type { ToolRegistry } from "./tools";
import { devopsConfiguration } from "./devops-config";
import { checkDevOpsQuery, devopsCommand } from "./devops";
import { kubernetesDiff } from "./kubernetes-diff";
import { kubeContainers } from "../shared/kubernetes-containers";
import { kubernetesPodSpec, kubernetesSettings } from "./kubernetes-settings";

function kubeList(output: string): Record<string, any>[] | undefined {
  try {
    const items = JSON.parse(output)?.items;
    if (Array.isArray(items)) return items;
  } catch {
    // The subprocess keeps a bounded output buffer. A truncated list is not
    // evidence of missing resources and must not be used as a baseline.
  }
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
const clusterRender = (config: DevOpsConfigQuery, namespace: string): DevOpsConfigQuery =>
  config.kind === "local" && config.workspace ? { ...config, releaseNamespace: namespace } : config;

export async function renderConfigurationForCluster(
  config: DevOpsConfigQuery,
  query: DevOpsQuery,
  root: string | undefined,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  const command = await comparisonKube(query, cwd, tools);
  return devopsConfiguration(clusterRender(config, await contextNamespace(command, query)), root, tools);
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
  const cmd = await comparisonKube(query, cwd, tools);
  const namespace = await contextNamespace(cmd, query);
  let desired: Record<string, any> | undefined;
  await devopsConfiguration(clusterRender(config, namespace), root, tools, (key, doc) => {
    if (key === id && !desired) desired = doc;
  });
  if (!desired) throw new Error("Missing Kubernetes declaration");
  const { scope, type, name } = identity(id, desired, namespace);
  if (config.kind === "local" && config.workspace && query.namespace && scope !== query.namespace)
    throw new Error("DEVOPS_PROFILE_NAMESPACE " + scope);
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
  const cmd = await comparisonKube(query, cwd, tools);
  const namespace = await contextNamespace(cmd, query);
  const resolvedScopes = new Map<string, string>();
  const declarations = new Map<string, Record<string, any>>();
  const groups = new Map<
    string,
    { scope: string; type: string; kind: string; nodes: { id: string; name: string }[] }
  >();
  const graph = await devopsConfiguration(clusterRender(config, namespace), root, tools, (id, doc) => {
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
  const added: string[] = [],
    matched: string[] = [],
    unverified: string[] = [];
  const workloadContainers: NonNullable<NonNullable<DevOpsSnapshot["comparison"]>["workloadContainers"]> = [];
  const settings: KubernetesSettingsPreview[] = [];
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
          const args = ["get", g.type, "--namespace=" + g.scope, "-o"];
          const previewSettings = g.kind === "Service" || g.nodes.some(node => withContainers.has(node.id));
          const items = previewSettings ? kubeList(await cmd([...args, "json"])) : undefined;
          if (previewSettings && !items) unverified.push("DEVOPS_SETTINGS_BASELINE " + g.scope + "/" + g.type);
          const rows = new Map((items ?? []).flatMap(item =>
            typeof item?.metadata?.name === "string" ? [[item.metadata.name, item] as const] : [],
          ));
          const names = items ? rows : new Set(
            (await cmd([...args, "custom-columns=NAME:.metadata.name", "--no-headers"]))
              .split(/\r?\n/).map(name => name.trim()).filter(Boolean),
          );
          const counts = new Map<string, number>();
          for (const { name } of g.nodes) counts.set(name, (counts.get(name) ?? 0) + 1);
          for (const node of g.nodes) {
            if (!names.has(node.name)) added.push(node.id);
            else if (counts.get(node.name) === 1) matched.push(node.id);
            const live = rows.get(node.name), desired = declarations.get(node.id);
            if (!live || !desired || counts.get(node.name) !== 1) continue;
            if (withContainers.has(node.id)) workloadContainers.push({
              id: node.id, containers: kubeContainers(kubernetesPodSpec(live, g.kind)),
            });
            const change = kubernetesSettings(node.id, desired, live);
            if (change.fields.length || change.replicas) settings.push(change);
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
  graph.comparison = { baseline: "cluster", added, matched, unverified, workloadContainers, kubernetesSettings: settings };
  return graph;
}
