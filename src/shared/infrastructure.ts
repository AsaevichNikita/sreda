import {isMap,parseAllDocuments} from "yaml";
import builtinAnsibleModules from "./ansible-modules.json" with { type: "json" };

export function isHelmfile(file: string) {
  const normalized = file.replaceAll("\\", "/");
  return /(?:^|\/)helmfile(?:[.-][\w-]+)?\.ya?ml(?:\.gotmpl)?$/i.test(normalized) ||
    /(?:^|\/)helmfile\.d\/.+\.ya?ml(?:\.gotmpl)?$/i.test(normalized);
}

function monitoringProfile(content:string) {
  if(!content.includes("monitoring.coreos.com/v1") || !/PrometheusRule|ServiceMonitor|PodMonitor/.test(content))return;
  const types=parseAllDocuments(content,{logLevel:"silent"}).filter(doc=>isMap(doc.contents) &&
    doc.get("apiVersion")==="monitoring.coreos.com/v1").map(doc=>doc.get("kind"));
  if(types.includes("ServiceMonitor") || types.includes("PodMonitor"))return "prometheus-monitors";
  if(types.includes("PrometheusRule"))return "prometheus-operator";
}

function gitlabJobFragment(content: string) {
  if (content.length > 1_000_000 || !/^[ \t]+(?:script|trigger):/m.test(content) ||
      !/^[ \t]+(?:stage|rules|artifacts|needs|extends|before_script|after_script):/m.test(content)) return false;
  return parseAllDocuments(content, { logLevel: "silent" }).some(({ contents }) => isMap(contents) &&
    contents.items.some(({ value }) => isMap(value) && (value.has("script") || value.has("trigger")) &&
      ["stage", "rules", "artifacts", "needs", "extends", "before_script", "after_script"].some(key => value.has(key))));
}

