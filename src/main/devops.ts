import type { ChildProcess } from "node:child_process";
import { deploymentSources, type WorkloadRef } from "./devops-sources";
import { hubbleConnections, tcpConnections } from "./devops-observations";
import { execute, killTree } from "./process";
import type { ToolRegistry } from "./tools";
import type {
  DevOpsLink,
  DevOpsNode,
  DevOpsQuery,
  DevOpsSnapshot,
} from "../shared/devops";
import { kubeContainers } from "../shared/kubernetes-containers";

type Command = (
  args: string[],
  allowPartial?: (stdout: string) => boolean,
) => Promise<string>;
const podName = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;
const contextName = /^[^\u0000-\u001f]{1,300}$/;
const containerId = /^[a-f0-9]{64}$/;
const list = (output: string) =>
  output
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
const values = <T>(value: T[] | undefined | null) =>
  Array.isArray(value) ? value : [];

export function checkDevOpsQuery(query: DevOpsQuery) {
  if (
    !query ||
    !["docker", "kubernetes"].includes(query.runtime) ||
    typeof query.observations !== "boolean" ||
    [query.context, query.namespace, query.relay].some(
      (value) => typeof value !== "string",
    ) ||
    (query.context && !contextName.test(query.context)) ||
    (query.worker && !/^[a-z0-9][a-z0-9.-]{0,252}$/.test(query.worker)) ||
    (query.namespace &&
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(query.namespace)) ||
    (query.relay &&
      !/^(?:[\w.-]+|\[[a-f\d:]+\]):[1-9]\d{0,4}$/i.test(query.relay)) ||
    (query.relay && Number(query.relay.split(":").at(-1)) > 65535)
  )
    throw new Error("Invalid DevOps connection settings");
}

export function devopsCommand(
  executable: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  prefix: string[] = [],
): Command {
  return async (args, allowPartial) => {
    let child: ChildProcess | undefined,
      timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        execute(executable, [...prefix, ...args], cwd, {
          env,
          spawned: (process) => {
            child = process;
          },
        }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            void killTree(child ?? null).catch(() => child?.kill());
            reject(new Error("Runtime request timed out"));
          }, 9500);
        }),
      ]);
      if (result.code !== 0 && !allowPartial?.(result.stdout)) {
        const message = list(result.stderr)
          .filter((line) => !line.includes("memcache.go:"))
          .at(-1);
        throw new Error(
          message?.replace(/\x1b\[[0-9;]*m/g, "").slice(-320) ||
            `Runtime request failed (${result.code})`,
        );
      }
      return result.stdout;
    } finally {
      clearTimeout(timeout);
    }
  };
}
const hasSocketTable = (output: string) => output.includes("local_address");

interface DockerContainer {
  id: string;
  name: string;
  state: string;
  image: string;
  labels?: Record<string, string>;
  mode?: string;
  networks?: Record<
    string,
    { NetworkID?: string; IPAddress?: string; GlobalIPv6Address?: string }
  >;
}

