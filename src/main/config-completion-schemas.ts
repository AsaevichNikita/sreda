import { lokiOptions } from "../shared/loki-help";
import type { Schema } from "./schema-diagnostics";

const str: Schema = { type: "string" };
const bool: Schema = { type: "boolean" };
const int: Schema = { type: "integer" };
const map: Schema = { type: "object" };
const choice = (...values: string[]): Schema => ({ type: "string", enum: values });
const list = (items: Schema): Schema => ({ type: "array", items });
const object = (properties: Record<string, Schema>): Schema => ({ type: "object", properties });
const named = (key: string, value: Schema) => list(object({ name: str, [key]: value }));

// Extra fields and enum values from the tools' manuals. These enrich completion
// without treating a partial catalog as the tool's validation schema.
const envoyAddress = object({
  socket_address: object({ address: str, port_value: int, named_port: str, protocol: choice("TCP", "UDP"), resolver_name: str, ipv4_compat: bool }),
  pipe: object({ path: str, mode: int }),
  envoy_internal_address: object({ server_listener_name: str, endpoint_id: str }),
});
const envoy = object({
  static_resources: object({
    listeners: list(object({ name: str, address: envoyAddress, filter_chains: list(map), listener_filters: list(map) })),
    clusters: list(object({
      name: str, type: choice("STATIC", "STRICT_DNS", "LOGICAL_DNS", "EDS", "ORIGINAL_DST"),
      connect_timeout: str, lb_policy: choice("ROUND_ROBIN", "LEAST_REQUEST", "RING_HASH", "RANDOM", "MAGLEV", "CLUSTER_PROVIDED", "LOAD_BALANCING_POLICY"),
      transport_socket: map, load_assignment: object({
        cluster_name: str, endpoints: list(object({ locality: map, lb_endpoints: list(object({ endpoint: object({ address: envoyAddress }), health_status: str, load_balancing_weight: int })) })),
      }),
    })),
    secrets: list(map),
  }),
  admin: object({ address: envoyAddress, access_log: list(map), access_log_path: str }),
  dynamic_resources: map, node: object({ id: str, cluster: str, metadata: map }), layered_runtime: map,
});
const loki = object({
  auth_enabled: bool, target: str, server: map, common: map, storage_config: map, limits_config: map, compactor: map,
  distributor: map, ingester: map, querier: map, query_range: map, ruler: map, frontend: map, frontend_worker: map,
  table_manager: map, runtime_config: map,
  schema_config: object({ configs: list(object({
    from: str, store: choice("tsdb", "boltdb-shipper"), object_store: str, schema: str,
    index: object({ prefix: str, period: str, path_prefix: str }), chunks: object({ prefix: str, period: str }),
    row_shards: int,
  })) }),
});
for (const { path, kind } of lokiOptions.values()) {
  const parts = path.split(".");
  const key = parts.pop()!;
  let node = loki;
  for (const part of parts) {
    node.properties ??= {};
    node = node.properties[part] ??= object({});
    if (node.items) node = node.items;
  }
  node.properties ??= {};
  node.properties[key] ??= kind === "boolean" ? bool : kind === "number" ? { type: "number" } : str;
}