export function infrastructureProfile(
  file: string,
  content = "",
): string | undefined {
  const normalized = file.replaceAll("\\", "/").toLowerCase(),
    name = normalized.split("/").at(-1)!;
  if (/^[._]clang-format$/.test(name)) return "clang-format";
  if (name === ".clang-tidy") return "clang-tidy";
  if (name === ".clangd") return "clangd";
  const declaredKind = /^kind:[ \t]*['"]?([\w-]+)/m.exec(content)?.[1];
  const declaredApi = /^apiVersion:[ \t]*['"]?([^'"\s#]+)/m.exec(content)?.[1];
  if (declaredKind === "Config" && declaredApi === "v1" || name === "kubeconfig" &&
      (!declaredApi || declaredApi === "v1") && (!declaredKind || "Config".startsWith(declaredKind))) return "kubeconfig";
  if (
    /^(dockerfile|containerfile)(\.|$)/.test(name) ||
    /\.(dockerfile|containerfile)$/.test(name)
  )
    return "dockerfile";
  if (/\.(sh|bash)$/.test(name) || /^\.?bash(rc|_profile)$/.test(name))
    return "bash";
  if (
    /^jenkinsfile(?:\.|$)/.test(name) ||
    (name.endsWith(".groovy") && /\bpipeline\s*\{/.test(content))
  )
    return "jenkins";
  if (
    name.endsWith(".conf") &&
    (/logstash|pipeline/.test(normalized) ||
      /\b(input|filter|output)\s*\{/.test(content))
  )
    return "logstash";
  if (isHelmfile(file)) return "helmfile";
  if (!/\.ya?ml$/.test(name) && name.includes(".")) return undefined;
  if (/^action\.ya?ml$/.test(name)) return "github-action";
  if (/^\.?actionlint\.ya?ml$/.test(name)) return "actionlint";
  if (/^\.?hadolint\.ya?ml$/.test(name)) return "hadolint";
  const monitoring=monitoringProfile(content);
  if (monitoring) return monitoring;
  if (/\/\.github\/workflows\//.test("/"+normalized) || (/^jobs:\s*/m.test(content) && /^['"]?on['"]?:/m.test(content))) return "github-workflow";
  if (/^\.gitlab-ci/.test(name) || /\/\.gitlab\/ci\//.test("/" + normalized) ||
      /^stages:\s*(?:\n|\[)/m.test(content))
    return "gitlab-ci";
  if (name === "chart.yaml") return "chart";
  const apiGroup=declaredApi;
  if (apiGroup?.startsWith("kustomize.config.k8s.io/") ||
      /^kustomization(?:\.ya?ml)?$/.test(name) && !apiGroup?.includes("toolkit.fluxcd.io/")) return "kustomize";
  if (/^helmfile/.test(name)) return "helmfile";
  if (/^envoy(?:[.-][\w-]+)?\.ya?ml$/.test(name) || /^static_resources:/m.test(content)) return "envoy";
  if (
    /^(?:docker-)?compose(?:[.-].*)?\.ya?ml$/.test(name) ||
    (!/^(?:spring|apiVersion|kind):/m.test(content) &&
      (/^services:[ \t]*(?:#.*)?\r?\n[ \t]+["']?[\w.-]+["']?[ \t]*:[ \t]*(?:#.*)?(?:\r?\n|\{)/m.test(content) ||
       /^services:[ \t]*\{[ \t]*["']?[\w.-]+["']?[ \t]*:[ \t]*\{/m.test(content)))
  )
    return "compose";
  if (/^apiVersion:\s*['"]?argoproj\.io\//m.test(content)) {
    if (/^kind:\s*['"]?ApplicationSet\b/m.test(content))
      return "argocd-applicationset";
    if (/^kind:\s*['"]?AppProject\b/m.test(content)) return "argocd-project";
    return "argocd-application";
  }
  if (/^apiVersion:\s*['"]?[a-z]/m.test(content) && /^kind:\s*/m.test(content))
    return "kubernetes";
  if (gitlabJobFragment(content)) return "gitlab-ci";
  if (/alertmanager/.test(name) || /^route:\s*$/m.test(content))
    return "alertmanager";
  if (/^loki(?:[.-](?:local(?:-config)?|config))?\.ya?ml$/.test(name) ||
      /^['"]?schema_config['"]?:/m.test(content) &&
        /^['"]?(?:auth_enabled|limits_config|storage_config|ingester|common)['"]?:/m.test(content))
    return "loki";
  if (/^(?:otelcol|otel-collector|opentelemetry-collector)(?:[.-][\w-]+)?\.ya?ml$/.test(name) ||
      /^receivers:/m.test(content) && /^exporters:/m.test(content) && /^[ \t]+pipelines:/m.test(content)) return "opentelemetry";
  const traefikFile = /^traefik(?:[.-][\w-]+)?\.ya?ml$/.test(name);
  if (/^(?:http|tcp|udp):[ \t]*(?:#.*)?\r?\n[ \t]+(?:routers|services|middlewares):/m.test(content) ||
      /^tls:[ \t]*(?:#.*)?\r?\n[ \t]+(?:certificates|options|stores):/m.test(content) ||
      /(?:^|\/)traefik\/dynamic(?:\/|\.ya?ml$)/.test(normalized) ||
      traefikFile && (/^traefik[.-]dynamic\.ya?ml$/.test(name) || /^(?:http|tcp|udp|tls):/m.test(content))) return "traefik-dynamic";
  if (traefikFile || /^entryPoints:/m.test(content) && /^providers:/m.test(content)) return "traefik";
  if (/^tests:\s*/m.test(content) && (/^(?:rule_files|evaluation_interval|group_eval_order|fuzzy_compare):/m.test(content) ||
      /^\s+(?:-\s*)?(?:input_series|promql_expr_test|alert_rule_test):/m.test(content))) return "prometheus-tests";
  if (/^groups:\s*/m.test(content) && !/^apiVersion:/m.test(content) &&
      (/\b(?:alert|record):/.test(content) || /^\s*-\s+expr:/m.test(content) || /\.rules\.ya?ml$/.test(name)))
    return "prometheus-rules";
  if (/^(?:scrape_configs|scrape_config_files|remote_write|remote_read):/m.test(content) || /^prometheus\.ya?ml$/.test(name))
    return "prometheus";
  if (
    /^datasources:/m.test(content) ||
    /grafana.*\/datasources\//.test(normalized)
  )
    return "grafana-datasources";
  if (
    /^providers:/m.test(content) ||
    /grafana.*\/dashboards\//.test(normalized)
  )
    return "grafana-dashboards";
  if (
    /^elasticsearch\.ya?ml$/.test(name) ||
    /^(cluster.name|discovery.type):/m.test(content)
  )
    return "elasticsearch";
  if (/^kibana\.ya?ml$/.test(name) || /^elasticsearch.hosts:/m.test(content))
    return "kibana";
  if (/^logstash\.ya?ml$/.test(name)) return "logstash-settings";
  if (/^pipelines\.ya?ml$/.test(name)) return "logstash-pipelines";
  if (!/^\s*-/m.test(content) && !/^plugin:/m.test(content) && (
    /^(?:inventory|hosts)(?:[._-][\w.-]+)?\.ya?ml$/.test(name) ||
    /^all:[ \t]*(?:#.*)?\r?\n[ \t]+(?:hosts|vars|children):/m.test(content)
  )) return "ansible-inventory";
  if (/\/(tasks|handlers)\//.test(normalized)) return "ansible-tasks";
  if (/^\s*-\s/m.test(content) &&
      /^\s*(?:-\s+)?(?:ansible\.(?:builtin|posix|windows)|community\.(?:general|docker)|kubernetes\.core)\.[a-z_][a-z0-9_]*\s*:/mi.test(content) &&
      !/^\s*(?:-\s+)?hosts\s*:/m.test(content)) return "ansible-tasks";
  if (!/^[ \t]*(?:-[ \t]+)?hosts[ \t]*:/m.test(content)) {
    const rootTask = [...content.matchAll(/^-[ \t]+([a-z]\w*)[ \t]*:/gm)]
      .some(([, key]) => Object.hasOwn(builtinAnsibleModules, key));
    const namedTask = /^-[ \t]+name[ \t]*:/m.test(content) &&
      [...content.matchAll(/^[ \t]+([a-z]\w*)[ \t]*:/gm)].some(([, key]) => Object.hasOwn(builtinAnsibleModules, key));
    if (rootTask || namedTask) return "ansible-tasks";
  }
  if (
    /\/(playbooks|ansible)\//.test(normalized) ||
    /^\s*-?\s*hosts:/m.test(content) ||
    /^(playbook|site)\.ya?ml$/.test(name)
  )
    return "ansible-playbook";
  if (
    /\/(k8s|kubernetes|manifests)\//.test(normalized) ||
    /^(deployment|service|ingress|configmap|secret|namespace|statefulset|daemonset|job|cronjob)\.ya?ml$/.test(
      name,
    )
  )
    return "kubernetes";
  return undefined;
}
export const infrastructureNames: Record<string, string> = {
  "clang-format": "clang-format",
  "clang-tidy": "clang-tidy",
  clangd: "clangd",
  kubeconfig: "Kubernetes kubeconfig",
  envoy: "Envoy",
  "github-action": "GitHub Action",
  actionlint: "actionlint",
  hadolint: "Hadolint",
  "helm-values": "Helm values",
  kubernetes: "Kubernetes",
  kustomize: "Kustomize",
  compose: "Docker Compose",
  dockerfile: "Dockerfile",
  helm: "Helm",
  chart: "Helm Chart",
  helmfile: "Helmfile",
  "ansible-playbook": "Ansible",
  "ansible-tasks": "Ansible Tasks",
  "ansible-inventory": "Ansible Inventory",
  "github-workflow": "GitHub Actions",
  "gitlab-ci": "GitLab CI",
  jenkins: "Jenkins Pipeline",
  prometheus: "Prometheus",
  "prometheus-operator": "PrometheusRule",
  "prometheus-monitors": "Prometheus Operator",
  "prometheus-rules": "Prometheus Rules",
  "prometheus-tests": "Prometheus Rule Tests",
  alertmanager: "Alertmanager",
  "grafana-datasources": "Grafana Data Sources",
  "grafana-dashboards": "Grafana Dashboards",
  loki: "Grafana Loki",
  opentelemetry: "OpenTelemetry Collector",
  traefik: "Traefik",
  "traefik-dynamic": "Traefik routing",
  elasticsearch: "Elasticsearch",
  kibana: "Kibana",
  logstash: "Logstash",
  "logstash-settings": "Logstash",
  "logstash-pipelines": "Logstash Pipelines",
  "argocd-application": "Argo CD",
  "argocd-project": "Argo CD Project",
  "argocd-applicationset": "Argo CD ApplicationSet",
  bash: "Bash",
};