export async function collectDocker(
  docker: Command,
  root: string | undefined,
  observations: boolean,
): Promise<DevOpsSnapshot> {
  const [inventory, contexts] = await Promise.all([
    docker(["ps", "--all", "--quiet", "--no-trunc"]),
    docker(["context", "ls", "--format", "{{.Name}}"]).then(list, () => []),
  ]);
  const ids = list(inventory).filter((id) => containerId.test(id)),
    nodes: DevOpsNode[] = [],
    links: DevOpsLink[] = [];
  const notices: DevOpsSnapshot["notices"] = [];
  const snapshot = {
    nodes,
    links,
    contexts,
    sampledAt: Date.now(),
    notices,
  } as DevOpsSnapshot;
  if (ids.length > 240) notices.push({ code: "limit" });
  if (!ids.length) return snapshot;
  const format =
    '{"id":{{json .Id}},"name":{{json .Name}},"state":{{json .State.Status}},"image":{{json .Config.Image}},"labels":{{json .Config.Labels}},"mode":{{json .HostConfig.NetworkMode}},"networks":{{json .NetworkSettings.Networks}}}';
  const containers = new Map<string, DockerContainer>();
  for (let i = 0; i < Math.min(ids.length, 240); i += 60) {
    const batch = ids.slice(i, Math.min(i + 60, 240));
    const inspected = await docker([
      "inspect",
      "--type=container",
      "--format",
      format,
      ...batch,
    ]);
    for (const record of list(inspected)) {
      const data = JSON.parse(record) as DockerContainer;
      if (batch.includes(data.id)) containers.set(data.id, data);
    }
  }
  const sources = await deploymentSources(root);
  if (sources.limited) notices.push({ code: "sources" });
  const networks = new Map<string, DevOpsNode>(),
    eligible: DockerContainer[] = [];
  for (const container of containers.values()) {
    const labels = container.labels ?? {};
    const node: DevOpsNode = {
      id: container.id,
      kind: "container",
      name: container.name.replace(/^\//, ""),
      state: container.state,
      scope: labels["com.docker.compose.project"],
      images: [container.image],
      addresses: [],
      sources: await sources.explicit(labels["sreda.dev/source"]),
    };
    if (!node.sources.length) node.sources = sources.compose(labels);
    nodes.push(node);
    for (const [name, network] of Object.entries(container.networks ?? {})) {
      if (name === "host" || name === "none" || !network.NetworkID) continue;
      const id = "network/" + network.NetworkID;
      if (!networks.has(id))
        networks.set(id, { id, kind: "network", name, sources: [] });
      const addresses = [network.IPAddress, network.GlobalIPv6Address].filter(
        (ip): ip is string => !!ip,
      );
      node.addresses!.push(...addresses);
      links.push({
        from: node.id,
        to: id,
        kind: "network",
        detail: addresses.join(", ") || undefined,
      });
    }
    if (
      node.addresses!.length &&
      container.state === "running" &&
      !container.mode?.startsWith("container:")
    )
      eligible.push(container);
  }
  const networkLinks = [...links];
  nodes.push(...networks.values());
  if (observations)
    await sampleSockets(
      snapshot,
      eligible.slice(0, 40).map(({ id }) => ({
        id,
        run: () =>
          docker(
            ["exec", id, "/bin/cat", "/proc/net/tcp", "/proc/net/tcp6"],
            hasSocketTable,
          ),
      })),
      eligible.length,
      networkLinks,
    );
  return snapshot;
}

interface Owner {
  uid: string;
  apiVersion: string;
  kind: string;
  name: string;
  controller?: boolean;
}
interface KubeObject {
  apiVersion?: string;
  kind?: string;
  metadata: {
    uid: string;
    name: string;
    namespace?: string;
    creationTimestamp?: string;
    ownerReferences?: Owner[];
    annotations?: Record<string, string>;
    labels?: Record<string, string>;
  };
  spec?: {
    containers?: { name: string; image: string }[];
    template?: { spec?: unknown };
    nodeName?: string;
    hostNetwork?: boolean;
    clusterIPs?: string[];
    clusterIP?: string;
  };
  status?: {
    phase?: string;
    podIP?: string;
    podIPs?: { ip: string }[];
    containerStatuses?: {
      name: string;
      ready: boolean;
      state?: {
        waiting?: { reason?: string };
        terminated?: { reason?: string; exitCode?: number };
      };
    }[];
    initContainerStatuses?: NonNullable<
      KubeObject["status"]
    >["containerStatuses"];
  };
  endpoints?: {
    targetRef?: { uid?: string; kind?: string };
    conditions?: { ready?: boolean };
  }[];
  ports?: { name?: string; port?: number; protocol?: string }[];
}
const controllerKinds = new Set([
  "ReplicaSet",
  "Deployment",
  "StatefulSet",
  "DaemonSet",
  "Job",
  "CronJob",
  "ReplicationController",
]);
const catalog = [
  ["replicasets.apps", "ReplicaSet", "apps/v1"],
  ["deployments.apps", "Deployment", "apps/v1"],
  ["statefulsets.apps", "StatefulSet", "apps/v1"],
  ["daemonsets.apps", "DaemonSet", "apps/v1"],
  ["jobs.batch", "Job", "batch/v1"],
  ["cronjobs.batch", "CronJob", "batch/v1"],
  ["replicationcontrollers", "ReplicationController", "v1"],
  ["configmaps", "ConfigMap", "v1"],
  ["persistentvolumeclaims", "PersistentVolumeClaim", "v1"],
  ["ingresses.networking.k8s.io", "Ingress", "networking.k8s.io/v1"],
  [
    "networkpolicies.networking.k8s.io",
    "NetworkPolicy",
    "networking.k8s.io/v1",
  ],
  ["serviceaccounts", "ServiceAccount", "v1"],
  [
    "horizontalpodautoscalers.autoscaling",
    "HorizontalPodAutoscaler",
    "autoscaling/v2",
  ],
  ["roles.rbac.authorization.k8s.io", "Role", "rbac.authorization.k8s.io/v1"],
  [
    "rolebindings.rbac.authorization.k8s.io",
    "RoleBinding",
    "rbac.authorization.k8s.io/v1",
  ],
] as const;
const namespace = (item: KubeObject) => item.metadata.namespace ?? "";
const apiGroup = (version: string) =>
  version.includes("/") ? version.split("/", 1)[0] : "";
const typeKey = (kind: string, version: string) =>
  kind + "/" + apiGroup(version);
const kubeRef = (item: KubeObject): WorkloadRef => ({
  kind: item.kind!,
  apiVersion: item.apiVersion!,
  name: item.metadata.name,
  namespace: namespace(item),
});

async function sampleSockets(
  snapshot: DevOpsSnapshot,
  work: { id: string; run: () => Promise<string> }[],
  total: number,
  membership?: DevOpsLink[],
) {
  const tables = new Map<string, string>();
  let unavailableReaders = 0;
  let deniedReaders = 0;
  for (let i = 0; i < work.length; i += 8)
    await Promise.all(
      work.slice(i, i + 8).map(async (item) => {
        try {
          const output = await item.run();
          if (hasSocketTable(output)) tables.set(item.id, output);
        } catch (error) {
          const message = (error as Error).message;
          if (
            message.includes("/bin/cat") &&
            /no such file|not found/i.test(message)
          )
            unavailableReaders++;
          else if (/forbidden|permission denied|not allowed/i.test(message))
            deniedReaders++;
        }
      }),
    );
  snapshot.links.push(...tcpConnections(snapshot.nodes, tables, membership));
  snapshot.observation = {
    coverage: tables.size,
    total,
    unavailableReaders,
    deniedReaders,
  };
  if (tables.size < total) snapshot.notices.push({ code: "observations" });
}

export async function collectKubernetes(
  kube: Command,
  root: string | undefined,
  query: DevOpsQuery,
  hubble?: Command,
  helm?: Command,
  buildOverlayIndex?: (
    overlays: string[],
  ) => Promise<Map<string, DevOpsNode["sources"]>>,
): Promise<DevOpsSnapshot> {
  const scope = query.namespace
    ? [`--namespace=${query.namespace}`]
    : ["--all-namespaces"];
  const get = async (
    resource: string,
    kind: string,
    apiVersion: string,
    flags = scope,
  ): Promise<KubeObject[]> => {
    const result = JSON.parse(
      await kube(["get", resource, ...flags, "-o", "json"]),
    );
    return values<KubeObject>(result.items)
      .filter((item) => item.metadata?.uid && item.metadata.name)
      .map((item) => ({
        ...item,
        kind: item.kind ?? kind,
        apiVersion: item.apiVersion ?? apiVersion,
      }));
  };
  const [allPods, services, slices, contexts, clusterNodes, sources] =
    await Promise.all([
      get(
        "pods",
        "Pod",
        "v1",
        query.worker
          ? [...scope, "--field-selector=spec.nodeName=" + query.worker]
          : scope,
      ),
      get("services", "Service", "v1").catch(() => null),
      get(
        "endpointslices.discovery.k8s.io",
        "EndpointSlice",
        "discovery.k8s.io/v1",
      ).catch(() => null),
      kube(["config", "get-contexts", "-o", "name"]).then(list, () => []),
      get("nodes", "Node", "v1", []).catch(() => null),
      deploymentSources(root),
    ]);
  const nodes: DevOpsNode[] = [],
    links: DevOpsLink[] = [],
    notices: DevOpsSnapshot["notices"] = [];
  const snapshot: DevOpsSnapshot = {
    nodes,
    links,
    contexts,
    sampledAt: Date.now(),
    notices,
  };
  if (!services || !slices) notices.push({ code: "endpoints", detail: [
    !services && "Service", !slices && "EndpointSlice",
  ].filter(Boolean).join(", ") });
  notices.push({ code: "inventory-coverage" });
  const workerPods: KubeObject[] = [];
  const workers = new Set<string>();
  for (const pod of allPods) {
    const host = pod.spec?.nodeName;
    if (!host ||
        ["kube-system", "kube-public", "kube-node-lease"].includes(namespace(pod)) ||
        Object.hasOwn(pod.metadata.annotations ?? {}, "kubernetes.io/config.mirror")) continue;
    // A control-plane node can run application workloads, even without a worker label.
    workerPods.push(pod);
    workers.add(host);
  }
  if (clusterNodes) {
    for (const node of clusterNodes) {
      const labels = node.metadata.labels ?? {};
      if (!Object.hasOwn(labels, "node-role.kubernetes.io/control-plane") &&
          !Object.hasOwn(labels, "node-role.kubernetes.io/master")) workers.add(node.metadata.name);
    }
    snapshot.workers = workers.size;
  } else {
    notices.push({ code: "worker-access" });
  }
  snapshot.workerNames = [...workers].sort();
  const pods = (query.worker ? workerPods : allPods).slice(0, 400),
    serviceItems = (services ?? []).slice(0, 300),
    sliceItems = (slices ?? []).slice(0, 600);
  const resources: KubeObject[] = [];
  const limits: string[] = [];
  for (const [kind, total, shown] of [
    ["Pod", (query.worker ? workerPods : allPods).length, pods.length],
    ["Service", services?.length ?? 0, serviceItems.length],
    ["EndpointSlice", slices?.length ?? 0, sliceItems.length],
  ] as const) {
    if (total > shown) limits.push(`${kind}: ${shown} (+${total - shown}…)`);
  }
  const standardTypes = new Set([
    ...catalog.map(([, kind, version]) => typeKey(kind, version)),
    "EndpointSlice/discovery.k8s.io",
  ]);
  const additional = sources.resourceTypes.flatMap(({ kind, apiVersion }) => {
    const group = apiGroup(apiVersion);
    if (
      !/^[a-z0-9][a-z0-9.-]{0,252}$/.test(group) ||
      !/^[A-Z][a-zA-Z0-9]{0,62}$/.test(kind) ||
      kind === "Secret" ||
      standardTypes.has(typeKey(kind, apiVersion))
    )
      return [];
    return [[kind.toLowerCase() + "." + group, kind, apiVersion] as const];
  });
  const requests = [...(query.worker ? catalog.filter(([, kind]) => controllerKinds.has(kind)) : catalog),
    ...additional.slice(0, 12)];
  if (additional.length > 12) limits.push(...additional.slice(12).map(([, kind]) => kind));
  const unavailable: string[] = [];
  for (let i = 0; i < requests.length; i += 4) {
    const batch = requests.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(([resource, kind, api]) => get(resource, kind, api).catch(() => null)),
    );
    for (const [index, result] of results.entries()) {
      const [, kind] = batch[index];
      if (!result) {
        unavailable.push(kind);
        continue;
      }
      resources.push(...result.slice(0, 150));
      if (result.length > 150) limits.push(`${kind}: 150 (+${result.length - 150}…)`);
    }
  }
  if (unavailable.length) notices.push({ code: "owners", detail: unavailable.join(", ") });
  if (limits.length) notices.push({ code: "limit", detail: limits.join("; ") });
  const objects = new Map(
    [...pods, ...serviceItems, ...resources, ...sliceItems].map((item) => [
      item.metadata.uid,
      item,
    ]),
  );
  if (sources.limited) notices.push({ code: "sources" });
  if (sources.hasCharts && !helm) notices.push({ code: "helm-missing" });
  const releases = new Map<
    string,
    ReturnType<typeof sources.helmManifest> | null
  >();
  async function helmSource(item: KubeObject, containers: string[]): Promise<{
    matches: DevOpsNode["sources"]; issue?: DevOpsNode["sourceIssue"];
  }> {
    const annotations = item.metadata.annotations;
    const release = annotations?.["meta.helm.sh/release-name"],
      space = annotations?.["meta.helm.sh/release-namespace"];
    if (!release && item.metadata.labels?.["app.kubernetes.io/managed-by"]?.toLowerCase() !== "helm")
      return { matches: [] };
    if (!release || !space || !podName.test(release) || !podName.test(space))
      return { matches: [], issue: "helm-metadata" };
    if (!sources.hasCharts) return { matches: [], issue: "helm-template" };
    if (!helm) return { matches: [], issue: "helm-missing" };
    const id = JSON.stringify([space, release]);
    if (!releases.has(id)) {
      if (releases.size >= 10) return { matches: [], issue: "helm-limit" };
      const manifest = await helm([
        "get",
        "manifest",
        release,
        `--namespace=${space}`,
      ]).catch(() => null);
      releases.set(
        id,
        manifest === null ? null : sources.helmManifest(manifest, space),
      );
      if (
        manifest === null &&
        !notices.some((notice) => notice.code === "helm")
      )
        notices.push({ code: "helm" });
    }
    const releaseSource = releases.get(id);
    if (!releaseSource) return { matches: [], issue: "helm-read" };
    const matches = await releaseSource(kubeRef(item), containers);
    return { matches, issue: matches.length ? undefined : "helm-template" };
  }
  let overlayIndex: Promise<Map<string, DevOpsNode["sources"]>> | undefined;
  const ownerOf = (item: KubeObject) => {
    const refs = values(item.metadata.ownerReferences);
    return (
      refs.find((ref) => ref.controller === true) ??
      (refs.length === 1 ? refs[0] : undefined)
    );
  };
  async function sourceFor(item: KubeObject, containers: string[]) {
    const visited = new Set<string>();
    let actual = item,
      located = [] as DevOpsNode["sources"],
      owner: string | undefined,
      ownerApiGroup: string | undefined,
      sourceMatch: DevOpsNode["sourceMatch"],
      sourceIssue: DevOpsNode["sourceIssue"];
    while (!visited.has(actual.metadata.uid)) {
      visited.add(actual.metadata.uid);
      const link = actual.metadata.annotations?.["sreda.dev/source"];
      located = await sources.explicit(link);
      if (located.length) sourceMatch = "declared-link";
      else if (link) sourceIssue ??= "linked-file-missing";
      const ref = kubeRef(actual);
      if (!located.length) {
        const { matches, issue } = await helmSource(actual, containers);
        located = matches;
        sourceIssue ??= issue;
        if (located.length) sourceMatch = "helm-release";
      }
      if (!located.length) {
        located = sources.workload(ref, containers);
        if (located.length) sourceMatch = "workspace";
      }
      if (!located.length && buildOverlayIndex && sources.overlays.length) {
        overlayIndex ??= buildOverlayIndex(sources.overlays);
        located =
          (await overlayIndex).get(
            JSON.stringify([ref.kind, ref.namespace, ref.name]),
          ) ?? [];
        if (located.length) sourceMatch = "workspace";
      }
      if (located.length) break;
      const parent = ownerOf(actual);
      if (!parent) break;
      owner = parent.kind + "/" + parent.name;
      const live = objects.get(parent.uid);
      if (
        !live ||
        namespace(live) !== namespace(item) ||
        live.kind !== parent.kind ||
        live.metadata.name !== parent.name
      ) {
        located = sources.workload(
          { ...parent, namespace: namespace(item) },
          containers,
        );
        if (located.length) sourceMatch = "workspace";
        break;
      }
      actual = live;
    }
    let ancestor = item;
    let revisionContainers: DevOpsNode["revisionContainers"];
    const seenOwners = new Set<string>();
    while (!seenOwners.has(ancestor.metadata.uid)) {
      seenOwners.add(ancestor.metadata.uid);
      const ref = ownerOf(ancestor);
      if (!ref) break;
      owner = ref.kind + "/" + ref.name;
      ownerApiGroup = apiGroup(ref.apiVersion ?? "");
      const next = objects.get(ref.uid);
      if (!next || namespace(next) !== namespace(item) ||
          next.kind !== ref.kind || next.metadata.name !== ref.name) break;
      if (ancestor === item && item.kind === "Pod" &&
          (next.kind === "ReplicaSet" || next.kind === "Job") && next.spec?.template?.spec) {
        revisionContainers = kubeContainers(next.spec.template.spec);
      }
      ancestor = next;
    }
    return { sources: located, owner, ownerApiGroup, revisionContainers, sourceMatch,
      sourceIssue: located.length ? undefined : !root ? "no-project" as const :
        sourceIssue ?? (sources.limited ? "index-limit" as const : "no-match" as const) };
  }
  const serviceIds = new Map<string, string>();
  const podIds = new Set(pods.map((item) => item.metadata.uid));
  const visibleServices = new Set(
    sliceItems
      .filter((slice) =>
        values(slice.endpoints).some(
          (endpoint) =>
            endpoint.targetRef?.kind === "Pod" &&
            endpoint.targetRef.uid &&
            podIds.has(endpoint.targetRef.uid),
        ),
      )
      .map((slice) =>
        JSON.stringify([
          namespace(slice),
          slice.metadata.labels?.["kubernetes.io/service-name"],
        ]),
      ),
  );
  const add = async (item: KubeObject, kind: DevOpsNode["kind"]) => {
    const id = item.metadata.uid,
      pod = kind === "pod",
      service = kind === "service";
    const containers = pod ? kubeContainers(item.spec) : [];
    const status =
        [
          ...(item.status?.initContainerStatuses ?? []),
          ...(item.status?.containerStatuses ?? []),
        ]
          .map(
            (c) =>
              c.state?.waiting?.reason ||
              (c.state?.terminated?.exitCode
                ? c.state.terminated.reason
                : undefined),
          )
          .find(Boolean) ?? item.status?.phase;
    const addresses = pod
      ? [
          ...new Set(
            [
              item.status?.podIP,
              ...values(item.status?.podIPs).map((ip) => ip.ip),
            ].filter((ip): ip is string => !!ip),
          ),
        ]
      : service
        ? [
            ...new Set(
              [item.spec?.clusterIP, ...values(item.spec?.clusterIPs)].filter(
                (ip): ip is string => !!ip && ip !== "None",
              ),
            ),
          ]
        : undefined;
    const source = await sourceFor(
      item,
      containers.map((container) => container.name),
    );
    nodes.push({
      id,
      kind,
      name: item.metadata.name,
      scope: namespace(item),
      state: pod ? status : undefined,
      addresses,
      host: item.spec?.nodeName,
      resourceKind: item.kind,
      apiGroup: apiGroup(item.apiVersion ?? ""),
      createdAt: item.metadata.creationTimestamp,
      managedBy: item.metadata.labels?.["app.kubernetes.io/managed-by"] ??
        (item.metadata.annotations?.["meta.helm.sh/release-name"] ? "Helm" : undefined),
      images: pod ? containers.flatMap(c => c.image ? [c.image] : []) : undefined,
      containers: pod ? containers : undefined,
      ...source,
    });
    if (service)
      serviceIds.set(JSON.stringify([namespace(item), item.metadata.name]), id);
  };
  for (const item of pods) await add(item, "pod");
  for (const item of serviceItems)
    if (!query.worker || visibleServices.has(JSON.stringify([namespace(item), item.metadata.name])))
      await add(item, "service");
  if (!query.worker) {
    const displayed = new Set(nodes.map(node => node.id));
    for (const item of resources) {
      if (displayed.has(item.metadata.uid)) continue;
      displayed.add(item.metadata.uid);
      await add(item, "resource");
    }
  }
  const seen = new Set<string>();
  for (const slice of sliceItems) {
    const from = serviceIds.get(
      JSON.stringify([
        namespace(slice),
        slice.metadata.labels?.["kubernetes.io/service-name"],
      ]),
    );
    if (!from) continue;
    const ports = values(slice.ports)
      .map((port) =>
        port.port ? `${port.protocol ?? "TCP"} :${port.port}` : "",
      )
      .filter(Boolean)
      .join(", ");
    for (const endpoint of values(slice.endpoints)) {
      const to =
        endpoint.targetRef?.kind === "Pod" ? endpoint.targetRef.uid : undefined;
      if (!to || !podIds.has(to)) continue;
      const ready = endpoint.conditions?.ready !== false;
      const key = JSON.stringify([from, to, ports, ready]);
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({
        from,
        to,
        kind: "endpoint",
        detail: ports || undefined,
        ready,
      });
    }
  }
  if (query.observations && query.relay) {
    try {
      if (!hubble) throw new Error("Hubble CLI is unavailable");
      const output = await hubble([
        `--server=${query.relay}`,
        "observe",
        "--last=600",
        "--output=json",
      ]);
      snapshot.links.push(...hubbleConnections(nodes, output));
    } catch (error) {
      notices.push({ code: "observations", detail: (error as Error).message });
    }
  } else if (query.observations) {
    const eligible = workerPods.slice(0, 400).filter(
      (pod) =>
        pod.status?.phase === "Running" &&
        !pod.spec?.hostNetwork &&
        podName.test(pod.metadata.name),
    );
    await sampleSockets(
      snapshot,
      eligible.slice(0, 40).map((pod) => ({
        id: pod.metadata.uid,
        run: () =>
          kube(
            [
              `--namespace=${namespace(pod)}`,
              "exec",
              "pod/" + pod.metadata.name,
              "--",
              "/bin/cat",
              "/proc/net/tcp",
              "/proc/net/tcp6",
            ],
            hasSocketTable,
          ),
      })),
      eligible.length,
    );
  }
  return snapshot;
}

