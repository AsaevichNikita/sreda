import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { terminalTestEnvironment } from "./terminal-environment";

// Every row opens an ordinary file and types into the editor; no direct provider calls.
const cases = [
  [
    "deployment.yaml",
    "apiVersion: apps/v1\nkind: Deployment\nmetadata: {name: api}\n---\n",
    "apiVer",
    "apiVersion",
  ],
  ["service.yaml", "apiVersion: v1\nkind: Service\nmetadata: {name: payments}\n---\n", "apiVer", "apiVersion"],
  ["replicas.yaml", "apiVersion: v1\nkind: Service\nmetadata: {name: payments}\n---\napiVersion: apps/v1\nkind: ", "Re", "ReplicaSet"],
  ["jobs.yaml", "apiVersion: batch/v1\nkind: ", "Cron", "CronJob"],
  ["storage.yaml", "apiVersion: apps/v1\nkind: StatefulSet\nspec:\n  ", "volumeClaimT", "volumeClaimTemplates"],
  ["policy.yaml", "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nspec:\n  ingress:\n    - from:\n        - ", "namespaceSel", "namespaceSelector"],
  ["endpoint.yaml", "apiVersion: v1\nkind: Service\nspec:\n  type: ", "NodeP", "NodePort"],
  ["hpa.yaml", "apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nspec:\n  behavior:\n    scaleDown:\n      ", "stabilizationW", "stabilizationWindowSeconds"],
  ["svc-compose.yaml", "services:\n  api:\n    deploy:\n      restart_policy:\n        condition: ", "on-fa", "on-failure"],
  ["ci-values.yml", "on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: ", "wr", "write"],
  ["application-prod.properties", "spring.main.banner-mode=", "cons", "console"],
  ["Dockerfile.custom", "FROM alpine AS build\nFROM scratch\nCOPY ", "--from", "--from"],
  ["compose.yaml", "services:\n  api:\n    ", "ima", "image"],
  [
    "kustomization.yaml",
    "apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\n",
    "resou",
    "resources",
  ],
  ["Chart.yaml", "apiVersion: v2\nname: demo\n", "vers", "version"],
  ["helmfile.yaml", "repositories: []\n", "relea", "releases"],
  ["playbook.yml", "- hosts: all\n  ", "task", "tasks"],
  [
    "task.yml",
    "- ansible.builtin.debug: {}\n- ",
    "ansible.builtin.deb",
    "ansible.builtin.debug",
  ],
  ["workflow.yml", "on: push\njobs: {}\n", "permiss", "permissions"],
  [".gitlab-ci.yml", "stages: [build]\n", "variab", "variables"],
  ["prometheus.yaml", "global: {}\n", "scrape_con", "scrape_configs"],
  ["unit.rules.yaml", "groups:\n  - name: test\n    ", "rul", "rules"],
  [
    "rules-test.yaml",
    "rule_files: []\ntests: []\n",
    "evaluation_int",
    "evaluation_interval",
  ],
  [
    "operator.yaml",
    "apiVersion: monitoring.coreos.com/v1\nkind: PrometheusRule\nspec:\n  ",
    "grou",
    "groups",
  ],
  [
    "monitor.yaml",
    "apiVersion: monitoring.coreos.com/v1\nkind: ServiceMonitor\nspec:\n  ",
    "endpo",
    "endpoints",
  ],
  ["alertmanager.yml", "route: {}\n", "receiv", "receivers"],
  ["datasources.yaml", "datasources: []\n", "apiVer", "apiVersion"],
  ["dashboards.yaml", "providers: []\n", "apiVer", "apiVersion"],
  ["loki.yaml", "auth_enabled: false\n", "schema_con", "schema_config"],
  ["elasticsearch.yml", "cluster.name: test\n", "network.h", "network.host"],
  ["kibana.yml", "server.name: dev\n", "server.po", "server.port"],
  [
    "logstash.yml",
    "pipeline.workers: 1\n",
    "pipeline.batch.s",
    "pipeline.batch.size",
  ],
  ["pipelines.yml", "- pipeline.id: test\n  ", "path.con", "path.config"],
  [
    "application.yaml",
    "apiVersion: argoproj.io/v1alpha1\nkind: Application\nspec:\n  ",
    "destin",
    "destination",
  ],
  [
    "appset.yaml",
    "apiVersion: argoproj.io/v1alpha1\nkind: ApplicationSet\nspec:\n  ",
    "generat",
    "generators",
  ],
  [
    "appproject.yaml",
    "apiVersion: argoproj.io/v1alpha1\nkind: AppProject\nspec:\n  ",
    "sourceRep",
    "sourceRepos",
  ],
  [".clang-format", "BasedOnStyle: LLVM\n", "IndentW", "IndentWidth"],
  ["Dockerfile", "FROM alpine\n", "WOR", "WORKDIR"],
  ["Jenkinsfile", "pipeline {\n  ", "stag", "stages"],
  ["pipeline.conf", "input {}\n", "filt", "filter"],
  ["beats.conf", "input {\n  beats {\n    ", "po", "port"],
  ["envoy.yaml", "static_resources:\n  ", "liste", "listeners"],
  ["listener.yml", "static_resources:\n  listeners:\n    - name: public\n      address:\n        ", "socket_ad", "socket_address"],
  ["agent.alloy", "// monitoring\n", "prometheus.sc", "prometheus.scrape"],
  ["script.sh", "#!/bin/bash\n", "prin", "printf"],
  ["_helpers.tpl", "{{ .Release.Name }}\n{{ ", "incl", "include"],
  ["sample.c", "#include <stdio.h>\nint main(void){\n  ", "print", "printf"],
  ["sample.cpp", "#include <vector>\nvoid f(){ std::", "vec", "vector"],
  ["sample.py", "greeting = 'hello'\ngreeting.", "upper", "upper"],
  ["Sample.java", "class Sample { void f(){ System.out.", "printl", "println"],
  [
    "Sample.cs",
    "class Sample { void F(){ System.Console.",
    "WriteL",
    "WriteLine",
  ],
  [
    "sample.go",
    'package main\nimport "fmt"\nfunc main(){ fmt.',
    "Printl",
    "Println",
  ],
  ["sample.lua", "local word = string.", "uppe", "upper"],
  [
    "CMakeLists.txt",
    "cmake_minimum_required(VERSION 3.20)\n",
    "add_exec",
    "add_executable",
  ],
  ["Makefile", "all:\n\t", "$(CUR", "CURDIR"],
  ["pom.xml", "<project>\n  <", "dependenc", "dependencies"],
  ["build.gradle", "plugins {}\n", "dependenc", "dependencies"],
  ["build.gradle.kts", "plugins {}\n", "dependenc", "dependencies"],
  [
    "application.properties",
    "spring.application.name=demo\n",
    "server.po",
    "server.port",
  ],
  ["go.mod", "module example.org/demo\n", "requ", "require"],
  ["Demo.csproj", "<Project>\n  <", "ItemGro", "ItemGroup"],
  [
    "app.py",
    "from fastapi import FastAPI\napp = FastAPI()\n@app.",
    "ge",
    "get",
  ],
  [
    "Web.cs",
    "using Microsoft.AspNetCore.Builder;\nvar app = WebApplication.CreateBuilder(args).Build();\napp.",
    "MapG",
    "MapGet",
  ],
  [
    "Http.java",
    "import org.springframework.web.bind.annotation.*;\n@RestController\nclass Http {\n  @",
    "GetM",
    "GetMapping",
  ],
  [
    "http.go",
    'package main\nimport "net/http"\nfunc main(){ http.',
    "HandleF",
    "HandleFunc",
  ],
  ["web.js", "const title = 'hello';\ntitle.", "toUpperC", "toUpperCase"],
  ["styles.css", ".panel {\n  ", "backgroun", "background"],
  ["index.html", "<!doctype html>\n<", "secti", "section"],
  ["script.ps1", "Get-Location\n", "Get-ChildI", "Get-ChildItem"],
  ["script.cmd", "@echo off\n", "setlo", "setlocal"],
  [".editorconfig", "root = true\n[*]\nend_of_line = ", "crl", "crlf"],
  ["grafana.ini", "[server]\nprotocol = ", "http", "https"],
  [".clangd", "CompileFlags:\n  ", "Ad", "Add"],
  ["inventory.ini", "[web]\nlocalhost ansible_con", "nec", "ansible_connection"],
  ["action.yml", "name: example\nruns:\n  using: composite\n  steps:\n    - ", "ru", "run"],
  ["local-schema.json", '{"$schema":"./service.schema.json","service":{"mode":"', "sa", "safe"],
  ["client.jsx", "const name = 'review';\nname.", "toUpperC", "toUpperCase"],
  ["client.tsx", "const name: string = 'review';\nname.", "toUpperC", "toUpperCase"],
  [".clang-tidy", "---\n", "WarningsAsErr", "WarningsAsErrors"],
  [
    "web.ts",
    "const title: string = 'hello';\ntitle.",
    "toUpperC",
    "toUpperCase",
  ],
];

