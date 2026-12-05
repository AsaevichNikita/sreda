import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { ToolRegistry } from "../src/main/tools";
import { LanguageManager } from "../src/main/language";
import { inspectWorkspace } from "../src/main/workspace";
import { createLanguageTemplate } from "../src/main/templates";
import { projectTemplates } from "../src/shared/languages";
import { parseAllDocuments } from "yaml";
import { formatDocument } from "../src/main/format";
import { documentLanguage } from "../src/shared/languages";
import type { IDEEvent } from "../src/shared/types";
import { yamlCompletionInComment, yamlSchemaCompletions } from "../src/main/yaml-completions";
import { KubernetesCompletionSchemas } from "../src/main/kubernetes-completion-schemas";
import { helmValuesSchema } from "../src/main/infrastructure";
import { workloadActions, workloadMarkers } from "../src/main/kubernetes-workload";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));

test("configuration completions use the current document and schema path", () => {
  const items = (name: string, marked: string, helm = false) => {
    const [before, after] = marked.split("|");
    const lines = before.split("\n");
    return yamlSchemaCompletions(name, before + after, { line: lines.length - 1, character: lines.at(-1)!.length }, helm)?.items ?? [];
  };
  for (const boundary of ["---\n", ""]) {
    const kinds = items("arbitrary.yaml", "apiVersion: v1\nkind: Service\nmetadata: {name: demo}\n" + boundary + "apiVersion: apps/v1\nkind: Re|").map(i => i.label);
    assert.ok(kinds.includes("ReplicaSet"));
    assert.ok(!kinds.includes("ResourceQuota"));
  }
  assert.equal(items("scratch.yml", "apiVersion: apps/v1\nki|")[0]?.textEdit.newText, "kind: ");
  for (const file of ["service.yaml", "bundle.yaml"]) {
    const text = "apiVersion: v1\nkind: Service\nmetadata: {name: payments}\n---\napiVer";
    const response = yamlSchemaCompletions(file, text, { line: 4, character: 6 }, false);
    assert.ok(response?.exclusive, `${file} filters the Kubernetes type catalog at a document header`);
    assert.deepEqual(response.items.map(item => item.label), ["apiVersion"]);
  }
  assert.equal(items("scratch.yml", "apiVersion: apps/v1\nkind:Re|")[0]?.textEdit.newText, " ReplicaSet");
  const podMonitor = "apiVersion: monitoring.coreos.com/v1\nkind: PodMonitor\nspec:\n  endp";
  assert.deepEqual(yamlSchemaCompletions("monitor.yaml", podMonitor, { line: 3, character: 6 }, false), {
    exclusive: true, items: [],
  });
  assert.equal(items("settings.yml", "apiVersion: v1\nkind: ConfigMap\nda|")[0]?.textEdit.newText, "data: ");
  const configMap = "apiVersion: v1\nkind: ConfigMap\nsp";
  assert.deepEqual(yamlSchemaCompletions("settings.yml", configMap, { line: 2, character: 2 }, false), {
    exclusive: true, items: [],
  });
  assert.equal(items("arbitrary.yml", "apiVersion: batch/v1\nkind: Cron|")[0]?.label, "CronJob");
  assert.deepEqual(items("arbitrary.yml", "kind: StatefulSet\napiVersion: ap|ps/v1").map(i => i.textEdit.newText), ["apps/v1"]);
  assert.deepEqual(items("arbitrary.yml", 'apiVersion: v1\nkind: Service\nspec:\n  type: "No|dePort" # valid').map(i => i.textEdit.newText), ["NodePort"]);
  assert.equal(items("svc.yaml", 'apiVersion: v1\nkind: Service\nspec:\n  type: "No|')[0]?.textEdit.newText, 'NodePort"');
  const boolean = items("loki.yaml", 'auth_enabled: "tr|"')[0]?.textEdit;
  assert.deepEqual(boolean, {
    newText: "true", range: { start: { line: 0, character: 14 }, end: { line: 0, character: 18 } },
  });
  assert.equal(items("arbitrary.yaml", "apiVersion: apps/v1\nkind: StatefulSet\nspec:\n  volumeClaimT|: []")[0]?.textEdit.newText, "volumeClaimTemplates");
  assert.equal(items("arbitrary.yaml", "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nspec:\n  ingress:\n    - from:\n        - namespaceSel|")[0]?.textEdit.newText, "namespaceSelector: ");
  assert.equal(items("arbitrary.yaml", "apiVersion: v1\nkind: Service\nspec:\n  ports:\n    - protocol: T|")[0]?.label, "TCP");
  assert.equal(items("example.yml", "services:\n  api:\n    deploy:\n      restart_policy:\n        condition: on-fa|")[0]?.textEdit.newText, "on-failure");
  assert.equal(items("example.yml", "on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: wr|")[0]?.textEdit.newText, "write");
  assert.equal(items("templates/imported.tpl", "apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  serviceNa|", true)[0]?.textEdit.newText, "serviceName: ");
  assert.equal(items("pvc.yml", "apiVersion: v1\nkind: PersistentVolumeClaim\nspec:\n  accessModes:\n    - ReadW|")[0]?.textEdit.newText, "ReadWriteOnce");
  assert.equal(items("action.yml", "name: example\nruns:\n  using: composite\n  steps:\n    - ru|")[0]?.textEdit.newText, "run: ");
  assert.equal(items("loki.yaml", "auth_enabled: false\nschema_config:\n  configs:\n    - from: 2025-01-01\n      object_s|")[0]?.textEdit.newText, "object_store: ");
  assert.equal(items("loki.yaml", "auth_enabled: tr|")[0]?.textEdit.newText, "true");
  assert.equal(items("listener.yaml", "static_resources:\n  clusters:\n    - name: test\n      type: STRICT|")[0]?.textEdit.newText, "STRICT_DNS");
  assert.equal(items(".clang-tidy", "Checks: '*'\nCheckOptions:\n  - ke|")[0]?.textEdit.newText, "key: ");
  assert.equal(items("config.yml", "apiVersion: v1\nkind: Config\nclusters:\n  - cluster:\n      ser|")[0]?.textEdit.newText, "server: ");
  assert.equal(items("pod.yaml", "apiVersion: v1\nkind: Pod\nmetadata: { name: demo, ann| }")[0]?.textEdit.newText, "annotations: ");
  assert.equal(items("pod.yaml", 'apiVersion: v1\nkind: Pod\nspec:\n  "con|tainers": []')[0]?.textEdit.newText, '"containers"');
  assert.equal(items("pvc.yaml", "apiVersion: v1\nkind: PersistentVolumeClaim\nspec: { accessModes: [ReadOnlyMany, ReadW|] }")[0]?.textEdit.newText, "ReadWriteOnce");
  assert.equal(items("svc.yaml", 'apiVersion: v1\nkind: Service\nspec: {\n  type: "No|dePort" }')[0]?.textEdit.newText, "NodePort");
  assert.equal(items("compose.yaml", 'services: { app: { image: "example:tag,{value}", depe| } }')[0]?.textEdit.newText, "depends_on: ");
  assert.deepEqual(items("pod.yaml", "apiVersion: v1\nkind: Pod\nmetadata: { name: demo, # ann| }"), []);
  const isComment = (line: string) => yamlCompletionInComment(line, { line: 0, character: line.length });
  assert.equal(isComment('name: "# included" # comment'), true);
  assert.equal(isComment('name: "# included"'), false);
  const compose = "services:\n  db: {image: postgres}\n  web:\n";
  assert.deepEqual(items("compose.yaml", compose + "    depends_on: [d|]").map(item => item.label), ["db"]);
  assert.deepEqual(items("compose.yaml", compose + "    depends_on:\n      d|").map(item => item.textEdit.newText), ["db: "]);
  assert.deepEqual(items("compose.yaml", compose + "    depends_on:\n      db: {condition: service_healthy}\n      |").map(item => item.label), []);
  assert.deepEqual(items("compose.yaml", compose + "    volumes:\n      - type: volume\n        source: da|\nvolumes:\n  data: {}").map(item => item.label), ["data"]);
  assert.deepEqual(items("compose.yaml", compose + "    volumes:\n      - type: bind\n        source: da|\nvolumes:\n  data: {}").map(item => item.label), []);
  assert.deepEqual(items("compose.yaml", compose + "    ports: [{target: 80, protocol: t|}]").map(item => item.label), ["tcp"]);
});