export function pagedInventory(command: Command): Command {
  const versions = new Map<string, string>([
    ["pods", "v1"],
    ["services", "v1"],
    ["nodes", "v1"],
    ["endpointslices.discovery.k8s.io", "discovery.k8s.io/v1"],
    ...catalog.map(([type, , api]): [string, string] => [type, api]),
  ]);
  return async (args, partial) => {
    const type = args[1],
      version = versions.get(type);
    if (args[0] !== "get" || !version || args.at(-1) !== "json")
      return command(args, partial);
    const space = args
      .find((flag) => flag.startsWith("--namespace="))
      ?.slice(12);
    const route =
      (version === "v1" ? "/api/v1" : "/apis/" + version) +
      (space ? "/namespaces/" + encodeURIComponent(space) : "") +
      "/" +
      type.split(".")[0];
    const max =
      type === "pods"
        ? 401
        : type === "nodes"
          ? 10001
          : type === "services"
            ? 301
            : type.startsWith("endpointslices")
              ? 601
              : 151;
    const items: unknown[] = [];
    let cursor = "";
    do {
      const params = new URLSearchParams({
        limit: String(Math.min(50, max - items.length)),
      });
      const selectors = args
        .filter((flag) => flag.startsWith("--field-selector="))
        .map((flag) => flag.slice("--field-selector=".length));
      if (!space && type === "pods" && selectors.some(selector => selector.startsWith("spec.nodeName="))) {
        selectors.push("metadata.namespace!=kube-system,metadata.namespace!=kube-public,metadata.namespace!=kube-node-lease");
      }
      if (selectors.length) params.set("fieldSelector", selectors.join(","));
      if (cursor) params.set("continue", cursor);
      const page = JSON.parse(
        await command(["get", "--raw=" + route + "?" + params]),
      );
      items.push(...page.items);
      cursor = page.metadata?.continue || "";
    } while (cursor && items.length < max);
    return JSON.stringify({ items });
  };
}

