import type {
  DevOpsConnection,
  DevOpsKubeconfig,
  DevOpsQuery,
} from "../shared/devops";
import { checkDevOpsQuery, devopsCommand } from "./devops";
import type { ToolRegistry } from "./tools";

type KubeCommand = (args: string[]) => Promise<string>;

async function kubectl(
  tools: ToolRegistry,
  cwd: string,
  file?: string,
  context?: string,
) {
  const [executable, env] = await Promise.all([
    tools.require("kubectl"),
    tools.environment(),
  ]);
  const flags = ["--request-timeout=8s"];
  if (file) flags.push("--kubeconfig=" + file);
  if (context) flags.push("--context=" + context);
  return devopsCommand(executable, cwd, env, flags);
}

export async function inspectDevOpsKubeconfig(
  file: string,
  cwd: string,
  tools: ToolRegistry,
): Promise<DevOpsKubeconfig> {
  const command = await kubectl(tools, cwd, file);
  const [output, current] = await Promise.all([
    command(["config", "get-contexts", "-o", "name"]),
    command(["config", "current-context"]).then(
      (output) => output.trim(),
      () => "",
    ),
  ]);
  const contexts = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!contexts.length) throw new Error("DEVOPS_KUBE_NO_CONTEXT");
  return { file, contexts, current };
}

export async function listDevOpsKubeContexts(file: string | undefined, cwd: string, tools: ToolRegistry) {
  const command = await kubectl(tools, cwd, file);
  const output = await command(["config", "get-contexts", "-o", "name"]);
  return output.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

export async function probeDevOpsKubeConnection(
  command: KubeCommand,
  context: string,
  namespace: string,
): Promise<DevOpsConnection> {
  const chosen =
    context || (await command(["config", "current-context"])).trim();
  const pods = namespace
    ? "/api/v1/namespaces/" + namespace + "/pods?limit=1"
    : "/api/v1/pods?limit=1";
  const [server, version] = await Promise.all([
    command([
      "config",
      "view",
      "--minify",
      "-o",
      "jsonpath={.clusters[0].cluster.server}",
    ]),
    command(["get", "--raw=/version"]),
    command(["get", "--raw=" + pods]),
  ]);
  const gitVersion = JSON.parse(version).gitVersion;
  if (typeof gitVersion !== "string" || !gitVersion)
    throw new Error("DEVOPS_KUBE_NO_VERSION");
  const address = new URL(server.trim());
  return { context: chosen, server: address.host, version: gitVersion };
}

export async function testDevOpsKubeConnection(
  query: DevOpsQuery,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  if (query.runtime !== "kubernetes") throw new Error("DEVOPS_CONFIG_INPUT");
  const command = await kubectl(tools, cwd, query.kubeconfig, query.context);
  return probeDevOpsKubeConnection(command, query.context, query.namespace);
}