test("Helm values overrides inherit the closest chart schema or its actual defaults", async context => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-completion-values-"));
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const chart = path.join(root, "chart"), directory = path.join(chart, "values", "dev");
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(chart, "Chart.yaml"), "apiVersion: v2\nname: test\nversion: 0.1.0\n");
  await fs.writeFile(path.join(chart, "values.yaml"), "queues:\n  - active: true\n    queueName: demo\n");
  const file = path.join(directory, "stage.yaml");
  const items = (text: string, schema: Awaited<ReturnType<typeof helmValuesSchema>>) => {
    const lines = text.split("\n");
    return yamlSchemaCompletions(file, text, { line: lines.length - 1, character: lines.at(-1)!.length }, false, schema)?.items.map(item => item.label);
  };
  assert.deepEqual(items("queues:\n  - queueN", await helmValuesSchema(root, file)), ["queueName"]);
  assert.deepEqual(items("queues:\n  - active: f", await helmValuesSchema(root, file)), ["false"]);
  assert.equal(await helmValuesSchema(root, path.join(chart, "crds", "values.yaml")), undefined);
  const defaultsFile = path.join(chart, "values.yaml");
  await fs.writeFile(defaultsFile, "service:\n  ");
  assert.deepEqual(items("service:\n  po", await helmValuesSchema(root, defaultsFile)), ["port"]);
  await fs.writeFile(defaultsFile, "service: disabled\n");
  assert.deepEqual(items("service:\n  po", await helmValuesSchema(root, defaultsFile)), []);
  await fs.writeFile(path.join(chart, "values.schema.json"), '{"type":"object","properties":{"configured":{"type":"boolean"}}}');
  assert.deepEqual(items("conf", await helmValuesSchema(root, file)), ["configured"]);
  assert.deepEqual(items("qu", await helmValuesSchema(root, file)), []);
});