export async function devopsTopology(
  query: DevOpsQuery,
  root: string | undefined,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  const type = query.runtime === "docker" ? "docker" : "kubectl";
  // Configured contexts can use local connectors, SSH and kubeconfig auth as normal CLI invocations do.
  const [exe, env] = await Promise.all([
    tools.require(type),
    tools.environment(),
  ]);
  const prefix = query.context ? [`--context=${query.context}`] : [];
  if (type === "docker")
    return collectDocker(
      devopsCommand(exe, cwd, env, prefix),
      root,
      query.observations,
    );
  const [hubble, helm] = await Promise.all([
    query.observations && query.relay ? tools.find("hubble") : null,
    root ? tools.find("helm") : null,
  ]);
  return collectKubernetes(
    pagedInventory(
      devopsCommand(exe, cwd, env, [
        ...prefix,
        ...(query.kubeconfig ? [`--kubeconfig=${query.kubeconfig}`] : []),
        "--request-timeout=8s",
      ]),
    ),
    root,
    query,
    hubble ? devopsCommand(hubble, cwd, env) : undefined,
    helm
      ? devopsCommand(helm, cwd, env, [
          ...(query.context ? [`--kube-context=${query.context}`] : []),
          ...(query.kubeconfig ? [`--kubeconfig=${query.kubeconfig}`] : []),
        ])
      : undefined,
    root
      ? async (overlays) => {
          const { readProjectConfigs } = await import("./devops-config-files");
          const { renderOverlay } = await import("./devops-overlay");
          const { configurationGraph } = await import("./devops-config");
          const index = new Map<string, DevOpsNode["sources"]>(),
            inventory = await readProjectConfigs(root, []);
          for (const file of overlays.slice(0, 12)) {
            const rendered = await renderOverlay(inventory, file, tools).catch(
              () => undefined,
            );
            if (!rendered) continue;
            const graph = configurationGraph({ ...inventory, files: [] }, [
              rendered,
            ]);
            for (const node of graph.nodes) {
              const key = JSON.stringify([
                  node.resourceKind,
                  node.scope,
                  node.name,
                ]),
                sites = index.get(key) ?? [];
              for (const source of node.sources)
                if (
                  !sites.some(
                    (s) => s.path === source.path && s.line === source.line,
                  )
                )
                  sites.push(source);
              index.set(key, sites);
            }
          }
          return index;
        }
      : undefined,
  );
}