export const yamlCompletionSchemas: Record<string, Schema> = {
  envoy,
  loki,
  "github-action": object({
    name: str, author: str, description: str, inputs: { additionalProperties: object({ description: str, required: bool, default: str, deprecationMessage: str }) },
    outputs: { additionalProperties: object({ description: str, value: str }) },
    branding: object({ icon: str, color: choice("white", "yellow", "blue", "green", "orange", "red", "purple", "gray-dark") }),
    runs: object({
      using: choice("composite", "docker", "node20", "node24"), main: str, pre: str, "pre-if": str, post: str, "post-if": str,
      image: str, args: list(str), entrypoint: str, "pre-entrypoint": str, "post-entrypoint": str, env: map,
      steps: list(object({ name: str, id: str, if: str, run: str, shell: str, "working-directory": str, env: map, uses: str, with: map })),
    }),
  }),
  kubeconfig: object({
    apiVersion: choice("v1"), kind: choice("Config"), "current-context": str, preferences: map, extensions: list(map),
    clusters: named("cluster", object({
      server: str, "tls-server-name": str, "insecure-skip-tls-verify": bool,
      "certificate-authority": str, "certificate-authority-data": str, "proxy-url": str, "disable-compression": bool, extensions: list(map),
    })),
    contexts: named("context", object({ cluster: str, user: str, namespace: str, extensions: list(map) })),
    users: named("user", object({
      "client-certificate": str, "client-certificate-data": str, "client-key": str, "client-key-data": str, token: str,
      tokenFile: str, username: str, password: str, "auth-provider": map,
      exec: object({ apiVersion: str, command: str, args: list(str), env: list(object({ name: str, value: str })),
        installHint: str, provideClusterInfo: bool, interactiveMode: choice("Never", "IfAvailable", "Always") }),
    })),
  }),
  "helm-values": object({
    replicaCount: int, image: object({ repository: str, pullPolicy: choice("Always", "IfNotPresent", "Never"), tag: str }),
    imagePullSecrets: list(object({ name: str })), nameOverride: str, fullnameOverride: str,
    serviceAccount: object({ create: bool, automount: bool, annotations: map, name: str }),
    service: object({ type: choice("ClusterIP", "NodePort", "LoadBalancer", "ExternalName"), port: int }),
    ingress: object({ enabled: bool, className: str, annotations: map, hosts: list(map), tls: list(map) }),
    resources: object({ limits: map, requests: map }), autoscaling: object({ enabled: bool, minReplicas: int, maxReplicas: int }),
    podAnnotations: map, podLabels: map, podSecurityContext: map, securityContext: map, nodeSelector: map, tolerations: list(map), affinity: map,
  }),
  hadolint: object({
    ignored: list(str), "trustedRegistries": list(str), "allowed-labels": map, "label-schema": map, "strict-labels": bool,
    "failure-threshold": choice("error", "warning", "info", "style", "ignore", "none"), "no-fail": bool, override: object({
      error: list(str), warning: list(str), info: list(str), style: list(str),
    }),
  }),
  actionlint: object({ "self-hosted-runner": object({ labels: list(str) }), "config-variables": list(str), paths: map }),
  clangd: object({
    If: object({ PathMatch: str, PathExclude: str }),
    CompileFlags: object({ Add: list(str), Remove: list(str), Compiler: str, CompilationDatabase: str, BuiltinHeaders: choice("Clangd", "QueryDriver") }),
    Index: object({ Background: choice("Build", "Skip"), External: map, StandardLibrary: bool }),
    Diagnostics: object({ Suppress: list(str), ClangTidy: object({ Add: list(str), Remove: list(str), CheckOptions: map, FastCheckFilter: choice("Strict", "Loose", "None") }), UnusedIncludes: choice("Strict", "None") }),
    Completion: object({ AllScopes: bool, HeaderInsertion: choice("IWYU", "Never") }), InlayHints: map, Hover: map, SemanticTokens: map,
  }),
  "clang-tidy": object({
    Checks: str, WarningsAsErrors: str, HeaderFilterRegex: str, ExcludeHeaderFilterRegex: str, CheckOptions: {
      anyOf: [map, list(object({ key: str, value: str }))],
    }, FormatStyle: str, ExtraArgs: list(str), ExtraArgsBefore: list(str), InheritParentConfig: bool, SystemHeaders: bool,
  }),
};

export const yamlCompletionOverlays: Record<string, Schema> = {
  "clang-format": object({ BasedOnStyle: choice("LLVM", "Google", "Chromium", "Mozilla", "WebKit", "Microsoft", "GNU", "InheritParentConfig") }),
  kibana: object({ "server.ssl.enabled": bool, "server.ssl.supportedProtocols": list(choice("TLSv1.1", "TLSv1.2", "TLSv1.3")),
    server: object({ ssl: object({ enabled: bool, certificate: str, key: str }) }) }),
  "logstash-settings": object({ "pipeline.ecs_compatibility": choice("disabled", "v1", "v8"),
    pipeline: object({ ecs_compatibility: choice("disabled", "v1", "v8") }) }),
};