test("workspace CRDs provide scoped completions for every served resource version", async context => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-completion-crd-"));
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const definition = path.join(root, "definitions.yaml");
  const version = (name: string, served: boolean, property: string) => ({
    name, served, schema: { openAPIV3Schema: { type: "object", properties: { spec: {
      type: "object", properties: { [property]: { type: "string", enum: ["Fast", "Stable"] } },
    } } } },
  });
  const crd = { apiVersion: "apiextensions.k8s.io/v1", kind: "CustomResourceDefinition", spec: {
    group: "demo.test", names: { kind: "WorkQueue" }, versions: [
      version("v1", true, "delivery"), version("v2", true, "dispatch"), version("v3", false, "disabled"),
    ],
  } };
  await fs.writeFile(definition, JSON.stringify(crd));
  const index = new KubernetesCompletionSchemas(root);
  const schemas = await index.get();
  assert.deepEqual([...schemas.keys()], ["demo.test/v1", "demo.test/v2"]);
  const suggest = (text: string, resources = schemas) => {
    const lines = text.split("\n");
    return yamlSchemaCompletions("imported/deploy.yaml", text, {
      line: lines.length - 1, character: lines.at(-1)!.length,
    }, false, undefined, resources)?.items.map(item => item.label);
  };
  assert.deepEqual(suggest("apiVersion: demo.test/v1\nkind: Work"), ["WorkQueue"]);
  assert.deepEqual(suggest("kind: WorkQueue\napiVersion: demo.test/"), ["demo.test/v1", "demo.test/v2"]);
  assert.deepEqual(suggest("apiVersion: demo.test/v2\nkind: WorkQueue\nspec:\n  di"), ["dispatch"]);
  assert.deepEqual(suggest("apiVersion: demo.test/v1\nkind: WorkQueue\nspec:\n  di"), []);
  assert.deepEqual(suggest("apiVersion: demo.test/v1\nkind: WorkQueue\nspec:\n  delivery: F"), ["Fast"]);
  assert.deepEqual(suggest("apiVersion: demo.test/v1\nkind: WorkQueue\nmetadata:\n  ann"), ["annotations"]);
  await fs.writeFile(definition, JSON.stringify({ ...crd, spec: { ...crd.spec, versions: [version("v1", true, "destination")] } }));
  index.invalidate();
  assert.deepEqual(suggest("apiVersion: demo.test/v1\nkind: WorkQueue\nspec:\n  de", await index.get()), ["destination"]);
});

