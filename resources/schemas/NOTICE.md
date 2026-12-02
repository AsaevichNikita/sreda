# Schema sources

ServiceMonitor and PodMonitor use the offline v1 spec schemas from Prometheus Operator v0.88.0. Kubernetes set lists are also checked for duplicate entries. [ServiceMonitor CRD](https://github.com/prometheus-operator/prometheus-operator/blob/v0.88.0/example/prometheus-operator-crd/monitoring.coreos.com_servicemonitors.yaml) · [PodMonitor CRD](https://github.com/prometheus-operator/prometheus-operator/blob/v0.88.0/example/prometheus-operator-crd/monitoring.coreos.com_podmonitors.yaml) · [Apache-2.0 license](https://github.com/prometheus-operator/prometheus-operator/blob/v0.88.0/LICENSE)

The PrometheusRule spec is derived from the Prometheus Operator v0.88.0 CRD, distributed under Apache-2.0. The local schema translates the case-insensitive strategy pattern for JSON Schema and delegates Kubernetes metadata and other manifest kinds to the bundled Kubernetes schema. [Upstream CRD](https://github.com/prometheus-operator/prometheus-operator/blob/v0.88.0/example/prometheus-operator-crd/monitoring.coreos.com_prometheusrules.yaml) · [License](https://github.com/prometheus-operator/prometheus-operator/blob/v0.88.0/LICENSE)

The clang-format configuration completion schema comes from the [LLVM 23.1.6 style reference](https://github.com/llvm/llvm-project/blob/5b10d2d74929eae78912771222c9855af97496f4/clang/docs/ClangFormatStyleOptions.rst). The installed formatter validates the options. Regenerate the schema with `python scripts/diagnostics/build.py clang-format`. [LLVM license](../diagnostics/licenses/clang.txt)

Upstream schema snapshots are attributed in `sources.json`, with the source URL and SHA-256 of the downloaded content. Fetching and transformation are implemented in `scripts/fetch-schemas.mjs` in the Sreda source workspace.

- Kubernetes definitions: [kubernetes/kubernetes](https://github.com/kubernetes/kubernetes), [license](https://github.com/kubernetes/kubernetes/blob/master/LICENSE). The OpenAPI definitions were wrapped in a JSON Schema with resource-kind alternatives.
- Compose: [compose-spec](https://github.com/compose-spec/compose-spec), [license](https://github.com/compose-spec/compose-spec/blob/main/LICENSE).
- GitHub Actions, Helm Chart, Helmfile, Prometheus, Prometheus Rules and Alertmanager: [SchemaStore](https://github.com/SchemaStore/schemastore), [license](https://github.com/SchemaStore/schemastore/blob/master/LICENSE).
- GitLab CI: [GitLab FOSS](https://gitlab.com/gitlab-org/gitlab-foss), [license](https://gitlab.com/gitlab-org/gitlab-foss/-/blob/master/LICENSE).
- Ansible playbooks and tasks: [ansible-lint schemas](https://github.com/ansible/ansible-lint/tree/main/src/ansiblelint/schemas), [licensing information](https://github.com/ansible/ansible-lint/blob/main/COPYING). The document is selected through its playbook/tasks fragment.
- Argo CD Application, AppProject and ApplicationSet: [argo-cd](https://github.com/argoproj/argo-cd), [license](https://github.com/argoproj/argo-cd/blob/master/LICENSE). The stored OpenAPI schema was extracted from the resource definition.

The supplemental Grafana, Elasticsearch, Kibana and Logstash settings schemas were written for Sreda in `scripts/custom-schemas.mjs`. They cover a subset of documented settings and allow additional properties. They are not complete upstream product schemas.

Local snapshots have stable content within this release. Running the fetch script may retrieve newer schemas from moving upstream branches. External schema references can still require network access.

The CMake Presets schema is the offline schema distributed with CMake 4.5.1. [Kitware source](https://gitlab.kitware.com/cmake/cmake/-/blob/v4.5.1/Help/manual/presets/schema.json) · [License](cmake-presets-LICENSE.rst)
