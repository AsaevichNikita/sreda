// Kubernetes OpenAPI v2 uses a custom format for this union. JSON Schema
// validators need the actual union instead of treating all values as strings.
export function normalizeKubernetesSchema(value) {
  if (!value || typeof value !== "object") return value;
  if (value.format === "int-or-string" || value["x-kubernetes-int-or-string"] === true) {
    delete value.format;
    value.type = ["integer", "string"];
  }
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) child.forEach(normalizeKubernetesSchema);
    else normalizeKubernetesSchema(child);
  }
  return value;
}
export function prometheusRuleSchema(crd) {
  const rule = crd.spec.versions.find(v => v.name === "v1").schema.openAPIV3Schema;
  const group = rule.properties.spec.properties.groups.items;
  // Convert the Go case-insensitive flag to an equivalent JSON Schema pattern.
  group.properties.partial_response_strategy.pattern = "^([Aa][Bb][Oo][Rr][Tt]|[Ww][Aa][Rr][Nn])?$";
  rule.properties.apiVersion.const = "monitoring.coreos.com/v1";
  rule.properties.kind.const = "PrometheusRule";
  rule.properties.metadata = {$ref:"kubernetes.json#/definitions/io.k8s.apimachinery.pkg.apis.meta.v1.ObjectMeta"};
  return {$schema:"http://json-schema.org/draft-07/schema#", title:"Prometheus Operator",
    if:{properties:{apiVersion:{const:"monitoring.coreos.com/v1"},kind:{const:"PrometheusRule"}},required:["apiVersion","kind"]},
    then:rule,else:{$ref:"kubernetes.json"}};
}
export function monitorSpecSchema(crd) {
  const schema=crd.spec.versions.find(v=>v.name==="v1").schema.openAPIV3Schema.properties.spec;
  function convert(node) {
    if(!node || typeof node!=="object")return;
    if(node["x-kubernetes-list-type"]==="set")node.uniqueItems=true;
    for(const child of Object.values(node))convert(child);
  }
  convert(schema);
  return schema;
}