test("Kubernetes quick fix splits pasted manifests without changing either resource", () => {
  const first = "apiVersion: v1\r\nkind: Service\r\nmetadata: {name: demo}\r\n";
  const next = "apiVersion: apps/v1\r\nkind: ReplicaSet\r\nmetadata: {name: demo}\r\n";
  const doc = { text: first + next };
  const uri = "file:///test/manifests.yaml";
  assert.equal(workloadMarkers("manifests.yaml", doc).filter(item => item.code === "document-separator").length, 1);
  const actions = workloadActions(uri, "manifests.yaml", doc, 3, 3);
  const edit = actions[0]?.edit.changes[uri][0];
  assert.deepEqual(edit, {
    range: { start: { line: 3, character: 0 }, end: { line: 3, character: 0 } },
    newText: "---\r\n",
  });
  assert.equal(parseAllDocuments(first + edit.newText + next).length, 2);
  assert.equal(workloadMarkers("manifests.yaml", { text: first + "---\r\n" + next }).some(item => item.code === "document-separator"), false);
});
test("Java workspace keeps Compose and Kubernetes validation independent, including numeric probe ports", { timeout: 90000 }, async context => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-mixed-"));
  await fs.mkdir(path.join(root, "src"));
  await fs.writeFile(path.join(root, "src/Main.java"), "public class Main {}");
  const workspace = await inspectWorkspace(root);
  assert.equal(workspace.buildSystem, "java");
  assert.equal(documentLanguage("README.md", "apiVersion: v1\nkind: Service"), undefined);
  assert.equal(documentLanguage("tool", "#!/usr/bin/env python3\nprint(1)"), "python");
  const events: IDEEvent[] = [];
  const manager = new LanguageManager(workspace, tools, event => events.push(event));
  context.after(() => manager.close());
  const manifest = "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n        - name: web\n          image: nginx\n          ports:\n            - containerPort: 80\n          readinessProbe:\n            httpGet:\n              path: /\n              port: 80\n";
  const uri = pathToFileURL(path.join(root, "deployment.yaml")).href;
  const latest = (version: number) => events.filter(event => event.type === "lsp" && event.method === "textDocument/publishDiagnostics" && event.params.uri === uri && (event.params.version === version || event.params.version === undefined)).at(-1) as any;
  await manager.notify("textDocument/didOpen", { textDocument: { uri, languageId: "yaml", version: 1, text: manifest } });
  for (let attempt = 0; attempt < 100 && !latest(1); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(latest(1)?.params.diagnostics, [], JSON.stringify(latest(1)));
  events.length = 0;
  await manager.notify("textDocument/didChange", { textDocument: { uri, version: 2 }, contentChanges: [{ text: manifest.replace("port: 80", "port: http") }] });
  for (let attempt = 0; attempt < 100 && !latest(2); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(latest(2)?.params.diagnostics, [], JSON.stringify(latest(2)));
  events.length = 0;
  await manager.notify("textDocument/didChange", { textDocument: { uri, version: 3 }, contentChanges: [{ text: manifest.replace("port: 80", "port: true") }] });
  for (let attempt = 0; attempt < 100 && !latest(3); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(latest(3)?.params.diagnostics.some((item: any) => item.severity === 1), JSON.stringify(latest(3)));
  const port = latest(3).params.diagnostics.find((item: any) => item.reference?.fieldType);
  assert.deepEqual(port?.reference.fieldType.types, ["integer","string"], JSON.stringify(latest(3)));
  assert.match(port.reference.code, /HTTPGetAction\/properties\/port\/type$/);
  for (const [file, languageId, text, wanted] of [
    ["infra", "yaml", "services: # local\n  web:\n    ", "image"],
    ["src/Main.java", "java", "public class Main {\n public static void main(String[] args) {\n  ArrayLis\n }\n}", "ArrayList"],
  ]) {
    const documentUri = pathToFileURL(path.join(root, file)).href;
    await manager.notify("textDocument/didOpen", { textDocument: { uri: documentUri, languageId, version: 1, text } });
    const line = 2, character = languageId === "java" ? 10 : 4;
    let labels: string[] = [];
    for (let attempt = 0; attempt < 100; attempt++) {
      const result = await manager.request("textDocument/completion", { textDocument: { uri: documentUri }, position: { line, character } });
      labels = (Array.isArray(result) ? result : result?.items ?? []).map((item: any) => item.label);
      if (labels.some(label => label.includes(wanted))) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(labels.some(label => label.includes(wanted)), JSON.stringify({ file, labels }));
    if (file === "infra") {
      const input = "services:\n    web:\n        image: nginx\n";
      await manager.notify("textDocument/didChange", { textDocument: { uri: documentUri, version: 2 }, contentChanges: [{ text: input }] });
      assert.match(await formatDocument(path.join(root,file), input, root, tools, manager), /services:\r?\n  web:\r?\n    image: nginx/);
      await manager.notify("textDocument/didChange", { textDocument: { uri: documentUri, version: 3 }, contentChanges: [{ text: "apiVersion: v1\nkind: Service\nmetadata:\n  " }] });
      const result = await manager.request("textDocument/completion", { textDocument: { uri: documentUri }, position: { line: 3, character: 2 } });
      assert.ok((Array.isArray(result) ? result : result?.items ?? []).some((item: any) => item.label === "annotations"));
    }
  }
  assert.equal(workspace.buildSystem, "java");
});
test("all infrastructure drafts have valid YAML and their expected entry files", async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-infra-"));
  for (const item of projectTemplates.filter(
    (item) => item.language === "devops",
  )) {
    const root = await createLanguageTemplate(base, item.id, item.id);
    const files = await fs.readdir(root, { recursive: true });
    assert.ok(files.includes("README.md"));
    for (const file of files.filter(
      (file) =>
        /\.ya?ml$/.test(file) &&
        !file.replaceAll("\\", "/").startsWith("templates/"),
    )) {
      const docs = parseAllDocuments(
        await fs.readFile(path.join(root, file), "utf8"),
      );
      assert.deepEqual(
        docs.flatMap((document) => document.errors),
        [],
        `${item.id}: ${file}`,
      );
    }
  }
});

test(
  "YAML completion uses the file purpose across infrastructure stacks",
  { timeout: 180000 },
  async (context) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-schemas-"));
    const events: IDEEvent[] = [];
    const manager = new LanguageManager(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    context.after(() => manager.close());
    for (const [file, content, wanted] of [
      [
        "deployment.yaml",
        "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  ",
        "replicas",
      ],
      [
        "random-name.yaml",
        "apiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  ",
        "ports",
      ],
      ["compose.yaml", "services:\n  web:\n    ", "image"],
      ["local-stack.yaml", 'services: { "web": { ima', "image"],
      [".clang-format", "BasedOnStyle: LLVM\n", "IndentWidth"],
      ["_clang-format", "IndentWidth: 2\n", "UseTab"],
      [".github/workflows/ci.yaml", "name: CI\n", "jobs"],
      [".gitlab-ci.yml", "", "stages"],
      ["ci/jobs/build.yml", "package_image:\n  stage: build\n  script:\n    - echo build\n  arti", "artifacts"],
      ["playbooks/site.yaml", "- hosts: localhost\n  ", "tasks"],
      ["configure.yml", "- copy:\n    des", "dest"],
      ["routers.yaml", "http:\n  routers:\n    web:\n      ru", "rule"],
      ["traefik-dynamic.yaml", "http:\n  ro", "routers"],
      ["traefik.yaml", "http:\n  services:\n    web:\n      loadBalancer:\n        healthCheck:\n          followRedirects: fa", "false"],
      ["prometheus.yaml", "global:\n  ", "scrape_interval"],
      [
        "grafana/provisioning/datasources/source.yaml",
        "apiVersion: 1\ndatasources:\n  - ",
        "name",
      ],
      ["elasticsearch.yaml", "", "cluster.name"],
      ["kibana.yaml", "", "elasticsearch.hosts"],
      [
        "application.yaml",
        "apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: demo\nspec:\n  ",
        "source",
      ],
      ["Chart.yaml", "apiVersion: v2\n", "version"],
    ]) {
      const absolute = path.join(root, file),
        uri = pathToFileURL(absolute).href;
      await fs.mkdir(path.dirname(absolute), { recursive: true });
      await fs.writeFile(absolute, content);
      await manager.notify("textDocument/didOpen", {
        textDocument: { uri, languageId: "yaml", version: 1, text: content },
      });
      const lines = content.split("\n");
      let labels: string[] = [];
      for (let attempt = 0; attempt < 50; attempt++) {
        const result = await manager.request("textDocument/completion", {
          textDocument: { uri },
          position: { line: lines.length - 1, character: lines.at(-1)!.length },
        });
        labels = (Array.isArray(result) ? result : (result?.items ?? [])).map(
          (item: any) => item.label,
        );
        if (labels.includes(wanted)) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(
        labels.includes(wanted),
        `${file}: ${wanted} missing from ${labels.slice(0, 50)}; ${JSON.stringify(events).slice(-2000)}`,
      );
    }
  },
);

for (const [language, file, content, match] of [
  ["dockerfile", "Dockerfile", "FROM alpine:3.22\nRU", "RUN"],
  [
    "shell",
    "main.sh",
    "#!/usr/bin/env bash\nhello_world() { echo hello; }\nhello_",
    "hello_world",
  ],
] as const)
  test(
    `${language}: real language server completion`,
    { timeout: 60000 },
    async (context) => {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-infra-lsp-"));
      const absolute = path.join(root, file),
        uri = pathToFileURL(absolute).href;
      await fs.writeFile(absolute, content);
      const manager = new LanguageManager(
        await inspectWorkspace(root),
        tools,
        () => {},
      );
      context.after(() => manager.close());
      await manager.notify("textDocument/didOpen", {
        textDocument: { uri, languageId: language, version: 1, text: content },
      });
      const lines = content.split("\n");
      let labels: string[] = [];
      for (let attempt = 0; attempt < 40; attempt++) {
        const result = await manager.request("textDocument/completion", {
          textDocument: { uri },
          position: { line: lines.length - 1, character: lines.at(-1)!.length },
        });
        labels = (Array.isArray(result) ? result : (result?.items ?? [])).map(
          (item: any) => item.label,
        );
        if (labels.some((label) => label.includes(match))) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(
        labels.some((label) => label.includes(match)),
        JSON.stringify(labels),
      );
    },
  );

test(
  "Helm server completes values inside templates",
  { timeout: 90000 },
  async (context) => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-helm-"));
    const root = await createLanguageTemplate(base, "chart", "devops-helm");
    const file = path.join(root, "templates/deployment.yaml"),
      uri = pathToFileURL(file).href;
    const content =
      "apiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: {{ .Values.replica }}\n";
    const events: IDEEvent[] = [];
    const manager = new LanguageManager(
      await inspectWorkspace(root),
      tools,
      (event) => events.push(event),
    );
    context.after(() => manager.close());
    await manager.notify("textDocument/didOpen", {
      textDocument: { uri, languageId: "helm", version: 1, text: content },
    });
    let labels: string[] = [];
    for (let attempt = 0; attempt < 50; attempt++) {
      const result = await manager.request("textDocument/completion", {
        textDocument: { uri },
        position: { line: 3, character: 28 },
      });
      labels = (Array.isArray(result) ? result : (result?.items ?? [])).map(
        (item: any) => item.label,
      );
      if (labels.some((label) => label.includes("replicaCount"))) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(
      labels.some((label) => label.includes("replicaCount")),
      JSON.stringify({ labels, events }).slice(-5000),
    );
  },
);
