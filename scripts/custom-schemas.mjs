import fs from "node:fs/promises";
import path from "node:path";
const string = (description) => ({ type: "string", description });
const object = (properties) => ({
  type: "object",
  properties,
  additionalProperties: true,
});
const schemas = {
  "grafana-datasources": object({
    apiVersion: { const: 1 },
    prune: { type: "boolean" },
    datasources: {
      type: "array",
      items: {
        ...object({
          name: string("Display name"),
          uid: string("Stable identifier"),
          type: {
            ...string("Data source plugin type"),
            examples: ["prometheus", "elasticsearch", "loki"],
          },
          url: {
            ...string("Server URL"),
            examples: ["http://prometheus:9090"],
          },
          access: { enum: ["proxy", "direct"] },
          isDefault: { type: "boolean" },
          editable: { type: "boolean" },
          jsonData: object({}),
          secureJsonData: object({}),
          version: { type: "integer" },
        }),
        required: ["name", "type"],
      },
    },
    deleteDatasources: {
      type: "array",
      items: object({
        name: string("Data source name"),
        orgId: { type: "integer" },
      }),
    },
  }),
  "grafana-dashboards": object({
    apiVersion: { const: 1 },
    providers: {
      type: "array",
      items: object({
        name: string("Provider name"),
        orgId: { type: "integer" },
        folder: string("Folder title"),
        type: { const: "file" },
        disableDeletion: { type: "boolean" },
        updateIntervalSeconds: { type: "integer" },
        allowUiUpdates: { type: "boolean" },
        options: object({
          path: string("Directory containing dashboard JSON files"),
          foldersFromFilesStructure: { type: "boolean" },
        }),
      }),
    },
  }),
  elasticsearch: object({
    "cluster.name": string("Cluster name"),
    "node.name": string("Node name"),
    "node.roles": { type: "array", items: { type: "string" } },
    "discovery.type": { enum: ["single-node", "multi-node"] },
    "network.host": string("Bind address"),
    "http.port": { type: "integer" },
    "path.data": string("Data directory"),
    "path.logs": string("Log directory"),
    "xpack.security.enabled": { type: "boolean" },
    "xpack.security.http.ssl.enabled": { type: "boolean" },
    "discovery.seed_hosts": { type: "array", items: { type: "string" } },
    "cluster.initial_master_nodes": {
      type: "array",
      items: { type: "string" },
    },
  }),
  kibana: object({
    "server.host": string("Bind address"),
    "server.port": { type: "integer" },
    "server.name": string("Server name"),
    "server.publicBaseUrl": string("External URL"),
    "elasticsearch.hosts": { type: "array", items: { type: "string" } },
    "elasticsearch.username": string("Service user"),
    "elasticsearch.password": string("Service password; prefer a secret store"),
    "elasticsearch.serviceAccountToken": string("Service token"),
    "logging.root.level": {
      enum: ["all", "trace", "debug", "info", "warn", "error", "fatal", "off"],
    },
  }),
  "logstash-settings": object({
    "api.http.host": string("API bind address"),
    "api.http.port": {},
    "pipeline.workers": { type: "integer", minimum: 1 },
    "pipeline.batch.size": { type: "integer", minimum: 1 },
    "pipeline.batch.delay": { type: "integer" },
    "path.config": string("Pipeline configuration path"),
    "path.data": string("Data path"),
    "log.level": { enum: ["fatal", "error", "warn", "info", "debug", "trace"] },
    "queue.type": { enum: ["memory", "persisted"] },
    "config.reload.automatic": { type: "boolean" },
  }),
  "logstash-pipelines": {
    type: "array",
    items: {
      ...object({
        "pipeline.id": string("Pipeline name"),
        "path.config": string("Pipeline .conf files"),
        "pipeline.workers": { type: "integer", minimum: 1 },
        "queue.type": { enum: ["memory", "persisted"] },
      }),
      required: ["pipeline.id", "path.config"],
    },
  },
};
for (const [name, schema] of Object.entries(schemas))
  await fs.writeFile(
    path.resolve("resources/schemas", name + ".json"),
    JSON.stringify({
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "Sreda " + name,
      ...schema,
    }),
  );
