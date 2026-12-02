import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { parse } from "yaml";
import { normalizeKubernetesSchema, prometheusRuleSchema, monitorSpecSchema } from "./schema-conversion.mjs";

const directory = path.resolve("resources/schemas");
await fs.mkdir(directory, { recursive: true });
const sources = [];
async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.text();
}
async function save(name, url, transform = JSON.parse) {
  const content = await fetchText(url),
    schema = transform(content);
  await fs.writeFile(
    path.join(directory, `${name}.json`),
    JSON.stringify(schema),
  );
  sources.push({
    name,
    url,
    sha256: createHash("sha256").update(content).digest("hex"),
  });
  console.log(`Ready: ${name}`);
}
for (const kind of ["servicemonitors","podmonitors"]) {
  await save(kind+"-spec", "https://raw.githubusercontent.com/prometheus-operator/prometheus-operator/v0.88.0/example/prometheus-operator-crd/monitoring.coreos.com_"+kind+".yaml", text=>monitorSpecSchema(parse(text)));
}
await save("prometheus-operator", "https://raw.githubusercontent.com/prometheus-operator/prometheus-operator/v0.88.0/example/prometheus-operator-crd/monitoring.coreos.com_prometheusrules.yaml",
  text => prometheusRuleSchema(parse(text)));
await save(
  "kubernetes",
  "https://raw.githubusercontent.com/kubernetes/kubernetes/v1.37.3/api/openapi-spec/swagger.json",
  (text) => {
    const api = normalizeKubernetesSchema(JSON.parse(text)),
      variants = [];
    for (const [key, value] of Object.entries(api.definitions)) {
      const kinds = value["x-kubernetes-group-version-kind"];
      if (!kinds?.length || !value.properties?.kind) continue;
      for (const kind of kinds)
        variants.push({
          allOf: [
            { $ref: "#/definitions/" + key },
            {
              type: "object",
              required: ["apiVersion", "kind"],
              properties: {
                apiVersion: {
                  const: (kind.group ? kind.group + "/" : "") + kind.version,
                },
                kind: { const: kind.kind },
              },
            },
          ],
        });
    }
    return {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "Kubernetes v1.37.3",
      oneOf: variants,
      definitions: api.definitions,
    };
  },
);
await save(
  "compose",
  "https://raw.githubusercontent.com/compose-spec/compose-spec/main/schema/compose-spec.json",
);
const catalog = JSON.parse(
  await fetchText("https://www.schemastore.org/api/json/catalog.json"),
);
for (const [name, pattern] of [
  ["github-workflow", /github-workflow\.json$/],
  ["gitlab-ci", /^gitlab-ci$/],
  ["chart", /chart\.json$/],
  ["prometheus", /prometheus\.json$/],
  ["prometheus-rules", /prometheus\.rules\.json$/],
  ["alertmanager", /prometheus-alertmanager\.json$/],
  ["ansible-playbook", /^Ansible Playbook$/],
  ["ansible-tasks", /^Ansible Tasks File$/],
  ["helmfile", /helmfile\.json$/],
]) {
  const entry = catalog.schemas.find(
    (entry) => pattern.test(entry.url) || pattern.test(entry.name),
  );
  if (!entry) throw new Error(`Schema not found: ${name}`);
  await save(name, entry.url, (text) => {
    const schema = JSON.parse(text);
    function rewrite(value) {
      if (!value || typeof value !== "object") return;
      if (typeof value.$ref === "string" && !value.$ref.startsWith("#"))
        value.$ref = new URL(value.$ref, entry.url).href;
      for (const child of Object.values(value)) rewrite(child);
    }
    rewrite(schema);
    if (new URL(entry.url).hash) schema.$ref = new URL(entry.url).hash;
    return schema;
  });
}
for (const [name, file] of [
  ["argocd-application", "application"],
  ["argocd-project", "appproject"],
  ["argocd-applicationset", "applicationset"],
]) {
  await save(
    name,
    `https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/crds/${file}-crd.yaml`,
    (text) => {
      const crd = parse(text);
      return normalizeKubernetesSchema(crd.spec.versions.find((version) => version.storage).schema
        .openAPIV3Schema);
    },
  );
}
await fs.writeFile(
  path.join(directory, "sources.json"),
  JSON.stringify(sources, null, 2),
);
