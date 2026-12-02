// Names and minimal identifying content use the same discovery path as an imported project.
export const profiles: [string, string, string, any][] = [
  ["Docker Compose", "compose", "compose.yaml", {}],
  [
    "Helm",
    "chart",
    "Chart.yaml",
    { apiVersion: "v2", name: "sample", version: "1.0.0" },
  ],
  ["Helmfile", "helmfile", "helmfile.yaml", {}],
  ["Ansible", "ansible-playbook", "playbook.yaml", []],
  ["Ansible", "ansible-tasks", "roles/sample/tasks/main.yaml", []],
  ["GitHub Actions", "github-workflow", ".github/workflows/ci.yml", {}],
  ["GitLab CI", "gitlab-ci", ".gitlab-ci.yml", {}],
  ["Prometheus", "prometheus", "prometheus.yaml", {}],
  [
    "Prometheus",
    "prometheus-rules",
    "rules.yaml",
    { groups: [{ name: "sample", rules: [{ alert: "Sample", expr: "up" }] }] },
  ],
  ["Alertmanager", "alertmanager", "alertmanager.yaml", {}],
  ["Grafana", "grafana-datasources", "grafana/datasources/sample.yaml", {}],
  ["Grafana", "grafana-dashboards", "grafana/dashboards/sample.yaml", {}],
  ["Elasticsearch", "elasticsearch", "elasticsearch.yml", {}],
  ["Logstash", "logstash-settings", "logstash.yml", {}],
  ["Logstash", "logstash-pipelines", "pipelines.yml", []],
  ["Kibana", "kibana", "kibana.yml", {}],
  ...(["Application", "AppProject", "ApplicationSet"] as const).map(
    (kind, i): [string, string, string, any] => [
      "Argo CD",
      ["argocd-application", "argocd-project", "argocd-applicationset"][i],
      "resource.yaml",
      { apiVersion: "argoproj.io/v1alpha1", kind },
    ],
  ),
];