test("typing opens matching completions in imported language and infrastructure files", async () => {
  test.setTimeout(600000);
  const base = path.join(process.cwd(), ".sreda", "typing-" + Date.now()),
    project = path.join(base, "project");
  await fs.mkdir(project, { recursive: true });
  for (const [name, content] of cases)
    await fs.writeFile(path.join(project, name), content);
  await fs.writeFile(path.join(project, "service.schema.json"), JSON.stringify({
    type: "object", properties: { service: { type: "object", properties: { mode: { enum: ["safe", "fast"] } } } },
  }));
  const exe = process.env.SREDA_PACKAGED_EXE,
    app = await electron.launch({
      executablePath: exe,
      args: exe ? [] : [process.env.SREDA_TEST_APP ?? "."],
      env: {
        ...terminalTestEnvironment(),
        SREDA_WORKSPACE: project,
        SREDA_USER_DATA: path.join(base, "settings"),
      },
    });
  try {
    const page = await app.firstWindow();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const failures: string[] = [];
    for (const [name, , prefix, wanted] of cases) {
      await page.locator(".tree-item").getByText(name, { exact: true }).click();
      await expect(page.locator(".editor-tab.selected")).toContainText(name);
      await expect(
        page.locator(`.monaco-editor[data-uri$="/${name}"]`),
      ).toBeVisible();
      await editor.focus();
      await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
      await page.keyboard.type(prefix, { delay: 30 });
      const labels = page.locator(
        ".suggest-widget.visible .monaco-list-row .label-name",
      );
      try {
        await expect
          .poll(
            async () =>
              (await labels.allTextContents()).some(
                (s) =>
                  s.trim() === wanted ||
                  s.trim().startsWith(wanted + "(") ||
                  s.trim().startsWith(wanted + " "),
              ),
            { timeout: 3200 },
          )
          .toBe(true);
      } catch {
        failures.push(
          name +
            ": " +
            wanted +
            "; shown: " +
            (await labels.allTextContents()).slice(0, 6).join(", ") +
            "; line: " +
            (await page.locator(".view-lines .view-line").last().innerText()),
        );
      }
      if (name === "replicas.yaml") {
        await page.keyboard.press("Escape");
        await page.keyboard.press("Control+Space");
        await expect(labels.filter({ hasText: /^ReplicaSet$/ })).toBeVisible();
        await expect(labels.filter({ hasText: /^ResourceQuota$/ })).toHaveCount(0);
        await page.keyboard.press("Enter");
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async () => (await fs.readFile(path.join(project, name), "utf8")).trimEnd().split(/\r?\n/).at(-1)).toBe("kind: ReplicaSet");
      }
      if ((name === "deployment.yaml" || name === "service.yaml") && !failures.length) {
        await page.keyboard.press("Enter");
        await expect(
          page.locator(".view-lines .view-line").last(),
        ).toContainText("apiVersion:");
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async () => (await fs.readFile(path.join(project,name),"utf8")).trimEnd().split(/\r?\n/).at(-1)).toMatch(/^apiVersion:/);
      }
      await page.keyboard.press("Escape");
      console.log(
        name + ": " + (failures.at(-1)?.startsWith(name + ":") ? "FAIL" : "OK"),
      );
    }
    expect(failures).toEqual([]);
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
});
