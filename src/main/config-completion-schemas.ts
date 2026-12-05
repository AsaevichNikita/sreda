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

const inventoryGroupRef = { $ref: "#/$defs/group" };
const inventoryVariables = object({ ansible_host: str, ansible_user: str, ansible_port: int, ansible_connection: str,
  ansible_ssh_private_key_file: str, ansible_become: bool, ansible_become_user: str, ansible_become_method: str,
  ansible_python_interpreter: str });
const inventory = {
  ...object({ all: inventoryGroupRef }),
  additionalProperties: inventoryGroupRef,
  $defs: { group: object({
    hosts: { additionalProperties: inventoryVariables },
    vars: inventoryVariables,
    children: { additionalProperties: inventoryGroupRef },
  }) },
};

const resource = (spec: Schema) => object({ spec });
const ref = object({ name: str, namespace: str, group: str, kind: str });
const routeRef = { ...ref, properties: { ...ref.properties, sectionName: str, port: int } };
const routeBackend = { ...ref, properties: { ...ref.properties, port: int, weight: int } };
const retry = object({ retries: int });
const helmValuesFrom = list(object({ kind: choice("ConfigMap", "Secret"), name: str, valuesKey: str, targetPath: str, optional: bool }));
const istioDestination = object({ host: str, subset: str, port: object({ number: int }) });
const istioMatch = object({ exact: str, prefix: str, regex: str });

