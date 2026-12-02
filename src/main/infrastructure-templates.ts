export function infrastructureTemplates(
  template: string,
  projectName: string,
): Record<string, string> {
  const name = projectName.toLowerCase().replaceAll("_", "-");
  const files: Record<string, string> = {
    "README.md": `# ${projectName}\n\nЧерновой инфраструктурный проект Sreda. Подсказки включаются по типу файлов и содержимому. Ctrl+Space — подсказки, Alt+Enter — исправления, Ctrl+Alt+L — форматирование.\n\nПроверьте имена, образы, порты и адреса перед использованием. Файлы Kubernetes, Helm и CI/CD сами ничего не разворачивают.\n`,
  };
  const deployment = `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${name}\nspec:\n  replicas: 1\n  selector:\n    matchLabels:\n      app: ${name}\n  template:\n    metadata:\n      labels:\n        app: ${name}\n    spec:\n      containers:\n        - name: web\n          image: nginx:1.28-alpine\n          ports:\n            - containerPort: 80\n          resources:\n            requests:\n              cpu: 100m\n              memory: 64Mi\n            limits:\n              cpu: 500m\n              memory: 128Mi\n          readinessProbe:\n            httpGet:\n              path: /\n              port: 80\n`;
  const service = `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${name}\nspec:\n  selector:\n    app: ${name}\n  ports:\n    - port: 80\n      targetPort: 80\n`;
  if (template === "devops-kubernetes")
    Object.assign(files, {
      "deployment.yaml": deployment,
      "service.yaml": service,
      "namespace.yaml": `apiVersion: v1\nkind: Namespace\nmetadata:\n  name: ${name}\n`,
    });
  if (template === "devops-helm")
    Object.assign(files, {
      "Chart.yaml": `apiVersion: v2\nname: ${name}\ndescription: A starter Helm chart\ntype: application\nversion: 0.1.0\nappVersion: "1.0.0"\n`,
      "values.yaml":
        'replicaCount: 1\nimage:\n  repository: nginx\n  tag: "1.28-alpine"\nservice:\n  port: 80\n',
      "values.schema.json": JSON.stringify(
        {
          $schema: "http://json-schema.org/draft-07/schema#",
          type: "object",
          properties: {
            replicaCount: { type: "integer", minimum: 1, default: 1 },
            image: {
              type: "object",
              properties: {
                repository: { type: "string" },
                tag: { type: "string" },
              },
              required: ["repository", "tag"],
            },
            service: {
              type: "object",
              properties: {
                port: {
                  type: "integer",
                  minimum: 1,
                  maximum: 65535,
                  default: 80,
                },
              },
            },
          },
        },
        null,
        2,
      ),
      "templates/deployment.yaml": deployment
        .replaceAll(name, "{{ .Release.Name }}")
        .replace("replicas: 1", "replicas: {{ .Values.replicaCount }}")
        .replace(
          "image: nginx:1.28-alpine",
          'image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"',
        ),
      "templates/service.yaml": service
        .replaceAll(name, "{{ .Release.Name }}")
        .replace("port: 80", "port: {{ .Values.service.port }}"),
      ".helmignore": ".git\n.sreda\n",
    });
  if (template === "devops-compose")
    Object.assign(files, {
      Dockerfile:
        "FROM nginx:1.28-alpine\nCOPY public/ /usr/share/nginx/html/\nEXPOSE 80\n",
      ".dockerignore": ".git\n.sreda\nnode_modules\n",
      "compose.yaml":
        'services:\n  web:\n    build: .\n    ports:\n      - "127.0.0.1:8080:80"\n    restart: unless-stopped\n',
      "public/index.html":
        '<!doctype html>\n<html lang="en"><meta charset="utf-8"><title>Sreda</title><h1>Hello from Sreda!</h1></html>\n',
    });
  if (template === "devops-ansible")
    Object.assign(files, {
      "ansible.cfg": "[defaults]\ninventory = inventory.ini\n",
      "inventory.ini": "[local]\nlocalhost ansible_connection=local\n",
      "playbooks/site.yaml":
        '- name: Local starter playbook\n  hosts: local\n  gather_facts: false\n  tasks:\n    - name: Show a message\n      ansible.builtin.debug:\n        msg: "Hello from Sreda!"\n',
    });
  if (template === "devops-observability")
    Object.assign(files, {
      "compose.yaml":
        'services:\n  prometheus:\n    image: prom/prometheus:v3.16.0\n    ports:\n      - "127.0.0.1:9090:9090"\n    volumes:\n      - ./prometheus/prometheus.yaml:/etc/prometheus/prometheus.yml:ro\n      - prometheus-data:/prometheus\n  grafana:\n    image: grafana/grafana:13.3.2\n    ports:\n      - "127.0.0.1:3000:3000"\n    volumes:\n      - ./grafana/provisioning:/etc/grafana/provisioning:ro\n      - grafana-data:/var/lib/grafana\nvolumes:\n  prometheus-data: {}\n  grafana-data: {}\n',
      "prometheus/prometheus.yaml":
        'global:\n  scrape_interval: 15s\nscrape_configs:\n  - job_name: prometheus\n    static_configs:\n      - targets: ["prometheus:9090"]\n',
      "grafana/provisioning/datasources/prometheus.yaml":
        "apiVersion: 1\ndatasources:\n  - name: Prometheus\n    uid: prometheus\n    type: prometheus\n    access: proxy\n    url: http://prometheus:9090\n    isDefault: true\n    editable: true\n",
    });
  if (template === "devops-elk")
    Object.assign(files, {
      "compose.yaml":
        'services:\n  elasticsearch:\n    image: docker.elastic.co/elasticsearch/elasticsearch:9.5.7\n    ports:\n      - "127.0.0.1:9200:9200"\n    environment:\n      ES_JAVA_OPTS: "-Xms512m -Xmx512m"\n    volumes:\n      - ./elasticsearch/elasticsearch.yaml:/usr/share/elasticsearch/config/elasticsearch.yml:ro\n      - elastic-data:/usr/share/elasticsearch/data\n  logstash:\n    image: docker.elastic.co/logstash/logstash:9.5.7\n    ports:\n      - "127.0.0.1:5044:5044"\n    volumes:\n      - ./logstash/pipeline:/usr/share/logstash/pipeline:ro\n      - ./logstash/logstash.yaml:/usr/share/logstash/config/logstash.yml:ro\n    depends_on: [elasticsearch]\n  kibana:\n    image: docker.elastic.co/kibana/kibana:9.5.7\n    ports:\n      - "127.0.0.1:5601:5601"\n    volumes:\n      - ./kibana/kibana.yaml:/usr/share/kibana/config/kibana.yml:ro\n    depends_on: [elasticsearch]\nvolumes:\n  elastic-data: {}\n',
      "elasticsearch/elasticsearch.yaml":
        "# Local development only; add authentication and TLS before remote access.\ncluster.name: sreda-local\ndiscovery.type: single-node\nnetwork.host: 0.0.0.0\nxpack.security.enabled: false\n",
      "kibana/kibana.yaml":
        'server.host: "0.0.0.0"\nelasticsearch.hosts: ["http://elasticsearch:9200"]\n',
      "logstash/logstash.yaml":
        'api.http.host: "0.0.0.0"\npipeline.workers: 1\n',
      "logstash/pipeline/main.conf":
        'input {\n  beats { port => 5044 }\n}\n\nfilter {\n}\n\noutput {\n  elasticsearch {\n    hosts => ["http://elasticsearch:9200"]\n    index => "sreda-%{+YYYY.MM.dd}"\n  }\n  stdout { codec => rubydebug }\n}\n',
    });
  if (template === "devops-github")
    files[".github/workflows/ci.yaml"] =
      'name: CI\non:\n  push:\n  pull_request:\npermissions:\n  contents: read\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Starter check\n        run: echo "Replace this step with your build and tests"\n';
  if (template === "devops-gitlab")
    files[".gitlab-ci.yml"] =
      'stages:\n  - test\ncheck:\n  stage: test\n  image: alpine:3.22\n  script:\n    - echo "Replace this step with your build and tests"\n';
  if (template === "devops-jenkins")
    files.Jenkinsfile =
      "pipeline {\n    agent any\n    stages {\n        stage('Check') {\n            steps {\n                echo 'Replace this step with your build and tests'\n            }\n        }\n    }\n}\n";
  if (template === "devops-argocd")
    Object.assign(files, {
      "application.yaml": `apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: ${name}\n  namespace: argocd\nspec:\n  project: default\n  source:\n    repoURL: https://github.com/your-account/your-repository.git\n    targetRevision: HEAD\n    path: manifests\n  destination:\n    server: https://kubernetes.default.svc\n    namespace: default\n`,
      "manifests/deployment.yaml": deployment,
      "manifests/service.yaml": service,
    });
  if (template === "devops-bash")
    files["main.sh"] =
      '#!/usr/bin/env bash\nset -euo pipefail\n\nmain() {\n  local name="${1:-world}"\n  printf "Hello, %s!\\n" "$name"\n}\n\nmain "$@"\n';
  return files;
}