export const bundledCustomResources: Readonly<Record<string, Record<string, Schema>>> = {
  "cert-manager.io/v1": {
    Certificate: resource(object({ secretName: str, issuerRef: ref, commonName: str, dnsNames: list(str), ipAddresses: list(str),
      uris: list(str), emailAddresses: list(str), duration: str, renewBefore: str, isCA: bool, usages: list(str),
      privateKey: object({ algorithm: choice("RSA", "ECDSA", "Ed25519"), encoding: choice("PKCS1", "PKCS8"),
        rotationPolicy: choice("Never", "Always"), size: int }), secretTemplate: object({ labels: map, annotations: map }),
    })),
  },
  "helm.toolkit.fluxcd.io/v2": {
    HelmRelease: resource(object({ interval: str, releaseName: str, targetNamespace: str, storageNamespace: str,
      serviceAccountName: str, suspend: bool, timeout: str, dependsOn: list(ref), chartRef: ref,
      chart: object({ spec: object({ chart: str, version: str, sourceRef: ref, interval: str, valuesFiles: list(str), reconcileStrategy: choice("ChartVersion", "Revision") }) }),
      install: object({ createNamespace: bool, remediation: retry, timeout: str }),
      upgrade: object({ remediation: retry, force: bool, cleanupOnFail: bool, timeout: str }),
      values: map, valuesFrom: helmValuesFrom, driftDetection: object({ mode: choice("disabled", "warn", "enabled"), ignore: list(map) }),
    })),
  },
  "gateway.networking.k8s.io/v1": {
    GatewayClass: resource(object({ controllerName: str, parametersRef: ref, description: str })),
    Gateway: resource(object({ gatewayClassName: str, addresses: list(object({ type: str, value: str })),
      listeners: list(object({ name: str, hostname: str, port: int, protocol: choice("HTTP", "HTTPS", "TLS", "TCP", "UDP"),
        tls: object({ mode: choice("Terminate", "Passthrough"), certificateRefs: list(ref), options: map }),
        allowedRoutes: object({ kinds: list(object({ group: str, kind: str })), namespaces: object({ from: choice("All", "Selector", "Same"), selector: map }) }),
      })),
    })),
    HTTPRoute: resource(object({ parentRefs: list(routeRef), hostnames: list(str), rules: list(object({
      name: str, matches: list(object({ path: object({ type: choice("Exact", "PathPrefix", "RegularExpression"), value: str }),
        headers: list(object({ type: choice("Exact", "RegularExpression"), name: str, value: str })),
        queryParams: list(object({ type: choice("Exact", "RegularExpression"), name: str, value: str })),
        method: choice("GET", "HEAD", "POST", "PUT", "DELETE", "CONNECT", "OPTIONS", "TRACE", "PATCH"),
      })), backendRefs: list(routeBackend), filters: list(object({ type: choice("RequestHeaderModifier", "ResponseHeaderModifier",
        "RequestMirror", "RequestRedirect", "URLRewrite", "ExtensionRef"), requestHeaderModifier: map, responseHeaderModifier: map,
        requestMirror: map, requestRedirect: map, urlRewrite: map, extensionRef: ref })),
      timeouts: object({ request: str, backendRequest: str }),
    })) })),
  },
  "networking.istio.io/v1": {
    VirtualService: resource(object({ hosts: list(str), gateways: list(str), exportTo: list(str), tcp: list(map), tls: list(map),
      http: list(object({ name: str, match: list(object({ uri: istioMatch, scheme: istioMatch, method: istioMatch,
        authority: istioMatch, headers: { additionalProperties: istioMatch }, port: int, gateways: list(str), name: str })),
        route: list(object({ destination: istioDestination, weight: int, headers: map })), redirect: map,
        rewrite: object({ uri: str, authority: str }), timeout: str, retries: object({ attempts: int, perTryTimeout: str, retryOn: str }),
        fault: map, mirror: istioDestination, headers: map,
      })),
    })),
  },
};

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
      transport_socket: object({ name: str, typed_config: map }), load_assignment: object({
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
const endpoint = object({ endpoint: str, tls: object({ ca_file: str, cert_file: str, key_file: str, insecure: bool, insecure_skip_verify: bool }) });
const telemetryPipeline = object({ receivers: list(str), processors: list(str), exporters: list(str) });
const otlpReceiver = object({ protocols: object({ grpc: endpoint, http: endpoint }) });
const otlpExporter = object({ ...endpoint.properties, compression: choice("none", "gzip"), headers: map, timeout: str,
  retry_on_failure: object({ enabled: bool, initial_interval: str, max_interval: str, max_elapsed_time: str }),
  sending_queue: object({ enabled: bool, num_consumers: int, queue_size: int }),
});
const opentelemetry = object({
  receivers: { ...object({ otlp: otlpReceiver, prometheus: object({ config: map }), hostmetrics: object({ collection_interval: str, scrapers: map }) }),
    patternProperties: { "^otlp/": otlpReceiver } },
  processors: object({ batch: object({ timeout: str, send_batch_size: int, send_batch_max_size: int }),
    memory_limiter: object({ check_interval: str, limit_mib: int, spike_limit_mib: int }) }),
  exporters: { ...object({ otlp: otlpExporter, otlphttp: otlpExporter, debug: object({ verbosity: choice("basic", "normal", "detailed") }) }),
    patternProperties: { "^otlp(?:http)?/": otlpExporter } },
  extensions: map, connectors: map,
  service: object({ extensions: list(str), telemetry: object({ logs: object({ level: choice("debug", "info", "warn", "error"), encoding: choice("console", "json") }), metrics: map }),
    pipelines: { ...object({ traces: telemetryPipeline, metrics: telemetryPipeline, logs: telemetryPipeline }),
      additionalProperties: telemetryPipeline },
  }),
});
const traefik = object({
  entryPoints: { additionalProperties: object({ address: str, asDefault: bool, reusePort: bool,
    forwardedHeaders: object({ trustedIPs: list(str), insecure: bool }),
    http: object({ redirections: object({ entryPoint: object({ to: str, scheme: choice("http", "https"), permanent: bool }) }),
      tls: object({ certResolver: str, options: str, domains: list(map) }), middlewares: list(str) }),
  }) },
  providers: object({ file: object({ filename: str, directory: str, watch: bool }),
    docker: object({ endpoint: str, exposedByDefault: bool, network: str, watch: bool }),
    kubernetesIngress: object({ namespaces: list(str), ingressClass: str, allowEmptyServices: bool }),
    kubernetesCRD: object({ namespaces: list(str), ingressClass: str, allowCrossNamespace: bool, allowEmptyServices: bool }),
  }),
  api: object({ dashboard: bool, insecure: bool, debug: bool }),
  log: object({ level: choice("TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL", "PANIC"), format: choice("common", "json"), filePath: str }),
  accessLog: map, metrics: map, tracing: map, certificatesResolvers: map,
});
const traefikRouter = { rule: str, entryPoints: list(str), middlewares: list(str), service: str, priority: int };
const traefikRouterTls = { options: str, certResolver: str, domains: list(object({ main: str, sans: list(str) })) };
const traefikWeighted = object({ services: list(object({ name: str, weight: int })) });
const traefikDynamic = object({
  http: object({
    routers: { additionalProperties: object({ ...traefikRouter, tls: object(traefikRouterTls), observability: object({ accessLogs: bool, metrics: bool, tracing: bool }) }) },
    services: { additionalProperties: object({
      loadBalancer: object({ servers: list(object({ url: str, weight: int })), passHostHeader: bool, serversTransport: str,
        healthCheck: object({ path: str, scheme: choice("http", "https"), method: str, hostname: str, port: int,
          interval: str, timeout: str, followRedirects: bool, status: int, headers: map }),
        sticky: object({ cookie: object({ name: str, secure: bool, httpOnly: bool, sameSite: choice("none", "lax", "strict") }) }),
      }),
      weighted: traefikWeighted, mirroring: object({ service: str, mirrors: list(object({ name: str, percent: int })), mirrorBody: bool, maxBodySize: int }),
    }) },
    middlewares: { additionalProperties: object({ addPrefix: object({ prefix: str }), stripPrefix: object({ prefixes: list(str) }),
      redirectScheme: object({ scheme: choice("http", "https"), port: str, permanent: bool }),
      headers: map, chain: object({ middlewares: list(str) }), compress: map, rateLimit: map, retry: map, forwardAuth: map, ipAllowList: map,
    }) },
    serversTransports: { additionalProperties: object({ serverName: str, insecureSkipVerify: bool, rootCAs: list(str), maxIdleConnsPerHost: int }) },
  }),
  tcp: object({
    routers: { additionalProperties: object({ ...traefikRouter, tls: object({ ...traefikRouterTls, passthrough: bool }) }) },
    services: { additionalProperties: object({ loadBalancer: object({ servers: list(object({ address: str, tls: bool })), serversTransport: str }), weighted: traefikWeighted }) },
    middlewares: { additionalProperties: object({ ipAllowList: object({ sourceRange: list(str) }), inFlightConn: object({ amount: int }) }) },
  }),
  udp: object({
    routers: { additionalProperties: object({ entryPoints: list(str), service: str }) },
    services: { additionalProperties: object({ loadBalancer: object({ servers: list(object({ address: str })) }), weighted: traefikWeighted }) },
  }),
  tls: object({ certificates: list(object({ certFile: str, keyFile: str, stores: list(str) })), stores: map,
    options: { additionalProperties: object({ minVersion: str, maxVersion: str, sniStrict: bool, cipherSuites: list(str), alpnProtocols: list(str), clientAuth: map }) },
  }),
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
  opentelemetry,
  traefik,
  "traefik-dynamic": traefikDynamic,
  "ansible-inventory": inventory,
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
  "grafana-datasources": object({ datasources: list(object({ jsonData: object({
    httpMethod: choice("GET", "POST"), timeInterval: str, prometheusType: choice("Prometheus", "Mimir", "Cortex", "Thanos"),
    prometheusVersion: str, tlsSkipVerify: bool, tlsAuth: bool, tlsAuthWithCACert: bool, httpHeaderName1: str,
  }) })) }),
  "clang-format": object({ BasedOnStyle: choice("LLVM", "Google", "Chromium", "Mozilla", "WebKit", "Microsoft", "GNU", "InheritParentConfig") }),
  kibana: object({ "server.ssl.enabled": bool, "server.ssl.supportedProtocols": list(choice("TLSv1.1", "TLSv1.2", "TLSv1.3")),
    server: object({ ssl: object({ enabled: bool, certificate: str, key: str }) }) }),
  "logstash-settings": object({ "pipeline.ecs_compatibility": choice("disabled", "v1", "v8"),
    pipeline: object({ ecs_compatibility: choice("disabled", "v1", "v8") }) }),
};
