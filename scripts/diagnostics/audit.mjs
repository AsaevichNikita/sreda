import fs from "node:fs/promises";
import path from "node:path";
import {isDeepStrictEqual} from "node:util";
import ansibleCases from "./ansible-cases.json" with {type:"json"};
import ansibleInputs from "./ansible-inputs.json" with {type:"json"};
import { createHash } from "node:crypto";
import { junitFingerprint } from "./junit-fingerprint.mjs";
import { newVerifiedCauses } from "./stage-progress.mjs";
import { ninjaEvidence } from "./ninja-evidence.mjs";
import { shellSyntaxEvidence } from "./shell-syntax-evidence.mjs";
import { cppCallEvidence } from "./cpp-call-evidence.mjs";
import { cppHeaderEvidence } from "./cpp-header-evidence.mjs";
import { cppBindingEvidence } from "./cpp-binding-evidence.mjs";
import { cppSpecialMemberEvidence } from "./cpp-special-member-evidence.mjs";
import { cppConstantEvidence } from "./cpp-constant-evidence.mjs";
import { cppConceptEvidence } from "./cpp-concept-evidence.mjs";
import { cppCoroutineEvidence } from "./cpp-coroutine-evidence.mjs";
import { msvcLinkerEvidence } from "./msvc-link-evidence.mjs";
import { cppCastEvidence } from "./cpp-cast-evidence.mjs";
import { cDeclarationEvidence } from "./c-declaration-evidence.mjs";
import { cppOwnerEvidence } from "./cpp-owner-evidence.mjs";
import { stdioEvidence } from "./stdio-evidence.mjs";
import { tidyExampleEvidence } from "./tidy-example-evidence.mjs";
import { tidyLibraryEvidence } from "./tidy-library-evidence.mjs";
import { tidyContainerEvidence } from "./tidy-container-evidence.mjs";
import { clangFlowEvidence } from "./clang-flow-evidence.mjs";
import { workloadEvidence } from "./kubernetes-workload-evidence.mjs";
import { elfScriptEvidence } from "./elf-script-evidence.mjs";
import { composeMountEvidence } from "./compose-mount-evidence.mjs";
import {kustomizeEvidence} from "./kustomize-evidence.mjs";
import {ansiblePlatformEvidence} from "./ansible-platform-evidence.mjs";
import {ansibleCollectionEvidence} from "./ansible-collection-evidence.mjs";
import {ansibleNestedEvidence} from "./ansible-nested-evidence.mjs";
import {ansibleContainerEvidence} from "./ansible-container-evidence.mjs";
import {jenkinsDirectiveEvidence} from "./jenkins-directive-evidence.mjs";
import {logstashEvidence} from "./logstash-evidence.mjs";
import {lokiEvidence} from "./loki-evidence.mjs";
import {alloyEvidence} from "./alloy-evidence.mjs";
import {gitLabPipelineEvidence} from "./gitlab-pipeline-evidence.mjs";
import {hadolintEvidence} from "./hadolint-evidence.mjs";
import {shellPortabilityEvidence} from "./shell-portability-evidence.mjs";
import {shellCommandEvidence} from "./shell-command-evidence.mjs";
import {monitorEvidence} from "./monitor-evidence.mjs";
import {operatorEvidence} from "./operator-evidence.mjs";
import {promTestEvidence} from "./prometheus-test-evidence.mjs";
import {promConfigEvidence} from "./prometheus-config-evidence.mjs";
import {prometheusEvidence} from "./prometheus-rules-evidence.mjs";
import {workflowEvidence} from "./actions-workflow-evidence.mjs";
import {helmChartEvidence} from "./helm-chart-evidence.mjs";
import { cmakeImportEvidence, probeSuite, genexSuite, installSuite } from "./cmake-import-evidence.mjs";
import { composeServiceEvidence } from "./compose-service-evidence.mjs";
import { cppChronoEvidence } from "./cpp-chrono-evidence.mjs";
import { cppOptionalVariantEvidence } from "./cpp-optional-variant-evidence.mjs";
import { cppRuntimeEvidence } from "./cpp-runtime-evidence.mjs";
import { cmakeFindEvidence } from "./cmake-find-evidence.mjs";
import { classInputs } from "./cpp-class-inputs.mjs";
import templateFiles from "./cpp-template-inputs.json" with { type: "json" };
import templateCases from "./cpp-template-cases.json" with { type: "json" };
import templateExamples from "../../src/shared/cpp-template-examples.json" with { type: "json" };
import flowCases from "./c-flow-cases.json" with { type: "json" };
import flowExamples from "../../src/shared/c-flow-examples.json" with { type: "json" };
import flowFiles from "./c-flow-inputs.json" with { type: "json" };
import arrayCases from "./c-array-cases.json" with { type: "json" };
import arrayExamples from "../../src/shared/c-array-examples.json" with { type: "json" };
import arrayFiles from "./c-array-inputs.json" with { type: "json" };
import makeFiles from "./make-inputs.json" with { type:"json" };
import makeCases from "./make-cases.json" with { type:"json" };
import makeRules from "../../src/shared/make-rules.json" with { type:"json" };
import linkFiles from "./link-proof-inputs.json" with { type: "json" };
import headerFiles from "./preprocessor-inputs.json" with { type: "json" };
import headerExamples from "../../src/shared/preprocessor-examples.json" with { type: "json" };
import configureFiles from "./cmake-configure-inputs.json" with { type: "json" };
import configureCases from "./cmake-configure-cases.json" with { type: "json" };
import configureRules from "../../src/shared/cmake-configure-rules.json" with { type: "json" };

const stageMinimum = 3500, stageUpper = 5500;
const groups = [
  ["Языки", ["C", "C++", "Java", "C#", "Python", "Go", "Lua", "Bash", "YAML"]],
  [
    "Фреймворки и библиотеки",
    [
      "FastAPI",
      "Pydantic",
      "Uvicorn",
      "Spring Boot",
      "Spring MVC",
      "JUnit Jupiter",
      "ASP.NET Core",
      "Go net/http",
    ],
  ],
  [
    "Инфраструктура",
    [
      "Dockerfile",
      "Docker Compose",
      "Kubernetes",
      "Helm",
      "Helmfile",
      "Ansible",
      "Argo CD",
      "Elasticsearch",
      "Logstash",
      "Kibana",
      "Prometheus",
      "Alertmanager",
      "Grafana",
      "GitHub Actions",
      "GitLab CI",
      "Jenkins Pipeline",
    ],
  ],
  [
    "Сборка и управление пакетами",
    [
      "CMake",
      "Make",
      "Ninja",
      "Maven",
      "Gradle",
      "MSBuild",
      ".NET SDK",
      "NuGet",
      "pip",
      "Go modules",
      "Git",
    ],
  ],
  [
    "Компиляторы, серверы и форматирование",
    [
      "Clang",
      "clangd",
      "clang-tidy",
      "clang-format",
      "javac",
      "JDT LS",
      "Roslyn",
      ".NET analyzers",
      ".NET trimming",
      "csharp-ls",
      "Pyright",
      "Ruff",
      "go/types",
      "gopls",
      "gofmt",
      "LuaLS",
      "StyLua",
      "ShellCheck",
      "shfmt",
      "Bash Language Server",
      "YAML Language Server",
      "Dockerfile Language Server",
      "Helm LS",
    ],
  ],
  [
    "Отладчики",
    [
      "LLDB DAP",
      "CodeLLDB",
      "debugpy",
      "Delve",
      "Java Debug",
      "netcoredbg",
      "Lua Debug",
    ],
  ],
];
const catalogs = {
  Clang: "clang",
  "clang-tidy": "clang-tidy",
  "clang-format": "clang-format",
  "JDT LS": "jdt",
  Roslyn: "roslyn",
  ".NET analyzers": "dotnet-analyzers",
  ".NET trimming": "dotnet-trim",
  ".NET SDK": "dotnet-sdk",
  MSBuild: "msbuild",
  NuGet: "nuget",
  Pyright: "pyright",
  Ruff: "ruff",
  "go/types": "go-types",
  LuaLS: "luals",
  ShellCheck: "shellcheck",
  CMake: "cmake",
  Pydantic: "pydantic",
  "ASP.NET Core": "aspnet-analyzers",
};
const counts = new Map();
const entries = new Map();
for (const [scope, provider] of Object.entries(catalogs)) {
  const catalog = JSON.parse(
    await fs.readFile(
      path.join("resources", "diagnostics", provider + ".json"),
      "utf8",
    ),
  );
  entries.set(scope, catalog);
}
async function receipt(name) {
  try {
    return JSON.parse(
      await fs.readFile(
        path.join(".sreda", "diagnostic-audit", name + ".json"),
        "utf8",
      ),
    );
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
}
const kube = await receipt("kubernetes");
const kubeSignatures = new Set();
if (
  kube &&
  createHash("sha256")
    .update(await fs.readFile("resources/schemas/kubernetes.json"))
    .digest("hex") === kube.schemaSha256
) {
  for (const [,signature] of kube.verified) kubeSignatures.add(signature);
  counts.set("Kubernetes", kubeSignatures.size);
}
const ruff = await receipt("ruff");
const jenkins = await receipt("jenkins");
const jenkinsIds = new Set();
if (jenkins?.revision === "6e7193cec599b402ee79ee9afc5b8a417eb43967") {
  const files = ["src/main/jenkins.ts","src/main/jenkins-directives.ts","src/main/local-diagnostics.ts","src/shared/jenkins-rules.ts","resources/parsers/tree-sitter-groovy.wasm"];
  const current = await Promise.all(files.map(async file => jenkins.inputs[file] === createHash("sha256").update(await fs.readFile(file)).digest("hex")));
  if (current.every(Boolean)) {
    for (const [code,proof] of Object.entries(jenkins.verified)) {
      if (proof.before !== proof.after && proof.documentation.startsWith("https://www.jenkins.io/doc/book/pipeline/syntax/#")) jenkinsIds.add(code);
    }
    counts.set("Jenkins Pipeline",jenkinsIds.size);
  }
}
if (ruff?.version === "ruff " + entries.get("Ruff").version) {
  const current = entries.get("Ruff").entries;
  counts.set(
    "Ruff",
    Object.entries(ruff.verified).filter(
      ([id, v]) => current[id]?.url === v.url && v.before !== v.after,
    ).length,
  );
}
const pydantic = await receipt("pydantic");
const shellcheck = await receipt("shellcheck");
const shellcheckIds = new Set();
const bashShellChecks = new Set();
if (shellcheck?.revision === entries.get("ShellCheck").version) {
  const current = entries.get("ShellCheck").entries;
  const confirmed = Object.entries(shellcheck.verified).filter(([code,v]) => {
    const editor = shellcheck.editor?.[code];
    return current[code]?.url === v.url && v.before !== v.after && (editor?.nativeFix || editor?.explained);
  });
  counts.set("ShellCheck",confirmed.length);
  for (const [code] of confirmed) shellcheckIds.add(code);
  for (const [code] of confirmed) if (shellcheck.editor[code].dialect === "bash") bashShellChecks.add("shellcheck/" + code);
}
const configs = await receipt("configs"),
  configCounts = new Map();
for (const [profile, proof] of Object.entries(configs ?? {})) {
  if (
    !/^[a-z0-9-]+$/.test(profile) ||
    proof.sha256 !==
      createHash("sha256")
        .update(await fs.readFile("resources/schemas/" + profile + ".json"))
        .digest("hex")
  )
    continue;
  const checks = configCounts.get(proof.scope) ?? new Set();
  for (const signature of Object.values(proof.verified)) checks.add(signature);
  configCounts.set(proof.scope, checks);
}
for (const [scope, checks] of configCounts) counts.set(scope, checks.size);
const editors = await receipt("editors");
const servers = {
  C: "clangd",
  "C++": "clangd",
  Go: "gopls",
  "C#": "csharp-ls",
  Java: "JDT LS",
  Lua: "LuaLS",
  Python: "Pyright",
  Bash: "Bash Language Server",
  Dockerfile: "Dockerfile Language Server",
  YAML: "YAML Language Server",
};
const serverCases = new Map();
for (const [scope, proof] of Object.entries(editors ?? {})) {
  if (scope === "Lua" || scope === "Lua (opt-in)") continue; // Verify native LuaLS buffers below.
  // Each suite de-duplicates by the tool's diagnostic, independently within that language.
  counts.set(scope, Object.keys(proof.verified).length);
  const server = servers[scope];
  if (!server) continue;
  const checks = serverCases.get(server) ?? new Set();
  for (const code of Object.keys(proof.verified)) checks.add(code);
  serverCases.set(server, checks);
}
for (const [name, checks] of serverCases) counts.set(name, checks.size);
counts.set("Bash",new Set([...Object.keys(editors?.Bash?.verified ?? {}),...bashShellChecks]).size);
const [clangWarnings, tidy, fixits] = await Promise.all(
  ["clang-warnings", "clang-tidy", "clang-fixits"].map(receipt),
);
const inClangd = new Set(serverCases.get("clangd") ?? []),
  nativeClang = new Set(),
  inTidy = new Set();
const paired = (p) =>
  /^[0-9a-f]{64}$/.test(p.before) &&
  /^[0-9a-f]{64}$/.test(p.after) &&
  p.before !== p.after;
const modelChecks=new Set();
const modelAudit=await receipt("pydantic-models");
const pydanticCatalog=entries.get("Pydantic");
const pydanticSha=createHash("sha256").update(await fs.readFile("src/shared/pydantic-help.ts")).digest("hex");
const coreChecks=new Set();
if(pydantic?.version==="2.14.4" && pydantic.core==="2.50.5" && pydantic.guidanceSha===pydanticSha &&
 pydantic.fixtureSha===createHash("sha256").update(await fs.readFile("scripts/diagnostics/check-pydantic.ts")).digest("hex")){
  for(const [code,pair] of Object.entries(pydantic.verified)){
    if(paired(pair) && pydanticCatalog.entries[code]?.url===pair.url)coreChecks.add(code);
  }
}
if(modelAudit?.version==="2.14.4" && modelAudit.core==="2.50.5" && modelAudit.catalogRevision===pydanticCatalog.version &&
  modelAudit.guidanceSha===pydanticSha &&
  modelAudit.usageSha===createHash("sha256").update(await fs.readFile("scripts/diagnostics/pydantic-usage-cases.ts")).digest("hex") &&
  modelAudit.fixtureSha===createHash("sha256").update(await fs.readFile("scripts/diagnostics/check-pydantic-models.ts")).digest("hex")){
  for(const [code,pair] of Object.entries(modelAudit.verified)){
    if(paired(pair) && pydanticCatalog.entries[code]?.url===pair.url)modelChecks.add(code);
  }
}
counts.set("Pydantic",new Set([...modelChecks,...coreChecks]).size);
async function serverChecks(suite, version, sources, officialUrl) {
  const result = await receipt(suite);
  const checks = new Set();
  if (result?.version !== version) return checks;
  const inputs = [...sources, "src/main/diagnostics.ts", "scripts/diagnostics/check-" + suite + ".ts"];
  const current = await Promise.all(inputs.map(async file => result.inputs?.[file] ===
    createHash("sha256").update(await fs.readFile(file)).digest("hex")));
  if (current.every(Boolean)) {
    for (const [code, proof] of Object.entries(result.verified)) {
      if (paired(proof) && officialUrl.test(proof.url)) checks.add(code);
    }
  }
  return checks;
}
const uvicornVersion = "0.54.0";
const uvicornChecks = await serverChecks("uvicorn", uvicornVersion, ["src/shared/uvicorn-diagnostics.ts"],
  /^(?:https:\/\/uvicorn\.dev\/|https:\/\/asgi\.readthedocs\.io\/en\/stable\/specs\/)/);
counts.set("Uvicorn", uvicornChecks.size);
const fastapiChecks = await serverChecks("fastapi", "0.165.0", ["src/shared/fastapi-diagnostics.ts","src/shared/fastapi-prefix-fix.ts"],
  /^https:\/\/fastapi\.tiangolo\.com\/(?:tutorial|advanced)\//);
counts.set("FastAPI", fastapiChecks.size);
const fileSha=async file=>createHash("sha256").update(await fs.readFile(file)).digest("hex");
const classes = await receipt("cpp-classes"), classCodes = new Set(), classEdits = new Set();
const classCatalog = entries.get("Clang");
const classCases = JSON.parse(await fs.readFile(new URL("./cpp-class-cases.json",import.meta.url),"utf8"));
const classUi = await receipt("cpp-classes-ui");
const classUiInputs = ["tests/e2e/cpp-classes.spec.ts", "src/shared/cpp-class-examples.json",
  "scripts/diagnostics/cpp-class-cases.json", "src/renderer/Editor.tsx", "src/renderer/quick-fixes.ts",
  "src/renderer/App.tsx", "src/renderer/DiagnosticExplanation.tsx", "src/main/cpp-class-fix.ts"];
const classUiCurrent = classUi?.version && (await Promise.all(classUiInputs.map(async file =>
  classUi.inputs?.[file] === await fileSha(file)))).every(Boolean);
const classUiCodes = new Set();
if (classes?.revision === classCatalog.version && /clang version 23\.1\.6\b/.test(classes.version) &&
    (await Promise.all(classInputs.map(async file => classes.inputs?.[file] === await fileSha(file)))).every(Boolean)) {
  for (const [id, p] of Object.entries(classes.verified)) {
    const fixture = classCases[id];
    if (!fixture || fixture.code !== p.code || !paired(p) || p.runtime !== 0 ||
        p.url !== classCatalog.entries[p.code]?.url || !p.documentation?.startsWith("https://eel.is/c++draft/")) continue;
    classCodes.add("clang/" + p.code);
    if (classUiCurrent && classUi.checked.includes(id)) {
      classUiCodes.add("clang/" + p.code);
      if (fixture.remove && classUi.keyboard.includes(id) && /^[a-f0-9]{64}$/.test(p.applied) &&
          p.applied !== p.before) classEdits.add(id);
    }
  }
}
const headers = await receipt("preprocessor");
const headerActions = new Set(), headerPairs = new Set(), headerKeyboard = new Set();
async function inputsMatch(result, files) {
  return !!result?.inputs && (await Promise.all(files.map(async file =>
    result.inputs[file] === await fileSha(file)))).every(Boolean);
}
const currentHeaders = headers?.revision === classCatalog.version && await inputsMatch(headers, headerFiles.native);
const flowProofs = new Set(), flowKeyboard = new Set(), flowTotals = new Map();
const arrayProofs = new Set(), arrayKeyboard = new Set(), arrayTotals = new Map();
const templateProofs = new Set(), templateKeyboard = new Set(), templateCodes = new Set();
const [templateNative, templateUi] = await Promise.all([receipt("cpp-templates"), receipt("cpp-templates-ui")]);
if (templateNative?.revision === classCatalog.version && /clang version 23\.1\.6\b/.test(templateNative.version) &&
    templateUi?.version && await inputsMatch(templateNative,templateFiles) && await inputsMatch(templateUi,templateFiles)) {
  for (const [code, samples] of Object.entries(templateExamples)) for (const sample of samples) {
    const fixture = templateCases[sample.id], p = templateNative.verified?.[sample.id];
    if (!fixture || fixture.code !== code || p?.code !== code || p.runtime !== 0 || !paired(p) ||
        !templateUi.checked.includes(sample.id) || p.url !== classCatalog.entries[code]?.url ||
        p.documentation !== "https://eel.is/c++draft/" + sample.section) continue;
    const hashProgram = snippet => createHash("sha256").update(snippet + "\nint main() { return (" + fixture.check + ") ? 0 : 1; }\n").digest("hex");
    if (p.before !== hashProgram(sample.before) || p.after !== hashProgram(sample.after)) continue;
    const key = "cpp-template/" + sample.id;
    templateProofs.add(key);
    templateCodes.add("clang/" + code);
    if (fixture.action && /^[a-f0-9]{64}$/.test(p.applied) && p.applied !== p.before && templateUi.keyboard.includes(sample.id))
      templateKeyboard.add(key);
  }
}
for (const [lang, scope] of [
  ["c", "C"],
  ["cpp", "C++"],
]) {
  const codes = new Set(Object.keys(editors?.[scope]?.verified ?? {}));
  const suites = [
    {name:"c-flow", files:flowFiles, cases:flowCases, proofs:flowProofs, keyboard:flowKeyboard, totals:flowTotals,
      samples:Object.entries(flowExamples).flatMap(([code,group]) => group.filter(s => lang !== "c" || s.cPage).map(s => [s,code]))},
    {name:"c-array", files:arrayFiles, cases:arrayCases, proofs:arrayProofs, keyboard:arrayKeyboard, totals:arrayTotals,
      samples:Object.entries(arrayExamples).filter(([,s])=>s.codes[lang]).map(([id,s])=>[{...s,id},s.codes[lang]])},
  ];
  for (const suite of suites) {
    const [native, ui] = await Promise.all([receipt(suite.name+"-"+lang),receipt(suite.name+"-"+lang+"-ui")]);
    let sampleCount = 0, keyboardCount = 0;
    if (native?.revision === classCatalog.version && /clang version 23\.1\.6\b/.test(native.version) && ui?.version &&
        await inputsMatch(native,suite.files) && await inputsMatch(ui,suite.files)) {
      for (const [sample,code] of suite.samples) {
        const fixture = suite.cases[sample.id], p = native.verified?.[sample.id], c = lang === "c";
        if (!fixture || (fixture.code && fixture.code !== code) || p?.code !== code || !paired(p) || p.runtime !== 0 ||
            !ui.checked.includes(sample.id) || p.url !== classCatalog.entries[code]?.url) continue;
        const documentation = c ? "https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=" + sample.cPage :
          "https://eel.is/c++draft/" + sample.section;
        const check = (c ? fixture.cCheck : fixture.cppCheck) ?? fixture.check;
        const hash = s => createHash("sha256").update(s+"\nint main(void) { return ("+check+") ? 0 : 1; }\n").digest("hex");
        if (p.documentation !== documentation || p.before !== hash(c ? sample.cBefore ?? sample.before : sample.before) ||
            p.after !== hash(c ? sample.cAfter ?? sample.after : sample.after)) continue;
        const key = suite.name+"/"+sample.id;
        suite.proofs.add(key);
        codes.add("clang/"+code);
        inClangd.add("clang/"+code);
        sampleCount++;
        if (fixture.action && ui.keyboard.includes(sample.id) && /^[a-f0-9]{64}$/.test(p.applied) && p.applied !== p.before) {
          suite.keyboard.add(key);
          keyboardCount++;
        }
      }
    }
    suite.totals.set(lang,[sampleCount,keyboardCount]);
  }
  const headerUi = await receipt("preprocessor-ui-" + lang);
  if (currentHeaders && /clang version 23\.1\.6\b/.test(headers.versions?.[lang]) &&
      headerUi?.lang === lang && headerUi.version && await inputsMatch(headerUi, headerFiles.ui)) {
    for (const [code, samples] of Object.entries(headerExamples)) {
      for (const sample of samples) {
        const proof = headers.verified?.[lang]?.[sample.id];
        if (proof?.code !== code || !paired(proof) || proof.runtime !== 0 ||
            proof.before !== createHash("sha256").update(sample.before).digest("hex") ||
            proof.after !== createHash("sha256").update(sample.after).digest("hex") ||
            proof.url !== classCatalog.entries[code]?.url ||
            proof.documentation !== "https://gcc.gnu.org/onlinedocs/cpp/" + sample.manual + ".html" ||
            !headerUi.checked.includes(sample.id)) continue;
        headerPairs.add(sample.id);
        codes.add("clang/" + code);
        inClangd.add("clang/" + code);
        if (proof.before !== proof.applied && /^[a-f0-9]{64}$/.test(proof.applied) && headerUi.keyboard.includes(sample.id)) {
          headerActions.add("clang/" + code);
          headerKeyboard.add(sample.id);
        }
      }
    }
  }
  if (lang === "cpp") for (const code of [...classUiCodes, ...templateCodes]) {
    codes.add(code);
    inClangd.add(code);
  }
  if (clangWarnings?.versions?.[lang]?.includes("clang version 23.1.6")) {
    for (const [code, proof] of Object.entries(clangWarnings.verified[lang])) {
      if (
        !paired(proof) ||
        proof.url !==
          "https://clang.llvm.org/docs/DiagnosticsReference.html#" +
            code.slice(1).toLowerCase()
      )
        continue;
      codes.add("clang/" + code);
      if (proof.editor) inClangd.add("clang/" + code);
    }
  }
  for (const [proofSet, component, provider] of [
    [tidy, "clang-tidy", "clang-tidy"],
    [fixits, "Clang", "clang"],
  ]) {
    const catalog = entries.get(component);
    if (proofSet?.revision !== catalog.version) continue;
    for (const [code, proof] of Object.entries(proofSet.verified[lang])) {
      if (
        !paired(proof) ||
        proof.url !== catalog.entries[code]?.url ||
        !proof.source.startsWith("clang")
      )
        continue;
      codes.add(provider + "/" + code);
      inClangd.add(provider + "/" + code);
    }
  }
  counts.set(scope, codes.size);
  for (const id of codes) {
    if (id.startsWith("clang/")) nativeClang.add(id);
    if (id.startsWith("clang-tidy/")) inTidy.add(id);
  }
}
counts.set("clangd", inClangd.size);
counts.set("Clang", nativeClang.size);
counts.set("clang-tidy", inTidy.size);
const roslyn = await receipt("roslyn");
const analyzers=await receipt("dotnet-analyzers");
const analyzerRules=entries.get(".NET analyzers");
const analyzerChecks=new Set();
const pip = await receipt("pip");
const pipChecks = new Map();
if (pip?.version === "26.1.2") {
  const files = ["scripts/diagnostics/check-pip.ts","scripts/diagnostics/pip-wheels.py","src/main/pip-manifest.ts","src/main/pip-diagnostics.ts",
    "src/main/managed-project.ts","src/main/project.ts","src/shared/pip-help.ts","src/shared/manifest-edit.ts","src/shared/diagnostic-help.ts","src/renderer/quick-fixes.ts","src/renderer/Editor.tsx"];
  const current = await Promise.all(files.map(async file => pip.inputs?.[file] === await fileSha(file)));
  if(current.every(Boolean)) for (const [id,p] of Object.entries(pip.verified ?? {})) {
    if (paired(p) && /^[a-z]+(?:-[a-z]+)*$/.test(id) && /^installed-(?:1|2)\.0$/.test(p.runtime) &&
        /^https:\/\/(?:pip\.pypa\.io|packaging\.python\.org|toml\.io)\//.test(p.url) &&
        /[\\/](?:deps\.in|pyproject\.toml)$/.test(p.file) && p.line >= 2 && p.column >= 1 &&
        ["error","warning"].includes(p.severity) && typeof p.fix==="boolean") pipChecks.set(id,p);
  }
}
counts.set("pip",pipChecks.size);
const goModules = await receipt("go-modules");
const goModuleChecks = new Map();
if (/^go version go1\.27\.4\s/.test(goModules?.version ?? "")) {
  const files = ["scripts/diagnostics/check-go-modules.ts","src/main/go-module-diagnostics.ts","src/main/managed-project.ts",
    "src/main/project.ts","src/main/workspace.ts","src/shared/go-module-help.ts","src/shared/manifest-edit.ts",
    "src/shared/diagnostic-help.ts","src/renderer/quick-fixes.ts","src/renderer/Editor.tsx"];
  const current = await Promise.all(files.map(async name=> goModules.inputs?.[name] === await fileSha(name)));
  if (current.every(Boolean)) for (const [id,p] of Object.entries(goModules.verified ?? {})) {
    if (paired(p) && /^[a-z]+(?:-[a-z]+)*$/.test(id) && p.runtime === "module-ok" &&
        /^https:\/\/go\.dev\/(ref\/mod#|doc\/)/.test(p.url) && ["go.mod","go.work"].includes(p.file) &&
        Number.isInteger(p.line) && p.line >= 1 && p.column >= 1 && typeof p.fix === "boolean") goModuleChecks.set(id,p);
  }
}
counts.set("Go modules",goModuleChecks.size);
const projectBuilds = await receipt("dotnet-projects");
const projectErrors = new Map();
if (projectBuilds?.sdk === "10.0.301") {
  const inputs = ["scripts/diagnostics/check-dotnet-projects.ts", "src/main/project.ts", "src/main/managed-project.ts",
    "src/main/diagnostics.ts","src/main/dotnet-project-diagnostics.ts","src/main/diagnostic-catalog.ts",
    "src/shared/diagnostic-help.ts","src/shared/dotnet-project-help.ts","resources/diagnostics/dotnet-sdk.json","resources/diagnostics/msbuild.json",
    "scripts/diagnostics/nuget-projects.ts","src/shared/nuget-help.ts","resources/diagnostics/nuget.json"];
  const current = await Promise.all(inputs.map(async file => projectBuilds.inputs?.[file] === await fileSha(file)));
  if (current.every(Boolean)) for (const [id, proof] of Object.entries(projectBuilds.verified)) {
    const scope = id.startsWith("NU") ? "NuGet" : id.startsWith("MSB") ? "MSBuild" : ".NET SDK";
    if (entries.get(scope).entries[id]?.url === proof.url && paired(proof) && /^[a-f0-9]{64}$/.test(proof.assembly) &&
        Number.isInteger(proof.line) && proof.line > 0 && Number.isInteger(proof.column) && proof.column > 0 &&
        /\.(?:csproj|props|targets)$/i.test(proof.file) && ["restore","build"].includes(proof.stage) &&
        ["error","warning"].includes(proof.severity)) projectErrors.set(id, {...proof, scope});
  }
}
for (const scope of ["MSBuild", ".NET SDK", "NuGet"]) counts.set(scope,[...projectErrors.values()].filter(p=>p.scope===scope).length);
const luaChecks = new Set(), optedLua = new Set();
for (const scope of ["Lua", "Lua (opt-in)"]) {
  const luaEditor = editors?.[scope]?.native;
  if (luaEditor?.version !== entries.get("LuaLS").version) continue;
  const inputs = ["scripts/diagnostics/check-editors.ts", "scripts/diagnostics/lua-editor-cases.ts", "src/main/language.ts", "src/main/language-spec.ts",
    "src/main/diagnostic-catalog.ts", "src/shared/diagnostic-help.ts", "resources/diagnostics/luals.json"];
  const current = await Promise.all(inputs.map(async file => luaEditor.inputs[file] === await fileSha(file)));
  if (current.every(Boolean)) for (const [code, proof] of Object.entries(luaEditor.pairs)) {
    if (paired(proof) && proof.url === entries.get("LuaLS").entries[code]?.url &&
        Number.isInteger(proof.beforeVersion) && proof.beforeVersion > 0 && proof.afterVersion === proof.beforeVersion + 1 &&
        Number.isInteger(proof.line) && proof.line > 1) {
      if (scope === "Lua (opt-in)" && !luaChecks.has(code)) optedLua.add(code);
      luaChecks.add(code);
    }
  }
}
counts.set("Lua", luaChecks.size);
counts.set("LuaLS", luaChecks.size);
serverCases.set("LuaLS", luaChecks);
const configRequired = await receipt("configs-required");
const requiredByScope = new Map();
const configFixtureSha = await fileSha("scripts/diagnostics/check-configs.ts");
const schemaResolverSha = await fileSha("src/main/schema-diagnostics.ts");
const configProfilesSha = await fileSha("scripts/diagnostics/config-profiles.ts");
const configProbeSha = await fileSha("scripts/diagnostics/yaml-probe.ts");
for (const [profile, run] of Object.entries(configRequired ?? {})) {
  if (!/^[a-z0-9-]+$/.test(profile) || configs?.[profile]?.scope !== run.scope ||
      run.fixtureSha !== configFixtureSha || run.resolverSha !== schemaResolverSha || run.profilesSha !== configProfilesSha || run.probeSha !== configProbeSha ||
      run.sha256 !== await fileSha("resources/schemas/" + profile + ".json")) continue;
  const checks = configCounts.get(run.scope) ?? new Set();
  const required = requiredByScope.get(run.scope) ?? new Set();
  for (const [pointer, signature] of Object.entries(run.verified)) {
    const proof = run.pairs[pointer];
    if (pointer.includes("/required/") && JSON.parse(signature)[0] === "required" &&
        proof && paired(proof) && proof.url?.startsWith("https://")) {
      required.add(signature);
      checks.add(signature);
    }
  }
  requiredByScope.set(run.scope,required);
  configCounts.set(run.scope,checks);
  counts.set(run.scope,checks.size);
}
const formatOptions = await receipt("clang-format-options");
const enumAudit = await receipt("configs-enums"), enumByScope = new Map();
const legacyProofAliases = new Map();
if (enumAudit) {
  const files = ["scripts/diagnostics/check-config-enums.ts","scripts/diagnostics/config-profiles.ts","scripts/diagnostics/yaml-probe.ts",
    "src/main/schema-diagnostics.ts","src/main/yaml-enum-actions.ts","src/main/language.ts","src/shared/diagnostic-help.ts"];
  const current = await Promise.all(files.map(async file=>enumAudit.inputs?.[file]===await fileSha(file)));
  if (current.every(Boolean)) for (const [profile,run] of Object.entries(enumAudit.profiles)) {
    if (!/^[a-z0-9-]+$/.test(profile) || configs?.[profile]?.scope!==run.scope ||
        run.schemaSha!==await fileSha("resources/schemas/"+profile+".json")) continue;
    const checks=configCounts.get(run.scope) ?? new Set(), values=enumByScope.get(run.scope) ?? new Set();
    for (const [code,p] of Object.entries(run.verified)) {
      if (code.endsWith("/enum") && paired(p) && p.url.startsWith("https://") && JSON.parse(p.signature)[0]==="enum") {
        checks.add(p.signature); values.add(p.signature);
      }
    }
    if (profile === "gitlab-ci" && paired(run.delayedJob ?? {})) {
      const job = run.delayedJob, rule = run.verified[job.code];
      if (job.code === "#/definitions/job_template/properties/when/enum" && values.has(rule?.signature) &&
          JSON.stringify(JSON.parse(rule.signature)[2]) === JSON.stringify(job.values)) {
        const fieldId = signature => "schema/GitLab CI/" + createHash("sha256").update(signature).digest("hex");
        legacyProofAliases.set(fieldId(JSON.stringify(["enum","when",["delayed"],""])), fieldId(rule.signature));
      }
    }
    configCounts.set(run.scope,checks); counts.set(run.scope,checks.size); enumByScope.set(run.scope,values);
  }
}
const formatCatalog = entries.get("clang-format");
const confirmedFormatOptions = new Map();
if (formatOptions?.version.includes("clang-format version " + formatCatalog.version) &&
    formatOptions.catalogSha === await fileSha("resources/diagnostics/clang-format.json")) {
  const sources = ["src/main/clang-format-diagnostics.ts", "src/main/format.ts",
    "src/shared/clang-format-fix.ts", "scripts/diagnostics/check-clang-format-options.ts"];
  const current = await Promise.all(sources.map(async name => formatOptions.inputs[name] === await fileSha(name)));
  if (current.every(Boolean)) {
    for (const [name, proof] of Object.entries(formatOptions.verified)) {
      const url = name === "unknown-key" ? "https://clang.llvm.org/docs/ClangFormatStyleOptions.html" : formatCatalog.entries[name]?.url;
      if (url && proof.url === url && paired(proof)) confirmedFormatOptions.set(name, proof);
    }
  }
}
counts.set("clang-format", confirmedFormatOptions.size);
const gofmt = await receipt("gofmt");
const gofmtChecks = new Set(), liveGoSyntax = new Set();
if (gofmt?.version === "go1.27.4" && gofmt.serverVersion === "golang.org/x/tools/gopls v0.24.0") {
  const inputs = ["src/shared/go-syntax.ts","src/shared/go-comma-fix.ts","src/main/gofmt-diagnostics.ts",
    "src/main/format.ts","scripts/diagnostics/check-gofmt.ts","src/main/language.ts","scripts/diagnostics/editor-probe.ts"];
  const current = await Promise.all(inputs.map(async name => gofmt.inputs[name] === await fileSha(name)));
  if (current.every(Boolean)) {
    for (const [id,proof] of Object.entries(gofmt.verified)) {
      if (!paired(proof) || !/^https:\/\/go\.dev\/ref\/spec#[\w-]+$/.test(proof.url)) continue;
      gofmtChecks.add(id);
      if (proof.live) liveGoSyntax.add(id);
    }
  }
}
// The original gopls checks cover type checking. These cases come from the lexer and parser.
counts.set("gofmt", gofmtChecks.size);
counts.set("gopls", (counts.get("gopls") ?? 0) + liveGoSyntax.size);
counts.set("Go", (counts.get("Go") ?? 0) + gofmtChecks.size);
const stylua = await receipt("stylua");
const styluaChecks = new Set(), styluaFixes = new Set();
if (stylua?.version === "stylua 2.6.0" && /^Lua 5\.4\.8\b/.test(stylua.runtime)) {
  const inputs = ["scripts/diagnostics/check-stylua.ts", "src/main/format.ts", "src/main/stylua-diagnostics.ts",
    "src/shared/stylua-syntax.ts", "src/shared/diagnostic-help.ts"];
  const current = await Promise.all(inputs.map(async file => stylua.inputs[file] === await fileSha(file)));
  if (current.every(Boolean)) {
    for (const [id, proof] of Object.entries(stylua.verified)) {
      if (!paired(proof) || !/^[0-9a-f]{64}$/.test(proof.formatted) || typeof proof.explanation !== "string" || !proof.explanation.trim() ||
          !Number.isInteger(proof.line) || proof.line < 1 || !Number.isInteger(proof.column) || proof.column < 1 ||
          !/^https:\/\/www\.lua\.org\/manual\/5\.4\/manual\.html#\d+(?:\.\d+)*$/.test(proof.url)) continue;
      styluaChecks.add(id);
      if (proof.fix) styluaFixes.add(id);
    }
  }
}
counts.set("StyLua", styluaChecks.size);
// LuaLS editor cases are semantic, annotation and style rules. Formatter cases are parser rejections.
counts.set("Lua", (counts.get("Lua") ?? 0) + styluaChecks.size);
if(analyzers?.revision===analyzerRules.version && analyzers.catalogSha===await fileSha("resources/diagnostics/dotnet-analyzers.json") &&
    analyzers.adviceSha===await fileSha("src/shared/dotnet-analyzer-help.ts") && analyzers.fixtureSha===await fileSha("scripts/diagnostics/check-dotnet-analyzers.ts") &&
    paired({before:analyzers.assembly?.[0],after:analyzers.assembly?.[1]}) && paired({before:analyzers.assembly?.[2],after:analyzers.assembly?.[3]})){
  for(const [code,item] of Object.entries(analyzers.verified)){
    if(paired(item) && analyzerRules.entries[code]?.action && analyzerRules.entries[code].url===item.url)analyzerChecks.add(code);
  }
}
counts.set(".NET analyzers",analyzerChecks.size);
const goTypes = entries.get("go/types").entries;
counts.set(
  "go/types",
  [...(serverCases.get("gopls") ?? [])].filter(
    (key) =>
      key.startsWith("compiler/") &&
      Object.hasOwn(goTypes, key.slice("compiler/".length)),
  ).length,
);
const roslynCodes = new Set();
const roslynInputs = ["scripts/diagnostics/check-roslyn.ts", "src/main/diagnostics.ts", "src/main/diagnostic-catalog.ts",
  "src/shared/diagnostic-help.ts", "resources/diagnostics/roslyn.json"];
if (roslyn?.revision === entries.get("Roslyn").version &&
    (await Promise.all(roslynInputs.map(async f=>roslyn.inputs?.[f]===await fileSha(f)))).every(Boolean)) {
  const records = entries.get("Roslyn").entries;
  const compilerCodes = Object.entries(roslyn.verified)
    .filter(
      ([code, proof]) =>
        paired(proof) && records[code]?.url === proof.url &&
        Number.isInteger(proof.line) && proof.line > 0 &&
        Number.isInteger(proof.column) && proof.column > 0 &&
        ["error","warning"].includes(proof.severity),
    )
    .map(([code]) => code);
  const languageCodes = new Set(
    Object.keys(editors?.["C#"]?.verified ?? {}).map((key) =>
      key.split("/").at(-1),
    ),
  );
  for (const code of compilerCodes) { languageCodes.add(code); roslynCodes.add(code); }
  counts.set("Roslyn", compilerCodes.length);
  counts.set("C#", languageCodes.size);
}
const builds = await receipt("builds");
for (const [scope, checks] of Object.entries(builds?.verified ?? {})) {
  counts.set(scope, (counts.get(scope) ?? 0) + new Set(checks).size);
}
const mavenModel = await receipt("maven-model");
const confirmedPom = new Map();
const pomInputs = ["scripts/diagnostics/check-maven-model.ts","src/main/project.ts","src/main/managed-project.ts",
  "src/main/maven-diagnostics.ts","src/shared/maven-model.ts","src/shared/diagnostic-help.ts"];
if (mavenModel?.version==="3.9.11" && (await Promise.all(pomInputs.map(async f=>mavenModel.inputs?.[f]===await fileSha(f)))).every(Boolean)){
  for (const [id,proof] of Object.entries(mavenModel.verified)){
    if(paired(proof) && /^[0-9a-f]{64}$/.test(proof.bytecode) && /^nested[\\/]pom\.xml$/.test(proof.file) &&
       Number.isInteger(proof.line) && proof.line>=1 && Number.isInteger(proof.column) && proof.column>=1 &&
       ["warning","error"].includes(proof.severity) && /^https:\/\/maven\.apache\.org\//.test(proof.url)) confirmedPom.set(id,proof);
  }
  counts.set("Maven",confirmedPom.size);
}
const cmakePolicies = await receipt("cmake-policies");
const checkedPolicies = new Set();
if (cmakePolicies?.version === "cmake version 4.5.1") {
  const files = ["scripts/diagnostics/check-cmake-policies.ts","src/main/diagnostics.ts","src/main/project.ts","src/main/diagnostic-catalog.ts",
    "src/shared/diagnostic-help.ts","src/shared/cmake-policies.ts","resources/diagnostics/cmake.json"];
  const current = await Promise.all(files.map(async file => cmakePolicies.inputs?.[file] === await fileSha(file)));
  if (current.every(Boolean)) {
    for (const [code, proof] of Object.entries(cmakePolicies.verified)) {
      if (paired(proof) && proof.severity === "warning" && proof.url === entries.get("CMake").entries[code]?.url)
        checkedPolicies.add(code);
    }
    counts.set("CMake", (counts.get("CMake") ?? 0) + checkedPolicies.size);
  }
}
const pythonEditor = await receipt("ruff-editor"), pythonRules = new Map();
const aspnetRouting = await receipt("aspnet-routing");
const aspnetIds = new Set(), aspnetDefaults = new Set();
let aspnetRuntime = false;
if (aspnetRouting?.installed?.some(v=>/^10\.0\.\d+$/.test(v))) {
  const files = ["src/main/project.ts","src/main/diagnostics.ts","src/shared/diagnostic-help.ts","scripts/diagnostics/check-aspnet-routing.ts"];
  const current = await Promise.all(files.map(async file=>aspnetRouting.inputs?.[file]===await fileSha(file)));
  const proof = aspnetRouting.verified?.["aspnet-route-ambiguous"];
  if (current.every(Boolean) && proof && paired(proof) && proof.url === "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing" &&
      JSON.stringify(proof.status) === "[500,200,200]") aspnetRuntime = true;
}
const aspnetBuild = await receipt("aspnet-analyzers");
const aspnetCatalog = entries.get("ASP.NET Core");
if (aspnetBuild?.version === aspnetCatalog.version && /^10\.0\./.test(aspnetBuild.sdk)) {
  const files = ["scripts/diagnostics/check-aspnet-analyzers.ts","scripts/diagnostics/aspnet-fixtures.ts","src/main/project.ts",
    "src/main/diagnostics.ts","src/main/diagnostic-catalog.ts","src/shared/diagnostic-help.ts","src/shared/aspnet-analyzer-help.ts",
    "src/shared/aspnet-header-fix.ts","resources/diagnostics/aspnet-analyzers.json"];
  if ((await Promise.all(files.map(async f=>aspnetBuild.inputs?.[f]===await fileSha(f)))).every(Boolean)) {
    for (const [id,proof] of Object.entries(aspnetBuild.verified)) {
      if (!paired(proof) || !aspnetCatalog.entries[id] || proof.url!==aspnetCatalog.entries[id].url ||
          !/^[a-f0-9]{64}$/.test(proof.assembly) || !proof.file || proof.line<1 || proof.column<1 || typeof proof.defaultDetected!=="boolean") continue;
      aspnetIds.add(id);
      if (proof.defaultDetected) aspnetDefaults.add(id);
    }
  }
}
counts.set("ASP.NET Core",aspnetIds.size + Number(aspnetRuntime && !aspnetIds.has("ASP0022")));
if (pythonEditor?.version === ruff?.version && pythonEditor?.version === "ruff " + entries.get("Ruff").version) {
  const files = ["src/main/language.ts","src/main/python-fixes.ts","src/shared/diagnostic-help.ts","src/shared/ruff-help.ts",
    "scripts/diagnostics/editor-probe.ts","scripts/diagnostics/check-ruff-editor.ts","scripts/diagnostics/ruff-examples.ts","resources/diagnostics/ruff.json"];
  const current = await Promise.all(files.map(async name => pythonEditor.inputs?.[name] === await fileSha(name)));
  if (current.every(Boolean)) for (const [id,p] of Object.entries(pythonEditor.verified)) {
    const cli = ruff.verified[id];
    if (paired(p) && cli?.before === p.before && cli.after === p.after && cli.url === p.url && entries.get("Ruff").entries[id]?.url === p.url)
      pythonRules.set(id,p);
  }
}
const defaultPython = await receipt("ruff-editor-defaults");
const defaultPythonRules = Object.entries(defaultPython?.verified ?? {}).filter(([code,p]) =>
  defaultPython.config === "" && defaultPython.version === pythonEditor?.version &&
  defaultPython.defaultRules?.includes(code) && pythonRules.has(code) && paired(p) &&
  p.before === pythonRules.get(code).before && p.after === pythonRules.get(code).after &&
  p.url === pythonRules.get(code).url && Object.entries(pythonEditor.inputs).every(([file,sha])=>defaultPython.inputs[file]===sha));
// Unbound names and other Python errors can be reported by several analyzers.
// Until there is a semantic crosswalk, use the larger proven set as a lower bound.
const pyright = await receipt("pyright-editor");
const pyrightPairs = new Map();
const pyrightCatalog = entries.get("Pyright");
const pyrightExamples = JSON.parse(await fs.readFile("src/shared/pyright-examples.json", "utf8"));
const pyrightAssertions = JSON.parse(await fs.readFile("scripts/diagnostics/pyright-cases.json", "utf8"));
if (pyright?.version === "1.1.414" && pyright.catalogRevision === pyrightCatalog.version && /^Python 3\./.test(pyright.interpreter)) {
  const files = ["scripts/diagnostics/check-pyright.ts", "scripts/diagnostics/pyright-cases.json", "scripts/diagnostics/editor-probe.ts",
    "src/main/language.ts", "src/main/language-spec.ts", "src/main/diagnostic-catalog.ts", "src/main/python-fixes.ts",
    "src/shared/diagnostic-help.ts", "src/shared/diagnostic-example.ts", "src/shared/pyright-examples.json",
    "src/renderer/DiagnosticExplanation.tsx", "src/renderer/App.tsx", "resources/diagnostics/pyright.json"];
  const fresh = await Promise.all(files.map(async file => pyright.inputs?.[file] === await fileSha(file)));
  if (fresh.every(Boolean)) {
    const digest = s => createHash("sha256").update(s).digest("hex");
    for (const [rule, p] of Object.entries(pyright.verified)) {
      const example = pyrightExamples[rule], test = pyrightAssertions[rule];
      if (!example || !test || !["basic", "opt-in"].includes(p.mode)) continue;
      const prefix = p.mode === "basic" ? "" : "# pyright: " + rule + "=warning\n";
      if (p.localized === true && paired(p) && p.url === pyrightCatalog.entries[rule]?.url &&
          digest(prefix + example.before + "\n") === p.before && digest(prefix + example.after + "\n") === p.after &&
          digest(test) === p.runtime && [1,2,3,4].includes(p.severity) && p.line >= 1 && p.column >= 1 &&
          (p.correction === null || typeof p.correction === "string")) pyrightPairs.set(rule, p);
    }
  }
}
const projectPyright = await receipt("pyright-projects");
const pyrightProjectPairs = new Map();
const projectSamples = JSON.parse(await fs.readFile("src/shared/pyright-project-examples.json", "utf8"));
if (projectPyright?.version === "1.1.414" && /^Python 3\./.test(projectPyright.interpreter)) {
  const files = ["scripts/diagnostics/check-pyright-projects.ts", "scripts/diagnostics/editor-probe.ts",
    "src/main/managed-project.ts", "src/main/language.ts", "src/main/language-spec.ts", "src/main/diagnostic-catalog.ts",
    "src/shared/languages.ts", "src/shared/diagnostic-help.ts", "src/shared/diagnostic-example.ts", "src/shared/pyright-project-examples.json",
    "src/renderer/DiagnosticExplanation.tsx", "src/renderer/App.tsx", "resources/diagnostics/pyright.json"];
  const fresh = await Promise.all(files.map(async file => projectPyright.inputs?.[file] === await fileSha(file)));
  if (fresh.every(Boolean)) for (const [rule,p] of Object.entries(projectPyright.verified)) {
    const sample = projectSamples[rule];
    if (sample && !pyrightPairs.has(rule) && paired(p) && p.localized === true &&
        p.url === pyrightCatalog.entries[rule]?.url && ["basic","file","project"].includes(p.mode) &&
        p.file === sample.file && p.afterFile === (sample.afterFile ?? sample.file) && p.line >= 1 && p.column >= 1 &&
        p.before === createHash("sha256").update(sample.before).digest("hex") && p.after === createHash("sha256").update(sample.after).digest("hex") &&
        /^[0-9a-f]{64}$/.test(p.runtime)) pyrightProjectPairs.set(rule,p);
  }
}
const pyrightIds = new Set([...(serverCases.get("Pyright") ?? []),
  ...[...pyrightPairs.keys(),...pyrightProjectPairs.keys()].map(id => "Pyright/" + id)]);
counts.set("Pyright", pyrightIds.size);
const otherPythonChecks = Math.max(counts.get("Python") ?? 0, pyrightIds.size);
counts.set("Python",Math.max(otherPythonChecks,pythonRules.size));
const spring = await receipt("spring");
const junitChecks = new Set();
for(const suite of ["junit","junit-engine"]){
  const result=await receipt(suite);
  if(!result || result.fingerprint!==await junitFingerprint(suite)) continue;
  const routes=["maven-5.11.4","gradle-5.11.4","maven-6.1.3","gradle-6.1.3"];
  for(const [code,item] of Object.entries(result.verified[routes[0]]??{})){
    if(paired(item) && item.url.startsWith("https://docs.junit.org/6.1.3/") && routes.every(route=>{
      const other=result.verified[route]?.[code];
      return other?.before===item.before && other.after===item.after && other.url===item.url;
    }))junitChecks.add(code);
  }
}
counts.set("JUnit Jupiter",junitChecks.size);
const springProperties = await receipt("spring-properties");
const springCatalogFile = await fs.readFile("resources/diagnostics/spring-boot.json");
const springCatalog = JSON.parse(springCatalogFile);
const springFields = new Set();
const springContracts = new Set();
let springDefaultFixes = 0;
if (springProperties?.version === springCatalog.version &&
    springProperties.catalogSha256 === createHash("sha256").update(springCatalogFile).digest("hex")) {
  for (const [key,proof] of Object.entries(springProperties.verified)) {
    const entry = springCatalog.entries[key];
    if (paired(proof) && entry?.url === proof.url && entry.propertyType === proof.type && proof.owner.startsWith("org.springframework.boot.")) {
      const prefix = Object.keys(springCatalog.bindingGroups).filter(p=>springCatalog.bindingGroups[p]===proof.owner && key.startsWith(p+".")).sort((a,b)=>b.length-a.length)[0];
      if (!prefix) continue;
      const contract=proof.owner+"#"+key.slice(prefix.length+1);
      if(springContracts.has(contract)) continue;
      springContracts.add(contract);
      springFields.add(key);
      if(entry.propertyDefault !== undefined && proof.defaultFix === createHash("sha256").update(key+"="+entry.propertyDefault+"\n").digest("hex")) springDefaultFixes++;
    }
  }
}
const springCaseCodes = scope => spring?.version === springCatalog.version
  ? Object.entries(spring.verified[scope] ?? {}).filter(([,p]) => paired(p) && p.url.startsWith("https://docs.spring.io/")).map(([code])=>code)
  : [];
const springCases = scope => springCaseCodes(scope).length;
counts.set("Spring Boot",springCaseCodes("Spring Boot").filter(code=>!springFields.size || code!=="property-binding").length + springFields.size);
counts.set("Spring MVC",springCases("Spring MVC"));
const javac = await receipt("javac");
const javacChecks = new Set();
const javaChecks = new Set(Object.keys(editors?.Java?.verified ?? {}));
const lintManual = "https://docs.oracle.com/en/java/javase/21/docs/specs/man/javac.html#examples-of-using-xlint-keys";
const javaErrorAliases = new Map([
  ["unreachable", ["Java/536871073","https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.22"]],
  ["java-symbol", ["Java/16777218","https://docs.oracle.com/javase/tutorial/java/package/usepkgs.html"]],
  ["java-definite-assignment", ["Java/536870963","https://docs.oracle.com/javase/specs/jls/se21/html/jls-16.html"]],
]);
if (/^javac 21\./.test(javac?.version ?? "") && javac.guidanceSha ===
    createHash("sha256").update(await fs.readFile("src/shared/javac-warnings.ts")).digest("hex")) {
  for (const [key, proof] of Object.entries(javac.verified)) {
    if (!paired(proof)) continue;
    if (proof.severity === "warning" && proof.url === lintManual) {
      javaChecks.add("javac/" + key);
    } else {
      const alias = javaErrorAliases.get(key);
      if (proof.severity !== "error" || !alias || proof.url !== alias[1]) continue;
      javaChecks.add(alias[0]);
    }
    javacChecks.add(key);
  }
  counts.set("Java",javaChecks.size);
  counts.set("javac",javacChecks.size);
}
const jdtSemantics = await receipt("java-semantics");
const jdtChecks = new Map();
const jdtCatalog = entries.get("JDT LS");
if (jdtSemantics?.version === jdtCatalog.version && /^[0-9a-f]{64}$/.test(jdtSemantics.compilerSha) && /^javac 21\./.test(jdtSemantics.javacVersion)) {
  const files=["scripts/diagnostics/check-java-semantics.ts","scripts/diagnostics/java-semantic-cases.json","src/main/language.ts",
    "src/main/language-spec.ts","src/main/diagnostic-catalog.ts","src/shared/diagnostic-help.ts","src/shared/java-semantic-help.ts",
    "resources/diagnostics/jdt.json","src/renderer/quick-fixes.ts","src/renderer/App.tsx"];
  const fresh=await Promise.all(files.map(async file=>jdtSemantics.inputs?.[file]===await fileSha(file)));
  if(fresh.every(Boolean)) for(const [code,p] of Object.entries(jdtSemantics.verified ?? {})) {
    if(!paired(p) || p.line!==3 || !/^[0-9a-f]{64}$/.test(p.bytecode) ||
      p.source!==jdtCatalog.entries[code]?.url || !/^https:\/\/docs\.oracle\.com\/javase\/specs\/jls\/se21\/html\/jls-\d+\.html#jls-\d/.test(p.url) ||
      (p.fix!==null && typeof p.fix!=="string"))continue;
    jdtChecks.set(code,p); javaChecks.add("Java/"+code);
  }
}
counts.set("Java",javaChecks.size);
counts.set("JDT LS",new Set([...(serverCases.get("JDT LS") ?? []),...Array.from(jdtChecks.keys(),code=>"Java/"+code)]).size);
// Use native rule identities for the new goal. Language and server totals can overlap.
const stageProofs = new Set();
for (const key of [...templateProofs,...flowProofs,...arrayProofs]) stageProofs.add(key);
const configureExamples = new Set(), configureKeyboard = new Set(), configureCodes = new Set(), configureEditProofs = new Set();
const [configure, configureUi] = await Promise.all([receipt("cmake-configure"),receipt("cmake-configure-ui")]);
if (configure?.version === "cmake version 4.5.1" && configureUi?.version &&
    await inputsMatch(configure, configureFiles) && await inputsMatch(configureUi, configureFiles)) {
  for (const [id, fixture] of Object.entries(configureCases)) {
    const proof = configure.verified?.[id];
    if (!proof || !paired(proof) || proof.code !== fixture.code || proof.documentation !== configureRules[fixture.code]?.url ||
        proof.location !== "CMakeLists.txt:" + fixture.line || proof.runtime !== "target-42" || !configureUi.checked.includes(id)) continue;
    const key = "cmake-configure/" + fixture.code;
    configureCodes.add(key);
    stageProofs.add(key);
    configureExamples.add(id);
    if (fixture.replacement && proof.applied === proof.after && configureUi.keyboard.includes(id)) {
      configureEditProofs.add(key);
      configureKeyboard.add(id);
    }
  }
}
const [linkBuild,linkUi] = await Promise.all([receipt("link-projects"),receipt("link-projects-ui")]);
const linkCodes = new Set(), linkedExamples = new Set(), linkedRepairs = new Set();
if (linkBuild?.version && linkUi?.version && (await Promise.all(linkFiles.map(async file => {
  const digest = await fileSha(file);
  return linkBuild.inputs?.[file] === digest && linkUi.inputs?.[file] === digest;
}))).every(Boolean)) {
  for (const [id,proof] of Object.entries(linkBuild.verified)) {
    if (!linkUi.checked.includes(id) || !paired(proof) || proof.runtime !== "linked-42" ||
        !proof.documentation?.startsWith("https://")) continue;
    linkedExamples.add(id);
    linkCodes.add(proof.code);
    if (linkUi.keyboard.includes(id) && /^[0-9a-f]{64}$/.test(proof.keyboard))
      linkedRepairs.add("native-linker/" + proof.code);
  }
  counts.set("C++", (counts.get("C++") ?? 0) + linkCodes.size);
}
function registerStageProofs(provider, ids) {
  for (const id of ids) stageProofs.add(provider + "/" + id);
}
for (const id of [...nativeClang, ...inTidy, ...inClangd, ...javaChecks, ...pyrightIds]) stageProofs.add(id);
registerStageProofs("native-linker",linkCodes);
for (const [server, ids] of serverCases) registerStageProofs("editor/" + server, ids);
for (const [scope,ids] of Object.entries(builds?.verified ?? {})) registerStageProofs("build/"+scope, ids);
registerStageProofs("schema/Kubernetes",[...kubeSignatures].map(id => createHash("sha256").update(id).digest("hex")));
for (const [scope, ids] of configCounts) {
  registerStageProofs("schema/" + scope, [...ids].map(id => createHash("sha256").update(id).digest("hex")));
}
for (const [provider, ids] of [
  ["ruff",pythonRules.keys()], ["go-modules",goModuleChecks.keys()], ["pip",pipChecks.keys()],
  ["dotnet-project",projectErrors.keys()], ["roslyn",roslynCodes], ["dotnet-analyzers",analyzerChecks], ["aspnet",aspnetIds],
  ["pydantic",[...modelChecks,...coreChecks]], ["fastapi",fastapiChecks], ["uvicorn",uvicornChecks],
  ["gofmt",gofmtChecks], ["stylua",styluaChecks], ["clang-format",confirmedFormatOptions.keys()],
  ["junit",junitChecks], ["maven",confirmedPom.keys()], ["cmake",checkedPolicies], ["javac",javacChecks],
  ["shellcheck",shellcheckIds], ["jenkins",jenkinsIds], ["luals",luaChecks],
  ["spring-binding",springContracts], ["spring",springCaseCodes("Spring Boot")], ["spring-mvc",springCaseCodes("Spring MVC")],
]) registerStageProofs(provider,ids);
const baseline = JSON.parse(await fs.readFile(new URL("./baseline-0.4.18.json", import.meta.url),"utf8"));
const baselineProofs = baseline.proofs.map(key => legacyProofAliases.get(key) ?? key);
const reviewed = JSON.parse(await fs.readFile(new URL("./stage-causes.json", import.meta.url),"utf8"));
const ansibleProofs=new Set(), ansibleKeys=new Set();
const [ansibleNative,ansibleUi]=await Promise.all([receipt("ansible-native"),receipt("ansible-ui")]);
if(ansibleNative?.version==="2.20.0" && ansibleNative.wheel==="665f9e46401509f1f799b0fc624ce162127765885d61607c5e31a0f77652d7b6" &&
    ansibleUi?.version && await inputsMatch(ansibleNative,ansibleInputs) && await inputsMatch(ansibleUi,ansibleInputs)) {
  for(const [id,pair] of Object.entries(ansibleCases)){
    const p=ansibleNative.verified?.[id];
    if(!p?.errors?.length || !isDeepStrictEqual(pair.before,p.before) || !isDeepStrictEqual(pair.after,p.after) ||
       isDeepStrictEqual(p.before,p.after) || !ansibleUi.checked.includes(id))continue;
    const proof="ansible-core/"+id;
    ansibleProofs.add(proof);
    stageProofs.add(proof);
    if(ansibleUi.keyboard.includes(id))ansibleKeys.add(proof);
  }
}
const addedAnsible=newVerifiedCauses(reviewed,baselineProofs,ansibleProofs);
counts.set("Ansible",(counts.get("Ansible")??0)+addedAnsible.size);
const makeProofs=new Set(), makeKeyboard=new Set();
const [makeNative,makeUi]=await Promise.all([receipt("gnu-make"),receipt("gnu-make-ui")]);
if (makeNative?.version==="GNU Make 4.4.1" && makeUi?.version &&
    await inputsMatch(makeNative,makeFiles) && await inputsMatch(makeUi,makeFiles)) {
  const hash=s=>createHash("sha256").update(s).digest("hex");
  for (const [code,f] of Object.entries(makeCases)) {
    const p=makeNative.verified?.[code], url="https://www.gnu.org/software/make/manual/html_node/"+makeRules[code].section+".html";
    if (!paired(p) || p.before!==hash(f.before) || p.after!==hash(f.after) || p.documentation!==url ||
        p.severity!==(f.warning?"warning":"error") || p.location!==(f.file??"mk/tasks.mk")+":"+f.line ||
        p.output!=="ready" || !makeUi.checked.includes(code)) continue;
    const key="make/"+code;
    makeProofs.add(key); stageProofs.add(key);
    if (f.keyboard && p.applied===p.after && makeUi.keyboard.includes(code)) makeKeyboard.add(key);
  }
}
const makeScoped = newVerifiedCauses(reviewed,["build/Make/make-missing-separator"],makeProofs);
counts.set("Make",(counts.get("Make")??0)+makeScoped.size);
const [ninjaBuild,ninjaUi] = await Promise.all([receipt("ninja-build"),receipt("ninja-ui")]);
const ninja = await ninjaEvidence(ninjaBuild,ninjaUi);
for (const proof of ninja.proofs) stageProofs.add(proof);
counts.set("Ninja",newVerifiedCauses(reviewed,[],ninja.proofs).size);
const [shellNative,shellUi] = await Promise.all([receipt("shell-syntax-native"),receipt("shell-syntax-ui")]);
const shell = await shellSyntaxEvidence(shellNative,shellUi);
for(const proof of shell.proofs) stageProofs.add(proof);
counts.set("ShellCheck",new Set([...shellcheckIds,...[...shell.proofs].map(key=>key.slice("shell-syntax/".length))]).size);
const [callNative,callUi] = await Promise.all([receipt("cpp-calls"),receipt("cpp-calls-ui")]);
const calls = await cppCallEvidence(callNative,callUi);
const callGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],calls.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + callGrowth.size);
for (const proof of calls.proofs) stageProofs.add(proof);
const [headerNative, headerUi] = await Promise.all([receipt("cpp-headers"),receipt("cpp-headers-ui")]);
const declarations = await cppHeaderEvidence(headerNative,headerUi);
const declarationGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],declarations.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + declarationGrowth.size);
for (const proof of declarations.proofs) stageProofs.add(proof);
const arithmetic = await tidyExampleEvidence(receipt);
const tidyGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],arithmetic.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + tidyGrowth.size);
counts.set("clang-tidy",new Set([...inTidy,...arithmetic.proofs]).size);
for (const proof of arithmetic.proofs) stageProofs.add(proof);
const [importNative, importUi] = await Promise.all([receipt("cmake-imports"), receipt("cmake-imports-ui")]);
const cmakeImports = await cmakeImportEvidence(importNative, importUi);
for (const proof of cmakeImports.proofs) {
  stageProofs.add(proof);
  configureCodes.add(proof);
}
for (const proof of cmakeImports.keyboard) configureEditProofs.add(proof);
const [probeNative,probeUi] = await Promise.all([receipt("cmake-probes"),receipt("cmake-probes-ui")]);
const cmakeProbes = await cmakeImportEvidence(probeNative,probeUi,false,probeSuite);
for (const proof of cmakeProbes.proofs) {
  stageProofs.add(proof);
  configureCodes.add(proof);
}
for (const proof of cmakeProbes.keyboard) configureEditProofs.add(proof);
const [findRu,findEn] = await Promise.all([receipt("cmake-find-ru"),receipt("cmake-find-en")]);
const cmakeFind = await cmakeFindEvidence(findRu,findEn);
for (const proof of cmakeFind.proofs) {
  stageProofs.add(proof);
  configureCodes.add(proof);
}
for (const proof of cmakeFind.keyboard) configureEditProofs.add(proof);
const [bindingNative,bindingUi] = await Promise.all([receipt("cpp-bindings"),receipt("cpp-bindings-ui")]);
const bindings = await cppBindingEvidence(bindingNative,bindingUi);
const bindingGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],bindings.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + bindingGrowth.size);
for (const proof of bindings.proofs) stageProofs.add(proof);
const [specialNative,specialUi] = await Promise.all([receipt("cpp-special-members"),receipt("cpp-special-members-ui")]);
const specialMembers = await cppSpecialMemberEvidence(specialNative,specialUi);
const specialGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],specialMembers.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + specialGrowth.size);
for (const proof of specialMembers.proofs) stageProofs.add(proof);
const [constantNative,constantUi] = await Promise.all([receipt("cpp-constants"),receipt("cpp-constants-ui")]);
const constants = await cppConstantEvidence(constantNative,constantUi);
const constantGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],constants.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + constantGrowth.size);
for (const proof of constants.proofs) stageProofs.add(proof);
const [conceptNative,conceptUi] = await Promise.all([receipt("cpp-concepts"),receipt("cpp-concepts-ui")]);
const concepts = await cppConceptEvidence(conceptNative,conceptUi);
const conceptGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],concepts.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + conceptGrowth.size);
for (const proof of concepts.proofs) stageProofs.add(proof);
const formattedIO = await stdioEvidence(receipt);
const formatGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],formattedIO.proofs);
for (const name of ["C","C++"]) counts.set(name,(counts.get(name) ?? 0)+formatGrowth.size);
for (const proof of formattedIO.proofs) stageProofs.add(proof);
const [coroutineNative,coroutineUi] = await Promise.all([receipt("cpp-coroutines"),receipt("cpp-coroutines-ui")]);
const coroutines = await cppCoroutineEvidence(coroutineNative,coroutineUi);
const coroutineGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],coroutines.proofs);
counts.set("C++",(counts.get("C++") ?? 0) + coroutineGrowth.size);
for (const proof of coroutines.proofs) stageProofs.add(proof);
const [msLinkNative,msLinkRu,msLinkEn] = await Promise.all(["msvc-link","msvc-link-ru","msvc-link-en"].map(name=>receipt(name)));
const msLink = await msvcLinkerEvidence(msLinkNative,msLinkRu,msLinkEn);
counts.set("C++",(counts.get("C++") ?? 0) + newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],msLink.proofs).size);
for (const proof of msLink.proofs) stageProofs.add(proof);
const [castNative,castUi,castBuild]=await Promise.all(["cpp-casts","cpp-casts-ui","cpp-casts-build"].map(name=>receipt(name)));
const casts=await cppCastEvidence(castNative,castUi,castBuild);
counts.set("C++",(counts.get("C++") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],casts.proofs).size);
for (const proof of casts.proofs) stageProofs.add(proof);
const [cDeclNative,cDeclUi,cDeclBuild]=await Promise.all(["c-declarations","c-declarations-ui","c-declarations-build"].map(name=>receipt(name)));
const cDecl=await cDeclarationEvidence(cDeclNative,cDeclUi,cDeclBuild);
counts.set("C",(counts.get("C") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],cDecl.proofs).size);
for (const proof of cDecl.proofs) stageProofs.add(proof);
const [ownerNative,ownerUi,ownerBuild]=await Promise.all(["cpp-owners","cpp-owners-ui","cpp-owners-build"].map(name=>receipt(name)));
const owners=await cppOwnerEvidence(ownerNative,ownerUi,ownerBuild);
counts.set("C++",(counts.get("C++") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],owners.proofs).size);
for (const proof of owners.proofs) stageProofs.add(proof);
const [genexNative,genexUi]=await Promise.all([receipt("cmake-genex"),receipt("cmake-genex-ui")]);
const expressions=await cmakeImportEvidence(genexNative,genexUi,false,genexSuite);
for(const proof of expressions.proofs) {stageProofs.add(proof);configureCodes.add(proof);}
for(const proof of expressions.keyboard) configureEditProofs.add(proof);
const [installNative,installUi] = await Promise.all([receipt("cmake-install"),receipt("cmake-install-ui")]);
const installs = await cmakeImportEvidence(installNative,installUi,false,installSuite);
for (const proof of installs.proofs) {stageProofs.add(proof);configureCodes.add(proof);}
for (const proof of installs.keyboard) configureEditProofs.add(proof);
const composeServices = await composeServiceEvidence(await receipt("compose-service-ui"));
counts.set("Docker Compose",(counts.get("Docker Compose") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],composeServices.proofs).size);
for (const proof of composeServices.proofs) stageProofs.add(proof);
const [chronoNative,chronoUi,chronoBuild]=await Promise.all(["cpp-chrono","cpp-chrono-ui","cpp-chrono-build"].map(name=>receipt(name)));
const chrono=await cppChronoEvidence(chronoNative,chronoUi,chronoBuild);
counts.set("C++",(counts.get("C++") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],chrono.proofs).size);
for(const proof of chrono.proofs) stageProofs.add(proof);
const sumReceipts=await Promise.all(["cpp-optional-variant","cpp-optional-variant-ui","cpp-optional-variant-build"].map(name=>receipt(name)));
const sumTypes=await cppOptionalVariantEvidence(...sumReceipts);
counts.set("C++",(counts.get("C++") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],sumTypes.proofs).size);
for(const proof of sumTypes.proofs) stageProofs.add(proof);
const runtimeProofs=await cppRuntimeEvidence(...await Promise.all(["cpp-runtime-ru","cpp-runtime-en"].map(name=>receipt(name))));
counts.set("C++",(counts.get("C++") ?? 0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],runtimeProofs).size);
for(const proof of runtimeProofs) stageProofs.add(proof);
const library = await tidyLibraryEvidence(receipt);
counts.set("C++", (counts.get("C++") ?? 0) + newVerifiedCauses(reviewed, [...baselineProofs, ...stageProofs], library.proofs).size);
for (const proof of library.proofs) stageProofs.add(proof);
const containers = await tidyContainerEvidence(receipt);
counts.set("C++", (counts.get("C++") ?? 0) + newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],containers.proofs).size);
for (const proof of containers.proofs) stageProofs.add(proof);
const clangFlow=await clangFlowEvidence(receipt);
counts.set("clang-tidy",new Set([...inTidy,...arithmetic.proofs,...[...library.proofs,...containers.proofs,...clangFlow.proofs].map(id=>id.replace(/^[^/]+\//,"clang-tidy/"))]).size);
counts.set("C++",(counts.get("C++")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],clangFlow.proofs).size);
for (const proof of clangFlow.proofs) stageProofs.add(proof);
const workloads = await workloadEvidence(receipt);
counts.set("Kubernetes",(counts.get("Kubernetes") ?? 0) + newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],workloads.proofs).size);
for (const proof of workloads.proofs) stageProofs.add(proof);
const elfScripts = await elfScriptEvidence(receipt);
const elfGrowth = newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],elfScripts.proofs).size;
for (const name of ["C","C++"]) counts.set(name,(counts.get(name) ?? 0)+elfGrowth);
for (const proof of elfScripts.proofs) stageProofs.add(proof);
const mountProofs=await composeMountEvidence(receipt);
counts.set("Docker Compose",(counts.get("Docker Compose")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],mountProofs).size);
for (const proof of mountProofs) stageProofs.add(proof);
const kustom=await kustomizeEvidence(receipt);
counts.set("Kustomize",newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],kustom.proofs).size);
for(const proof of kustom.proofs)stageProofs.add(proof);
const charts=await helmChartEvidence(receipt);
counts.set("Helm",(counts.get("Helm")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],charts.proofs).size);
for(const proof of charts.proofs)stageProofs.add(proof);
const workflows=await workflowEvidence(receipt);
counts.set("GitHub Actions",(counts.get("GitHub Actions")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],workflows.proofs).size);
for(const proof of workflows.proofs)stageProofs.add(proof);
const workflowCalls=await workflowEvidence(receipt,true);
counts.set("GitHub Actions",(counts.get("GitHub Actions")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],workflowCalls.proofs).size);
for(const proof of workflowCalls.proofs)stageProofs.add(proof);
const promRules=await prometheusEvidence(receipt);
counts.set("Prometheus",(counts.get("Prometheus")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],promRules.proofs).size);
for(const proof of promRules.proofs)stageProofs.add(proof);
const promConfig=await promConfigEvidence(receipt);
counts.set("Prometheus",(counts.get("Prometheus")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],promConfig.proofs).size);
for(const proof of promConfig.proofs)stageProofs.add(proof);
const promTests=await promTestEvidence(receipt);
counts.set("Prometheus",(counts.get("Prometheus")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],promTests.proofs).size);
for(const proof of promTests.proofs)stageProofs.add(proof);
const operator=await operatorEvidence(receipt);
counts.set("Prometheus",(counts.get("Prometheus")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],operator.proofs).size);
for(const proof of operator.proofs)stageProofs.add(proof);
const monitors=await monitorEvidence(receipt);
counts.set("Prometheus",(counts.get("Prometheus")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],monitors.proofs).size);
for(const proof of monitors.proofs)stageProofs.add(proof);
const shellCommands=await shellCommandEvidence(receipt);
counts.set("ShellCheck",(counts.get("ShellCheck")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],shellCommands.proofs).size);
for(const proof of shellCommands.proofs)stageProofs.add(proof);
const portability=await shellPortabilityEvidence(receipt);
counts.set("ShellCheck",(counts.get("ShellCheck")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],portability.proofs).size);
for(const proof of portability.proofs)stageProofs.add(proof);
const hadolint=await hadolintEvidence(receipt);
counts.set("Hadolint",hadolint.proofs.size);
for(const proof of hadolint.proofs)stageProofs.add(proof);
const gitlab=await gitLabPipelineEvidence(receipt);
counts.set("GitLab CI",(counts.get("GitLab CI")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],gitlab.proofs).size);
for(const proof of gitlab.proofs)stageProofs.add(proof);
const ansibleCollections=await ansibleCollectionEvidence(receipt);
counts.set("Ansible",(counts.get("Ansible")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],ansibleCollections.proofs).size);
for(const proof of ansibleCollections.proofs)stageProofs.add(proof);
const ansiblePlatform=await ansiblePlatformEvidence(receipt);
counts.set("Ansible",(counts.get("Ansible")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],ansiblePlatform.proofs).size);
for(const proof of ansiblePlatform.proofs)stageProofs.add(proof);
const ansibleNested=await ansibleNestedEvidence(receipt);
counts.set("Ansible",(counts.get("Ansible")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],ansibleNested.proofs).size);
for(const proof of ansibleNested.proofs)stageProofs.add(proof);
const ansibleContainer=await ansibleContainerEvidence(receipt);
counts.set("Ansible",(counts.get("Ansible")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],ansibleContainer.proofs).size);
for(const proof of ansibleContainer.proofs)stageProofs.add(proof);
const jenkinsDirectives=await jenkinsDirectiveEvidence(receipt);
for(const proof of jenkinsDirectives.proofs)stageProofs.add(proof);
const logstashPipeline=await logstashEvidence(receipt);
counts.set("Logstash",(counts.get("Logstash")??0)+newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],logstashPipeline.proofs).size);
for(const proof of logstashPipeline.proofs)stageProofs.add(proof);
const loki=await lokiEvidence(receipt);
counts.set("Grafana Loki",newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],loki.proofs).size);
for(const proof of loki.proofs)stageProofs.add(proof);
const alloy=await alloyEvidence(receipt);
counts.set("Grafana Alloy",newVerifiedCauses(reviewed,[...baselineProofs,...stageProofs],alloy.proofs).size);
for(const proof of alloy.proofs)stageProofs.add(proof);
const addedCauses = newVerifiedCauses(reviewed,baselineProofs,stageProofs);
const newConfigure = newVerifiedCauses(reviewed,baselineProofs,configureCodes);
counts.set("CMake", (counts.get("CMake") ?? 0) + newConfigure.size);
const classEditProofs = new Set([...classEdits].map(id => "clang/" + classCases[id].code));
const correctedCauses = newVerifiedCauses(reviewed,baselineProofs,classEditProofs);
const stageKeyboard = newVerifiedCauses(reviewed, baselineProofs, new Set([...classEditProofs,...linkedRepairs,...headerActions,...configureEditProofs,...templateKeyboard,...flowKeyboard,...arrayKeyboard,...ansibleKeys,...makeKeyboard,...ninja.keyboard,...shell.keyboard,...calls.keyboard,...declarations.keyboard,...arithmetic.keyboard,...bindings.keyboard,...specialMembers.keyboard,...constants.keyboard,...concepts.keyboard,...formattedIO.keyboard,...coroutines.keyboard,...msLink.keyboard,...casts.keyboard,...cDecl.keyboard,...owners.keyboard,...composeServices.proofs,...chrono.keyboard,...sumTypes.keyboard,...library.keyboard,...containers.keyboard,...clangFlow.keyboard,...workloads.proofs,...elfScripts.keyboard,...mountProofs,...kustom.keyboard,...charts.keyboard,...workflows.keyboard,...workflowCalls.keyboard,...promRules.keyboard,...promConfig.keyboard,...promTests.keyboard,...operator.keyboard,...monitors.keyboard,...shellCommands.keyboard,...portability.keyboard,...hadolint.keyboard,...gitlab.keyboard,...ansibleCollections.keyboard,...ansiblePlatform.keyboard,...ansibleNested.keyboard,...ansibleContainer.keyboard,...jenkinsDirectives.keyboard,...logstashPipeline.keyboard,...loki.keyboard,...alloy.keyboard]));
const lines = [
  "# Проверенное покрытие диагностик Sreda",
  "",
  "Новая цель от базы Sreda 0.4.18 — ещё 3 500–5 500 различных подтверждённых причин суммарно по стеку. Текущий приоритет у DevOps-инструментов. Сборка импортированных проектов C/C++ остаётся частью общего объёма. Рабочие ориентиры внутри общего объёма — 1 200–1 800 причин для C/C++ со сборкой и 800–1 200 случаев с проверенной правкой Alt+Enter. До 3 500 проверяем только новые случаи. По достижении нижней границы выполняем полный регресс, исправляем обнаруженные проблемы и переходим к оптимизации по измерениям на реальных проектах. [Порядок проверки](verification.ru.md)",
  "",
  "В таблицах приведено накопленное покрытие. Проверка одной причины включает её обнаружение, пояснение и исчезновение после исправления. Интерфейсные сценарии и применение предложенных правок проверяются отдельно.",
  "",
  "Вызовы, лямбды и наследование C++20 проверены на " + calls.proofs.size + " примерах. В " + calls.keyboard.size + " примерах исправление применено через Alt+Enter.",
  "",
  "В проверках clang-tidy для C и C++ исправлено и запущено программ — " + (arithmetic.programs + library.programs) + ", из них с применением Alt+Enter — " + (arithmetic.edits + library.edits) + ". [Правила LLVM](https://clang.llvm.org/extra/clang-tidy/checks/list.html)",
  "",
  "В импортированных проектах CMake проверены поиск пакетов, предкомпилированные заголовки, этапы сборки и команды скриптов. После исправления собраны и запущены " + cmakeImports.examples + " примеров, в " + cmakeImports.edits + " правку применили через Alt+Enter. [Команды CMake](https://cmake.org/cmake/help/latest/manual/cmake-commands.7.html)",
  "",
  "В общих заголовках C++20 проверены объявления, связывание, пространства имён, аргументы по умолчанию и длительность хранения. Примеров с исправлением и работающей программой — " + declarations.proofs.size + ", с проверенной правкой через Alt+Enter — " + declarations.keyboard.size + ".",
  "",
  "В GNU Make 4.4.1 воспроизведены сообщения об ошибках и предупреждениях. Сценариев с переходом в Makefile или подключённый файл и успешной повторной сборкой — " + makeProofs.size + ", с применением правки через Alt+Enter — " + makeKeyboard.size + ". Нумерация слов, незакрытые обращения и беспарные ветви сверяются с ранее подтверждёнными причинами. [Сообщения GNU Make](https://www.gnu.org/software/make/manual/html_node/Error-Messages.html)",
  "",
  "Для массивов, инициализаторов и битовых полей проверено примеров в C17 — " + arrayTotals.get("c")[0] + ", в C++20 — " + arrayTotals.get("cpp")[0] + ". Для " + arrayKeyboard.size + " разных причин проверена правка через Alt+Enter. Исправленные программы собраны и запущены. [Массивы C++](https://eel.is/c++draft/dcl.array) · [Битовые поля C++](https://eel.is/c++draft/class.bit) · [Массивы C](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=148)",
  "",
  "В интерфейсе проверены перечисления, `switch`, переходы и циклы. Для C++20 проверено примеров — " + flowTotals.get("cpp")[0] + ", для C17 — " + flowTotals.get("c")[0] + ". Среди них через Alt+Enter исправлены " + flowTotals.get("cpp")[1] + " в C++ и " + flowTotals.get("c")[1] + " в C. Сверка с базой показала, что неверное число аргументов шаблона уже воспроизводилось в Java на `Map<String>`. Примеры для обоих языков сохранены. [C++, перечисления](https://eel.is/c++draft/dcl.enum) · [C, правила switch](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=167)",
  "",
  "Шаблоны C++20 проверены в импортированном проекте. Сценариев с пояснениями, работающим примером и запуском исправленной программы — " + templateProofs.size + ". Правка через Alt+Enter проверена в " + templateKeyboard.size + " сценариях. [Проект стандарта C++](https://eel.is/c++draft/temp)",
  "",
  "В импортированных проектах CMake через интерфейс проверено " + configureExamples.size + " случаев ошибки настройки. После исправления всех примеров проходит сборка и запуск. Сценариев с проверенной клавиатурной правкой — " + configureKeyboard.size + ". В общий прирост вошло новых причин — " + newConfigure.size + ". [Справочник CMake](https://cmake.org/cmake/help/latest/manual/cmake-buildsystem.7.html)",
  "",
  "Коды в справочнике включают ссылки на определения, а также отключаемые и версионные правила. При проверке Kubernetes совпадающие ограничения одного поля между версиями и повторяющиеся описания с тем же именем и типом учитываются один раз. При проверке Ruff каждое правило учитывается один раз независимо от количества сообщений. Строки языков и инструментов пересекаются, когда тест проходит и через редактор языка, и через конкретный сервер. Их нельзя складывать для оценки общего числа ошибок.",
  "",
  "В dockerfile-utils 0.16.3 объявлены 53 различных числовых кода. Число кодов, подтверждённых прогоном, — " + (counts.get("Dockerfile Language Server") ?? 0) + ". ARGUMENT_REQUIRES_ONE (4) объявлен в публичном перечислении и отсутствует среди кодов, которые возвращает валидатор этой версии. В Sreda есть пояснения для всех 53. [Объявления кодов](https://github.com/rcjsuen/dockerfile-utils/blob/c6a0f2b1fc51d9de8010fafb250dd5b56db97165/src/main.ts) · [Исходник валидатора](https://github.com/rcjsuen/dockerfile-utils/blob/c6a0f2b1fc51d9de8010fafb250dd5b56db97165/src/dockerValidator.ts)",
  "",
  "Манифесты и конфигурации проверяются через LanguageManager и YAML-сервер Sreda. Замечание привязано к полю и конкретному ограничению схемы. Для Ruff проверены парные примеры из установленного справочника через CLI и адаптер редактора. Для ShellCheck проверены пары из его wiki, где IDE даёт пояснение или анализатор предлагает правку. Pydantic проверяется настоящим валидатором и парсером журнала Sreda. Тест с Pyright и Ruff отдельно проверяет публикацию, несохранённые изменения и правку Alt+Enter.",
  "",
  "## Что видит пользователь",
  "",
  "- При ошибке компоновки Sreda открывает панель «Проблемы». В импортированных проектах CMake проверено примеров — " + linkedExamples.size + ", различных типов сообщений — " + linkCodes.size + ". При опечатке в имени библиотеки IDE использует сведения CMake о конкретной цели и строке вызова target_link_libraries. Проверка включает подтверждение предлагаемого имени через Alt+Enter, отмену и повторный запуск программы. [CMake File API](https://cmake.org/cmake/help/latest/manual/cmake-file-api.7.html) · [Компоновка библиотек](https://cmake.org/cmake/help/latest/command/target_link_libraries.html)",
  "- Для ошибок объявления и инициализации классов C++ редактор показывает пример до и после правки. Кодов clangd, подтверждённых в импортированной папке, — " + classCodes.size + ". Примеров, в которых прошли применение правки через Alt+Enter, сборка и запуск, — " + classEdits.size + ". Из них в прирост с подтверждённой клавиатурной правкой засчитано различных причин — " + correctedCauses.size + ". [Инициализация в C++](https://eel.is/c++draft/class.base.init)",
  "- Заголовки C и C++ в существующих проектах. Примеров с проверенной диагностикой, пояснением, сборкой и запуском после исправления — " + headerPairs.size + ". Из них с проверкой Alt+Enter в интерфейсе — " + headerKeyboard.size + ". Среди примеров есть подключение заголовка, параметры макроса, условная компиляция и #line. [Руководство по препроцессору](https://gcc.gnu.org/onlinedocs/cpp/)",
  "- При сборке C/C++ панель «Проблемы» показывает код предупреждения и пояснения компилятора к нему. Например, для sizeof параметра-массива она объясняет, почему результат равен размеру указателя и где получить число элементов. В редакторе доступные исправления clangd видны уже при наведении, выбрать правку можно через Alt+Enter. [Ключ Clang](https://clang.llvm.org/docs/DiagnosticsReference.html#wsizeof-array-argument) · [Пример из Stack Overflow](https://stackoverflow.com/questions/25680014)",
  "- В декларативном Jenkinsfile команды внутри stage можно обернуть в steps через Alt+Enter. Проверка работает локально, в том числе для .groovy с блоком pipeline в проекте другого языка. Установленные на контроллере плагины, доступность агентов и выполнение сборки требуют самого Jenkins. [Синтаксис Pipeline](https://www.jenkins.io/doc/book/pipeline/syntax/#steps) · [Пример на Stack Overflow](https://stackoverflow.com/questions/50702655)",
  "- В Java строка вывода после безусловного возврата из метода недостижима. На этой строке Alt+Enter предлагает перенос перед возвратом или удаление. Интерфейсный тест проверяет выполнение программы для обоих вариантов. [Спецификация Java](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.22) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/11488988)",
  "- В Kubernetes поле httpGet.port принимает номер или имя порта. Для логического значения Sreda показывает расположение поля и допустимые типы. Номер рабочего порта зависит от конкретного контейнера. [Kubernetes Pod API](https://kubernetes.io/docs/reference/kubernetes-api/core/pod-v1/)",
  "- В C# предупреждение CS8602 ведёт к разделу о разыменовании возможного null. В Go числовое обозначение ErrorCode(148) получает справку InvalidClear по таблице той же версии Go. Оригинальное сообщение сервера остаётся в технических деталях. [Microsoft Learn](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/nullable-warnings#possible-dereference-of-null) · [Коды Go](https://github.com/golang/go/blob/go1.27.4/src/internal/types/errors/codes.go)",
  "",
  "## Границы проверки",
  "",
  "При сборке Python-проекта Sreda передаёт файл зависимостей проектному pip. Он проверяет вложенные списки, ограничения и текущее окружение. Для диагностики в локальных файлах IDE использует путь и строку из сообщения. Если pip указал только пакет, переход к строке возможен при однозначном совпадении. Для удалённых архивов и файлов вне проекта в панели остаются сообщение установщика и детали. [Синтаксис файлов зависимостей pip](https://pip.pypa.io/en/stable/reference/requirements-file-format/)",
  "",
  "Число подтверждённых диагностик показывает, что инструмент обнаружил конкретную проблему и перестал выдавать её после исправления. Только отдельные интерфейсные сценарии проверяют выбор и применение правки через Alt+Enter. В панели могут отображаться английские выдержки с отметкой языка. Ссылка на обсуждение Stack Overflow появляется для случаев, в которых разбор проверен по первоисточнику.",
  "",
  "Для Kubernetes проверены структурные правила локальной схемы манифестов. Состояние кластера, права доступа, admission-политики и проблемы работающего контейнера требуют самостоятельных проверок. Для Grafana и компонентов Elastic Stack в IDE включена часть параметров конфигурации. Использованные схемы и их происхождение перечислены в [описании снимков](../resources/schemas/NOTICE.md).",
  "",
];
for (const [group, scopes] of groups) {
  lines.push(
    "## " + group,
    "",
    "| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |",
    "|---|---:|---:|---:|",
  );
  for (const scope of scopes) {
    const verified = counts.get(scope) ?? 0,
      catalog = entries.get(scope);
    lines.push(
      "| " +
        scope +
        " | " +
        (catalog ? Object.keys(catalog.entries).length : "—") +
        " | " +
        verified +
        " | " +
        (baseline.scopes[scope] ?? 0) +
        " |",
    );
  }
  lines.push("");
}
const totalScopes = groups.reduce((sum, [, scopes]) => sum + scopes.length, 0);
const unverified = groups.flatMap(([, scopes]) => scopes).filter(scope => !counts.get(scope));
const belowBaseline = Object.entries(baseline.scopes).filter(([scope, count]) => (counts.get(scope) ?? 0) < count);
const missingBaselineProofs = baselineProofs.filter(proof => !stageProofs.has(proof));
lines.splice(2, 0,
  "**Новых подтверждённых причин после 0.4.18 — " + addedCauses.size + ".** До нижней границы осталось " +
    Math.max(0,stageMinimum - addedCauses.size).toLocaleString("ru-RU") + ". В накопленном покрытии есть подтверждённые пары для " +
    (totalScopes-unverified.length) + " из " + totalScopes + " компонентов. Новых причин с проверенным применением правки через Alt+Enter — " + stageKeyboard.size + ".",
  "",
  "Зафиксирована база от 26 ноября 2026 года. В ней 9 048 проверок при сложении строк компонентов. Для общего прироста причины проходят отдельную сверку. Появление той же причины у другого анализатора или повторный прогон сохраняют прежнее значение счётчика. [База 0.4.18](../scripts/diagnostics/baseline-0.4.18.json) · [Причины нового этапа](../scripts/diagnostics/stage-causes.json)",
  ...(legacyProofAliases.size ? ["", "При сверке базы для GitLab CI уточнён идентификатор одной проверки. Для поля job.when языковой сервер возвращает шесть допустимых значений. Тест воспроизводит исправление delayedx → delayed в задании со start_in и проверяет весь исправленный YAML. Эта проверка относится к исходному покрытию. [GitLab CI, when](https://docs.gitlab.com/ci/yaml/#when)"] : []),
  "");
const formatting = await receipt("formatters");
if(ansibleProofs.size)lines.push("## Аргументы модулей Ansible","",
  `В плейбуке внутри импортированного Java-проекта проверено ${ansibleProofs.size} пар. Валидатор ansible-core 2.20.0 отклонил исходные аргументы и принял исправленные. В Sreda проверены пояснение, пример правки и обновление диагностики. С клавиатуры применено ${ansibleKeys.size} правок. После объединения повторов аргументы модулей добавили ${addedAnsible.size} причин. [Параметры модулей](https://docs.ansible.com/projects/ansible-core/2.20/collections/ansible/builtin/index.html)`,"");
if(confirmedPom.size){
  const errors=[...confirmedPom.values()].filter(p=>p.severity==="error").length;
  lines.push("## Maven и pom.xml","",
    `В Maven ${mavenModel.version} подтверждены ${errors} ошибок модели POM и ${confirmedPom.size-errors} предупреждений. Sreda открывала вложенный pom.xml в проекте из трёх модулей без main. В каждом примере проверены пояснения на русском и английском и получение нового .class в исправленной сборке. Ошибки javac и тестов JUnit учитываются в своих разделах. [Модель POM](https://maven.apache.org/ref/3.9.11/maven-model/maven.html) · [Правила Maven 3.9.11](https://github.com/apache/maven/blob/maven-3.9.11/maven-model-builder/src/main/java/org/apache/maven/model/validation/DefaultModelValidator.java)`,"",
    "Для объявления модулей проверена замена packaging на pom. Для опечатки compil в scope проверена подстановка compile. Справка поясняет, когда нужны другие области зависимости. [Агрегация проектов](https://maven.apache.org/guides/introduction/introduction-to-the-pom.html#project-aggregation) · [Разбор ошибки packaging](https://stackoverflow.com/questions/31970032)","");
  if(Object.keys(mavenModel.skipped).length) lines.push("Пропуски по отобранным примерам — "+Object.keys(mavenModel.skipped).join(", ")+".","");
}
if (counts.get("Roslyn")) lines.push("## Компилятор C#", "",
  `В SDK ${roslyn.sdk} подтверждены ${counts.get("Roslyn")} различных кодов Roslyn. Прогон проверяет расположение сообщения в исходном C#-файле, доступность пояснения в Sreda и компиляцию исправленного кода. Для пар из соседних блоков документации требуется явное описание исправления и соответствующая подсказка. На отобранных примерах ещё ${Object.keys(roslyn.skipped).length} кодов не прошли проверку. В частности, подтверждены возврат по ссылке статического readonly-поля (CS8161) и объявление локальной ссылки без инициализатора (CS8174). [CS8161](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/cs8161) · [CS8174](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/cs8174)`, "");
if (counts.get("Roslyn") && ["CS0826","CS1067","CS0251"].every(code => roslyn.verified[code])) lines.push(
  "Проверены, в частности, предупреждение об отрицательном индексе массива (CS0251), разные имена свойств у элементов массива анонимных типов (CS0826) и различающиеся модификаторы вариантности у двух частей интерфейса (CS1067). Для групповых статей прогон требует рекомендацию по исправлению, доступную прямо в Sreda. Часть этих рекомендаций отображается на английском в выдержке Microsoft Learn. [Массивы и коллекции](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/array-declaration-errors) · [Объявления partial](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/partial-declarations) · [Пример CS0826 из Stack Overflow](https://stackoverflow.com/questions/54564060)","");
if (counts.get("Roslyn")) {
  const reasons = {
    "compiler did not report this code at a source location": "Для этих примеров установленный компилятор не выдал ожидаемый код с позицией в файле",
    "no matching explanation, source or corrective guidance": "Для этих кодов проверка справки в Sreda выявила пробел",
    "corrected case still fails": "Для этих кодов исправленный пример не прошёл повторную компиляцию или сохранил исходную диагностику",
  };
  for (const [reason, label] of Object.entries(reasons)) {
    const codes = Object.keys(roslyn.skipped).filter(code => roslyn.skipped[code] === reason).sort();
    if (codes.length) lines.push(label + " — " + codes.join(", ") + ".", "");
  }
}
if (aspnetIds.size || aspnetRuntime) lines.push("## ASP.NET Core", "");
if (aspnetIds.size) lines.push(
  `В SDK ${aspnetBuild.sdk} подтверждены ${aspnetIds.size} из ${Object.keys(aspnetCatalog.entries).length} правил с кодами ASP, BL и MVC, имеющих отдельные страницы в документации для .NET 10. В обычной сборке сработали ${aspnetDefaults.size}. Ещё ${aspnetIds.size-aspnetDefaults.size} потребовали включения правила через .editorconfig. Для каждого случая проверены файл и позиция, пояснения на русском и английском и сборка исправленного варианта. [Правила ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/diagnostics/code-analysis?view=aspnetcore-10.0)`, "");
const aspnetGaps = Object.keys(aspnetCatalog.entries).filter(id=>!aspnetIds.has(id));
if (aspnetIds.size && aspnetGaps.length) lines.push("Коды без подтверждения в сборке — "+aspnetGaps.join(", ")+".", "");
if (aspnetRuntime) {
  lines.push(
    "В обычном проекте .NET 10 Sreda запустила Kestrel. Запрос к двум одинаково подходящим маршрутам вернул HTTP 500. Пока сервер работал, в панели появилась AmbiguousMatchException с пояснением. После добавления ограничений int и alpha два запроса попали каждый в свой обработчик, вернули ожидаемые тела и HTTP 200. Предупреждения компилятора о тех же маршрутах отдельно в счётчик не входят. [Маршрутизация ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/59283210)", "");
}
if (checkedPolicies.size) {
  lines.push("## CMake", "",
    "В CMake 4.5.1 подтверждены " + checkedPolicies.size + " разных предупреждений совместимости. В каждом случае Sreda получила сообщение при настройке проекта, показала пояснения на русском и английском и ссылку на конкретную политику. После исправления прошли настройка и сборка. Проверенные коды — " + [...checkedPolicies].sort().join(", ") + ".",
    "", "Для CMP0121 проверены оба режима проекта. Старый режим предупреждает о посторонних символах в индексе списка, современный останавливает настройку. В обоих режимах применена предложенная редактором правка. Выбранный элемент и комментарий сохранены. Это одна причина в счётчике. [Документация CMake](https://cmake.org/cmake/help/v4.5/policy/CMP0121.html) · [Тесты Kitware](https://github.com/Kitware/CMake/tree/2803b0fd98c2b0e000d36ef834cf5c2d4992e653/Tests/RunCMake/CMP0121)",
    "", "Для импортированной DLL в Windows IDE отдельно поясняет назначение IMPORTED_LOCATION и IMPORTED_IMPLIB. [Документация CMake](https://cmake.org/cmake/help/v4.5/policy/CMP0111.html) · [Случай с fmt на Stack Overflow](https://stackoverflow.com/questions/78962135)", "");
}
if (pyrightPairs.size) {
  const pairs = [...pyrightPairs.values()], basic = pairs.filter(p => p.mode === "basic").length;
  lines.push("## Проверка типов Python в смешанном проекте", "",
    "В открытом файле Python внутри обычного Maven-проекта проверены правила Pyright " + pyright.version + ". Всего подтверждено правил — " + pairs.length +
    ". С настройками Sreda по умолчанию сработали " + basic + ", ещё " + (pairs.length - basic) +
    " воспроизведены при включении соответствующего правила в файле. Сообщение каждого правила получено на несохранённом тексте. Проверены русское и английское пояснения и обе версии примера из интерфейса. После правки сообщение исчезло, " + pyright.interpreter +
    " выполнил исправленный код с проверкой результата. Для " + pairs.filter(p => p.correction !== null).length +
    " примеров применена правка из списка действий IDE. [Правила Pyright](https://github.com/microsoft/pyright/blob/" + pyright.catalogRevision + "/docs/configuration.md) · [Пример обращения к атрибуту None](https://stackoverflow.com/questions/79747670)", "",
    "| Правило | Режим | Проверенное исправление |", "|---|---|---|");
  for (const [rule,p] of pyrightPairs) lines.push("| [" + rule + "](" + p.url + ") | " + (p.mode === "basic" ? "Обычный" : "Включено отдельно") + " | " + (p.correction ?? "Правка из примера") + " |");
  lines.push("");
}
if (pyrightProjectPairs.size) {
  lines.push("### Библиотеки, декораторы и файлы .pyi", "",
    "В отдельных локальных проектах Pyright подтверждено ещё " + pyrightProjectPairs.size +
    " правил. Для .pyi проверены распознавание языка по пути, повторная проверка открытого файла, синтаксис описания типов, импорт из типизированного клиента и выполнение реализации. При отсутствии реализации одного пакета Python сначала выдал ModuleNotFoundError. После добавления реализации в локальное окружение импорт прошёл. Для другого пакета локальный .pyi устранил предупреждение об отсутствующих описаниях типов. [Файлы описаний типов](https://typing.python.org/en/latest/spec/distributing.html#stub-files) · [PEP 561](https://peps.python.org/pep-0561/)", "",
    "| Правило | Режим | Файл с исправлением в примере |", "|---|---|---|");
  for (const [rule,p] of pyrightProjectPairs) lines.push("| [" + rule + "](" + p.url + ") | " +
    ({basic:"Обычный",file:"Включено в файле",project:"Включено для проекта"}[p.mode]) + " | " + p.afterFile + " |");
  lines.push("");
}
if (pyrightPairs.size || pyrightProjectPairs.size) {
  const outstanding = Object.keys(pyrightCatalog.entries).filter(rule => !pyrightPairs.has(rule) && !pyrightProjectPairs.has(rule));
  lines.push(outstanding.length ? "Коды справочника Pyright без подтверждённого примера — " + outstanding.join(", ") + "." :
    "Для всех правил установленного справочника Pyright проверено хотя бы по одному примеру. Число правил — " + Object.keys(pyrightCatalog.entries).length + ".", "");
}
if (pythonRules.size) {
  const edits = [...pythonRules.values()].filter(p=>/^[a-f0-9]{64}$/.test(p.applied) && p.before !== p.applied);
  lines.push("## Python в открытом редакторе", "",
    "В обычном проекте Python для " + pythonRules.size + " правил Ruff проверены публикация на несохранённом тексте, пояснение с официальным адресом и исчезновение сообщения после ввода документированного исправления. В тестовом ruff.toml выбраны все правила, preview и Python 3.12. Конфигурацию для пользователя задаёт его проект. [Настройка Ruff](https://docs.astral.sh/ruff/configuration/)", "",
    "Для " + edits.length + " правил проверено, что одна предложенная редактором правка с предпросмотром устраняет это правило в примере. Из них для " + edits.filter(p=>p.unsafe).length + " Ruff указывает возможность изменения поведения. Это допускает различия в результате выполнения даже при успешном разборе файла. [Безопасность исправлений](https://docs.astral.sh/ruff/linter/#fix-safety) · [Пример с форматированием строк](https://stackoverflow.com/questions/77358836)", "",
    "Отдельно воспроизведено " + otherPythonChecks + " диагностик других средств Python. В итоговой строке Python взята большая подтверждённая группа, чтобы общие причины у разных анализаторов не давали повторов.", "");
}
if (defaultPythonRules.length) lines.push("При отдельном прогоне с пустым локальным ruff.toml и настройками Ruff по умолчанию воспроизведено " +
  defaultPythonRules.length + " из этих правил. Список включённых правил считан командой ruff check --show-settings. Этот прогон показывает, какие замечания видны сразу после открытия проекта. Он не прибавляется к общему счётчику.", "");
if (ruff?.skipped && pythonRules.size) {
  const misses = Object.values(ruff.skipped);
  const missingPairs = misses.filter(reason => reason === "no explicit before/after Python pair").length;
  const silent = misses.filter(reason => reason === "example did not emit the rule").length;
  const stillInvalid = misses.filter(reason => reason === "corrected example retained the finding or had a syntax error").length;
  lines.push("Для " + missingPairs + " правил Ruff пока отсутствует проверенная пара исходников. Число примеров, в которых исходник не вызвал ожидаемое замечание, — " + silent + ". Число примеров с проблемой после исправления — " + stillInvalid + ". Коды и причины пропусков записаны в ruff.json.",
    "", "Табуляция, завершающие пробелы, невидимые символы в литералах и отсутствие перевода строки проверяются на фактических символах открытого буфера. Примеры в руководстве могут показывать их в печатной форме. Последний перевод строки важен, например, при объединении текстовых файлов. [Пробелы в конце строки](https://docs.astral.sh/ruff/rules/trailing-whitespace/) · [Последний перевод строки](https://docs.astral.sh/ruff/rules/missing-newline-at-end-of-file/) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/729692)", "");
}
if ([...requiredByScope.values()].some(checks=>checks.size)) {
  lines.push("## Отсутствующие обязательные поля в конфигурациях", "",
    "На двух YAML-документах одного профиля проверялось, что редактор назвал отсутствующее поле, указал его путь, пояснил требование схемы и снял замечание после добавления поля. Учитывается сочетание поля, его типа и описания. Одинаковые требования в нескольких ветвях схемы учтены один раз для инструмента. Проверка отдельных полей допускает другие сообщения в документе. [Источники схем](../resources/schemas/NOTICE.md)", "",
    "| Компонент | Подтверждённые обязательные поля |", "|---|---:|");
  for (const [scope,checks] of requiredByScope) if (checks.size) lines.push("| " + scope + " | " + checks.size + " |");
  lines.push("");
}
if ([...enumByScope.values()].some(checks=>checks.size)) {
  lines.push("## Выбор допустимого значения в YAML", "",
    "Для каждой строки схемы получено сообщение YAML Language Server, прочитаны пояснения на русском и английском, применена правка сервера с предпросмотром Sreda и повторно проверен исправленный документ. Один набор допустимых значений поля считается один раз, независимо от числа предложений в меню. Путь и тип проверены на разобранном YAML. [Compose](https://docs.docker.com/reference/compose-file/services/#cgroup) · [GitLab CI](https://docs.gitlab.com/ci/yaml/#when) · [Аннотации Helm для Artifact Hub](https://artifacthub.io/docs/topics/annotations/helm/)", "",
    "| Компонент | Подтверждённые ограничения выбора значения |","|---|---:|");
  for(const [scope,values] of enumByScope) if (values.size) lines.push("| "+scope+" | "+values.size+" |");
  lines.push("");
}
if (jdtChecks.size) {
  lines.push("## Ошибки типов и операторов Java", "",
    "В открытом файле JDT LS выдал "+jdtChecks.size+" различных кодов с пояснением на русском и английском. Для "+[...jdtChecks.values()].filter(p=>p.fix).length+" кодов проверка запросила действие сервера, получила правку и применила её к исходнику. Остальные примеры исправлены вручную. До исправления javac отклонил файл. После исправления сервер снял ошибку и javac создал Main.class. Отдельное предупреждение с уникальным именем локальной переменной связывает ответ JDT с проверяемой версией текста. Оно исключено из подсчёта. [Коды компилятора Eclipse](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html) · [Спецификация Java 21](https://docs.oracle.com/javase/specs/jls/se21/html/index.html)", "",
    "| Код JDT | Правило Java | Проверенная правка |","|---|---|---|");
  for(const [code,p] of [...jdtChecks].sort(([a],[b])=>Number(a)-Number(b))) {
    lines.push("| ["+code+"]("+p.source+") | [§ "+p.url.split("#jls-").pop()+"]("+p.url+") | "+(p.fix?.replaceAll("|","\\|")??"Исправлен пример вручную")+" |");
  }
  lines.push("");
}
if (goModuleChecks.size) {
  lines.push("## Модули и рабочие области Go", "",
    "Проверка использует команду сборки Sreda, локальный модуль и отключённую сеть Go. В каждом исправленном проекте удалось собрать программу и получить от подключённой библиотеки ожидаемое значение. Если Go сообщает конфликт всего манифеста и несколько строк подходят, открывается начало файла. Проверены отдельные ошибки go.mod и go.work. [Справочник Go](https://go.dev/ref/mod) · [Разбор локальной замены на Stack Overflow](https://stackoverflow.com/questions/55533971)", "",
    "| Причина в Sreda | Проверенный файл и строка | Применена правка редактора |","|---|---|---|");
  for (const [id,p] of [...goModuleChecks].sort(([a],[b])=>a.localeCompare(b))) {
    lines.push("| ["+id+"]("+p.url+") | "+p.file+" · "+p.line+" | "+(p.fix?"Да":"Исправлен пример вручную")+" |");
  }
  lines.push("");
}
if (pipChecks.size) {
  lines.push("## Установка зависимостей Python", "",
    "В pip " + pip.version + " воспроизведено " + pipChecks.size + " различных причин. Для каждой проверены исходное сообщение, конкретная строка вложенного файла зависимостей или pyproject.toml и пояснения на русском и английском. После исправления установленная библиотека была загружена интерпретатором проекта и вернула ожидаемую версию. В " + [...pipChecks.values()].filter(p=>p.fix).length + " случаях применена правка редактора. Остальные исправления проверены после ручного изменения тестового файла. Команда прогона — `node --import tsx scripts/diagnostics/check-pip.ts`. Идентификаторы в таблице обозначают причины в Sreda. [Спецификация зависимостей](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) · [Разбор конфликта зависимостей](https://stackoverflow.com/questions/74190982)", "",
    "<details><summary>Проверенные причины и источники</summary>", "",
    "| Причина и источник | Файл | Сообщение | Исправление в примере |", "|---|---|---|---|");
  for (const [id,p] of [...pipChecks].sort(([a],[b])=>a.localeCompare(b))) {
    lines.push("| ["+id+"]("+p.url+") | "+p.file.split(/[\\/]/).at(-1)+" | "+
      (p.severity==="warning"?"Предупреждение":"Ошибка")+" | "+(p.fix?"Быстрая правка редактора":"Вручную")+" |");
  }
  lines.push("","</details>","");
}
if (projectErrors.size) {
  lines.push("## Ошибки .NET SDK, MSBuild и NuGet", "",
    "Во вложенных C#-проектах с кириллицей в пути проверено " + projectErrors.size + " отдельных кодов. Для каждого редактор получил сообщение сборщика с путём к проекту или импорту, пояснением на русском и английском и ссылкой Microsoft. После изменения XML приложение прошло восстановление зависимостей, сборку и запуск с проверкой вывода. Для NuGet тест собирает пакеты с разными версиями и платформами в локальный источник. Исправленное приложение обращается к коду из пакета. [Диагностика .NET SDK](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/) · [Диагностика MSBuild](https://learn.microsoft.com/en-us/visualstudio/msbuild/msbuild-errors) · [Диагностика NuGet](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings)", "",
    "При повторном включении файла Sreda проверяет имя элемента и конкретный путь. Замена Include на Update сохраняет Link и другие метаданные. Во время прогона такая правка и другие действия редактора применялись только к проверенной версии файла. [NETSDK1022](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1022) · [Пример с повторным Compile](https://stackoverflow.com/questions/75998879)", "",
    "<details><summary>Подтверждённые коды и этапы проверки</summary>", "",
    "| Код и источник | Сообщение | Когда проверено | Исправление в примере |", "|---|---|---|---|");
  for (const [id,p] of [...projectErrors].sort(([a],[b])=>a.localeCompare(b))) lines.push(
    "| [" + id + "](" + p.url + ") | " + (p.severity === "warning" ? "Предупреждение" : "Ошибка") + " | " +
    (p.stage === "restore" ? "При восстановлении зависимостей" : "В результате сборки") + " | " + (p.fix ? "Быстрая правка редактора" : "Вручную") + " |");
  lines.push("","</details>","");
}
if (styluaChecks.size) lines.push("## Lua и StyLua", "",
  "При форматировании несохранённого Lua-файла во вложенной папке Maven-проекта подтверждено " + styluaChecks.size + " разных нарушений грамматики. Для каждого проверены исходное сообщение StyLua 2.6.0, строка и позиция в редакторе, пояснения на русском и английском и соответствующий раздел справочника. Lua 5.4.8 отклонила каждый исходный пример и приняла исправленный код после форматирования. [Справочник Lua](https://www.lua.org/manual/5.4/manual.html#9) · [Реализация CLI StyLua](https://github.com/JohnnyMorganz/StyLua/blob/v2.6.0/src/cli/main.rs)", "",
  "Для " + styluaFixes.size + " случаев проверена точечная правка через механизм быстрых исправлений. В остальных примерах исправление из пояснения внесено в буфер проверочным сценарием. Эти результаты относятся к команде форматирования. Отдельные проверки LuaLS относятся к диагностике при вводе. [Разбор пропущенного end](https://stackoverflow.com/questions/39477108) · [Оператор неравенства](https://stackoverflow.com/questions/34713203)", "");
if (styluaChecks.size) {
  lines.push("<details><summary>Пояснения и источники для каждого случая StyLua</summary>", "",
    "| Ошибка | Что проверить | Правка Alt+Enter в примере | Источники |", "|---|---|---|---|");
  for (const id of [...styluaChecks].sort()) {
    const proof = stylua.verified[id];
    lines.push("| `" + id + "` | " + proof.explanation.replaceAll("|", "\\|") + " | " +
      (proof.fix ? "Да" : "Вручную") + " | [Lua §" + proof.url.split("#")[1] + "](" + proof.url + ")" +
      (proof.discussion ? " · [Stack Overflow](" + proof.discussion + ")" : "") + " |");
  }
  lines.push("", "</details>", "");
}
if (serverCases.get("LuaLS")?.size) lines.push("## Предупреждения LuaLS в редакторе", "",
  "На открытом Lua-файле подтверждено " + luaChecks.size + " разных предупреждений и замечаний. При настройках Sreda по умолчанию получено " + (luaChecks.size-optedLua.size) + ", ещё " + optedLua.size + " проверено с явным включением правил в проектном файле `.luarc.json`. Для каждого кода проверялись две версии одного буфера, диапазон сообщения и описание из справочника LuaLS на английском. [Правила LuaLS](https://luals.github.io/wiki/diagnostics/) · [Настройки проверок](https://luals.github.io/wiki/settings/#diagnosticsneededfilestatus)", "",
  "В справочнике версии 3.19.2 есть 63 именованных правила семантики и стиля. В реестре сервера включены по умолчанию 52 правила, ещё 10 требуют настройки. Строка регистрации `unnecessary-assert` закомментирована. Эта запись осталась в справочнике и исключена из счётчика проверенных диагностик. Ошибки синтаксического разбора самого LuaLS требуют отдельной проверки. [Реестр LuaLS 3.19.2](https://github.com/LuaLS/lua-language-server/blob/3.19.2/script/proto/diagnostic.lua)", "",
  "Например, цикл от 4 до 1 требует отрицательного шага. Для повторных ключей в конструкторе таблицы следует выбрать отдельные имена или явно присвоить новое значение после создания таблицы. Порядок присваиваний внутри конструктора Lua не гарантирует. [Числовой for](https://www.lua.org/manual/5.4/manual.html#3.3.5) · [Конструкторы таблиц](https://www.lua.org/manual/5.4/manual.html#3.4.9) · [Пример с повторным индексом](https://stackoverflow.com/questions/56182914)", "");
if (luaChecks.size) {
  lines.push("<details><summary>Проверенные правила LuaLS и условия включения</summary>", "",
    "| Правило | Когда появляется |", "|---|---|");
  for (const id of [...luaChecks].sort()) lines.push("| [" + id + "](" + entries.get("LuaLS").entries[id].url + ") | " +
    (optedLua.has(id) ? "Включено в настройках тестового проекта" : "По умолчанию") + " |");
  lines.push("", "</details>", "");
}
if (gofmtChecks.size) lines.push("## Синтаксис Go и gofmt", "",
  "Проверено " + gofmtChecks.size + " отдельных ограничений при форматировании открытого буфера. Для " + liveGoSyntax.size + " тот же разбор получен от gopls во время редактирования. Все исправленные примеры приняли gofmt и компилятор Go 1.27.4. Повторения одной ошибки при разных основаниях чисел или использовании go и defer объединены. [Спецификация Go](https://go.dev/ref/spec) · [gofmt](https://pkg.go.dev/cmd/gofmt)", "",
  "В многострочном литерале и вызове функции для строки с простым значением Alt+Enter предлагает запятую перед переносом. При наличии комментария запятая вставляется перед ним. [Пример на Stack Overflow](https://stackoverflow.com/questions/34956202)", "");
if (fastapiChecks.size) lines.push("## FastAPI", "",
  "Для FastAPI 0.165.0 проверено "+fastapiChecks.size+" ошибок объявления маршрутов, зависимостей и моделей ответа. После исправления исходника повторно запускалась обнаруженная IDE цель FastAPI на Uvicorn и выполнялся запрос к объявленному маршруту. Обе правки литерала префикса APIRouter проверены на результате действия редактора. Для включения роутера с пустыми путём и префиксом доступен разбор примера. [APIRouter](https://fastapi.tiangolo.com/tutorial/bigger-applications/) · [Модели ответа](https://fastapi.tiangolo.com/tutorial/response-model/) · [Разбор пустого пути](https://stackoverflow.com/questions/78828757)", "");
if (uvicornChecks.size) lines.push("## Uvicorn", "",
  "Для Uvicorn "+uvicornVersion+" подтверждено "+uvicornChecks.size+" разных ошибок и предупреждений. Проверка запускает Python-проект через Sreda, получает диагностику через события работающего приложения и после правки проверяет ответ HTTP 200 с ожидаемым телом на локальном порту.",
  "", "Среди проверок есть ошибки импорта, вызова фабрики и отправки ответа ASGI, а также предупреждения о перезагрузке и рабочих процессах. [Настройка Uvicorn](https://uvicorn.dev/settings/) · [Ответ приложения ASGI](https://asgi.readthedocs.io/en/stable/specs/www.html#http) · [Разбор ошибки импорта](https://stackoverflow.com/questions/60819376)", "");
if(modelChecks.size)lines.push("## Pydantic","",
  "Командой запуска Python-проекта проверено "+modelChecks.size+" ошибок валидации, вызова функций и объявления моделей в Pydantic "+modelAudit.version+" (pydantic-core "+modelAudit.core+"). Проверка требует исходной строки проекта, пояснения на двух языках и успешного выполнения исправленного примера. Ещё "+coreChecks.size+" кодов проверены через SchemaValidator и обработчик вывода Sreda. Совпадающие коды учитываются один раз.",
  "", "Для typed-dict-version и frozen_dict_type применяются отдельные интерпретаторы CPython 3.11.18 и 3.15.2. В панели есть пояснение на выбранном языке, выдержка и ссылка на соответствующую редакцию документации. Значение input_value остаётся в исходном журнале процесса. [Ошибки деклараций](https://docs.pydantic.dev/latest/errors/usage_errors/) · [Коды валидации](https://docs.pydantic.dev/latest/errors/validation_errors/) · [Разбор вложенного discriminator](https://stackoverflow.com/questions/77170542)",""); 
if(analyzerChecks.size){
  lines.push("## Анализаторы .NET","",
    "На .NET SDK "+analyzers.sdk+" подтверждено предупреждений — "+analyzerChecks.size+". Для каждого правила собраны две версии C#-файла кнопкой сборки проекта. Проверка требует правильных координат, русского пояснения, английской рекомендации Microsoft и исчезновения исходного предупреждения после исправления. Хеши собранных DLL подтверждают повторную компиляцию.",
    "", "В проверочном проекте правила включены по одному через .editorconfig для соответствующих файлов. При работе с пользовательским проектом состав предупреждений определяют его настройки. Проверены "+[...analyzerChecks].sort().join(", ")+".",
    "", "При LangVersion=12 отдельно проверены "+[...analyzerChecks].filter(c=>analyzers.verified[c].language==="12").join(", ")+". Те же однопараметрические вызовы Task.WhenAll и Task.WaitAll в конфигурации SDK по умолчанию прошли без этих предупреждений. [Выбор перегрузки params в C#](https://learn.microsoft.com/en-us/dotnet/core/compatibility/core-libraries/9.0/params-overloads) · [Настройка анализаторов](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/configuration-options) · [Правило для пустого массива](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/quality-rules/ca1825) · [Пример на Stack Overflow](https://stackoverflow.com/a/58949939)","");
}
if(junitChecks.size){
  lines.push("## JUnit Jupiter","","В Maven и Gradle проверены JUnit Jupiter 5.11.4 и 6.1.3. В каждой конфигурации отдельный тест сверяет версии загруженных API и движка. Ошибка учитывается один раз после проверки исходной позиции, пояснения и успешного выполнения исправленного теста во всех четырёх конфигурациях.",
    "", "Подтверждённые случаи ("+junitChecks.size+"): "+[...junitChecks].sort().map(code=>"`"+code+"`").join(", ")+".",
    "", "Команда «Запустить тесты» также доступна проектам без main. Sreda читает новые отчёты Surefire и Gradle из стандартных каталогов. Если обнаружение тестов остановилось до создания XML, проверяется сообщение самого движка. Когда имя метода потеряно, переход возможен к однозначно найденному тесту или к его классу.",
    "", "Для @RepeatedTest(0) доступна замена на одно повторение. Для сравнения значений панель показывает фактический и ожидаемый результаты и предлагает проверить расчёт. [Утверждения](https://docs.junit.org/6.1.3/writing-tests/assertions.html) · [Параметризованные тесты](https://docs.junit.org/6.1.3/writing-tests/parameterized-classes-and-tests.html) · [Разбор ParameterResolver на Stack Overflow](https://stackoverflow.com/questions/51867650)","");}
if (javacChecks.size) {
  const mavenChecks = Object.entries(javac.maven?.verified ?? {}).filter(([key, proof]) =>
    javacChecks.has(key) && javac.verified[key].severity === "warning" && proof.url === lintManual && paired(proof));
  lines.push("## Сборка Java", "",
    `Обычные Java-проекты проверены той же командой сборки, которую вызывает кнопка IDE. Число подтверждённых диагностик для ${javac.version} — ${javacChecks.size}. Для каждой пары проверяются файл и позиция, сообщение для панели «Проблемы», пояснения на двух языках и сборка исправленного варианта без предупреждений. Каждая категория -Xlint учтена один раз. Ошибки, которые воспроизвели и javac, и JDT LS, учитываются в строке Java один раз.`,
    "", `Для ${mavenChecks.length} категорий отдельно проверен вывод Maven Compiler Plugin ${javac.maven?.version ?? ""}. Проверка требует компиляции каждого файла в обоих прогонах. Sreda распознаёт предупреждения, для которых плагин опускает ключ -Xlint. Повторная проверка тех же случаев через Maven сохраняет прежнее число диагностик Java.`,
    "", "В Windows Sreda задаёт кодировку потоков JVM, чтобы сохранить русские имена файлов и вывод в консоли. Для Maven учитываются уровень сообщения и координаты из журнала компиляции. [Справочник javac](https://docs.oracle.com/en/java/javase/21/docs/specs/man/javac.html#examples-of-using-xlint-keys) · [Обобщённые типы в Java](https://stackoverflow.com/questions/2770321)", "");
}
if (spring) {
  lines.push("## Spring Boot и Spring MVC", "",
    `Проверены запуск Spring Boot и обработка запросов Spring MVC на зависимостях версии Boot ${spring.version}. Подтверждено сценариев запуска — ${springCases("Spring Boot")}, сценариев MVC — ${springCases("Spring MVC")}. Для MVC MockMvc передаёт запрос настоящему DispatcherServlet. После изменения запроса или обработчика проверка требует успешного ответа.`,
    "",`Справочник содержит ${Object.keys(springCatalog.entries).length} настроек с типом из JAR и ссылкой на соответствующее поле в руководстве Spring. Для ${springFields.size} полей отдельный прогон подтвердил ошибку привязки и пояснение Sreda. Для каждого проверенного поля JVM загружает настоящий класс @ConfigurationProperties, читает ошибочный файл, затем читает исправленный и проверяет значение через свойство компонента. Проверки одного поля в разных профилях и форматах не увеличивают счётчик. Подсказки по конфигурации относятся к модулю Spring Boot, который интерпретирует настройку.`,
    "",`Для ${springDefaultFixes} из этих настроек проверена подстановка значения по умолчанию из официальных метаданных. Проверка применяет правку Sreda к тексту файла и сравнивает результат с вариантом, значение которого было прочитано в работающем контексте Spring. Эти исправления входят в число подтверждённых полей. Общая ошибка привязки уже учтена в проверках отдельных полей. Если журнал показывает другую версию Spring Boot, IDE оставляет исходное пояснение инструмента.`,
    "","В приложении изменение настроек может дополнительно зависеть от активного профиля и набора библиотек. Переход к исходному файлу проверяется на сообщениях, в которых Spring указывает Origin. [Механизм анализа сбоев запуска](https://docs.spring.io/spring-boot/reference/features/spring-application.html) · [Официальный справочник настроек](https://docs.spring.io/spring-boot/appendix/application-properties/index.html) · [Маршруты Spring MVC](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-requestmapping.html)","");
}
if (clangWarnings && tidy && fixits) {
  const fileResults = Object.values(fixits.files);
  const optionalWarnings = (lang) =>
    Object.values(clangWarnings.verified[lang]).filter((p) => p.optional)
      .length;
  const tidySkipped = Object.keys(tidy.skipped).length;
  const tidyTested =
    tidySkipped +
    Object.keys(tidy.verified.c).length +
    Object.keys(tidy.verified.cpp).length;
  lines.push(
    "## Проверки C и C++",
    "",
    "| Вид проверки | C | C++ |",
    "|---|---:|---:|",
    ...[
      ["Предупреждения Clang с пояснением при сборке", clangWarnings],
      ["Правила clang-tidy на примерах LLVM", tidy],
      [
        "Проверена конкретная правка clangd через Alt+Enter на уровне протокола",
        fixits,
      ],
    ].map(
      ([label, r]) =>
        "| " +
        label +
        " | " +
        Object.keys(r.verified.c).length +
        " | " +
        Object.keys(r.verified.cpp).length +
        " |",
    ),
    "",
    "Каждая пара предупреждений проходит сборку с повышением предупреждения до ошибки, затем повторный запуск компилятора после исправления. Отдельный прогон проверяет код и справку при редактировании. Проверки clang-tidy явно включаются в тестовом проекте. Пары засчитываются при получении предупреждения в редакторе и успешной компиляции исправленного файла.",
    "",
    `При включённых -Wall и -Wextra дополнительный ключ потребовался для ${optionalWarnings("c")} предупреждений на C и ${optionalWarnings("cpp")} на C++. У clang-tidy проверено ${tidyTested} сочетаний языка и правила. Для ${tidySkipped} из них подтвердить пару на выбранных примерах не удалось. Причины указаны в clang-tidy.json.`,
    "",
    "Для собственных исправлений clangd прогон использует исходные тесты Clang. Из исправного варианта возвращается одна группа исходных правок. Редактор должен показать конкретное исправление, вернуть его через textDocument/codeAction и снять диагностику после применения. Исправленный текст проверяет компилятор. Одна ошибка в нескольких файлах, режимах или путях IDE засчитывается один раз в пределах строки. [Тесты LLVM](https://github.com/llvm/llvm-project/tree/5b10d2d74929eae78912771222c9855af97496f4/clang/test/FixIt) · [Протокол исправлений clangd](https://clangd.llvm.org/extensions#inline-fixes-for-diagnostics)",
    "",
    `Обработано файлов LLVM — ${fileResults.length}. Для ${fileResults.filter((r) => r.cleanBaseline).length} файлов компилятор принял исправленный пример целиком или самостоятельную часть исходника. По каждому файлу результат доступен в clang-fixits.json.`,
    "",
  );
}
if (shellcheck?.editor && counts.has("ShellCheck")) {
  const cases = Object.values(shellcheck.editor);
  lines.push("## Проверка ShellCheck в редакторе", "",
    "На примерах из wiki командная строка дала " + Object.keys(shellcheck.verified).length + " кандидатов. Через Bash Language Server подтверждено " + counts.get("ShellCheck") + ", из них " + cases.filter(c=>c.optional).length + " с включёнными дополнительными проверками. В " + cases.filter(c=>c.nativeFix).length + " случаях сервер вернул текстовую правку и повторный анализ подтвердил её действие. Для примеров с несколькими вхождениями правка применялась к каждому по очереди.",
    "", "В строку Bash входят только подтверждённые редактором примеры с интерпретатором Bash. Коды с одним источником объединяются перед подсчётом. [Официальный справочник ShellCheck](https://www.shellcheck.net/wiki/)", "");
}
if (counts.has("Jenkins Pipeline") && jenkins.nativeCodes) {
  lines.push("## Полнота проверки Jenkins", "",
    "В закреплённой версии плагина обнаружено " + jenkins.nativeCodes.length + " идентификаторов в группах Parser, ModelParser и ModelValidatorImpl. В Sreda на парах файлов подтверждено " + counts.get("Jenkins Pipeline") + ". На " + Object.keys(jenkins.upstream).length + " исходных примерах ValidatorTest воспроизведено хотя бы одно ожидаемое сообщение. Полные и частичные расхождения по примерам перечислены в missedFixtures файла jenkins.json.",
    "", "Анализатор проверяет структуру завершённого декларативного блока pipeline верхнего уровня. Он пропускает блоки, которые используемая грамматика Groovy не разобрала, и оставляет содержимое script и пользовательских шагов плагинам Jenkins. Внешний контроллер не используется. [Тесты Jenkins](https://github.com/jenkinsci/pipeline-model-definition-plugin/blob/6e7193cec599b402ee79ee9afc5b8a417eb43967/pipeline-model-definition/src/test/java/org/jenkinsci/plugins/pipeline/modeldefinition/ValidatorTest.java)", "");
}
if (formatting) {
  if (confirmedFormatOptions.size) {
    const options = [...confirmedFormatOptions.keys()].filter(key => Object.hasOwn(formatCatalog.entries, key));
    const fixes = [...confirmedFormatOptions.values()].filter(proof => proof.fix).length;
    lines.push("## Ошибки в конфигурации clang-format", "",
      "Для clang-format " + formatCatalog.version + " проверены ограничения " + options.length + " именованных параметров. Каждая проверка воспроизводит отказ установленного форматтера, переход к параметру и успешное повторное форматирование после исправления. Для " + fixes + " скалярных значений использовано исправление редактора. Результаты форматирования этих примеров проверены компилятором C++. [Параметры LLVM](https://clang.llvm.org/docs/ClangFormatStyleOptions.html)", "",
      "Опечатки в именах параметров дают один общий случай unknown-key. Нарушения одного и того же ограничения на разных входных значениях повторно не учитываются. При несовпадении версий помогает проверить, когда в LLVM появился параметр. [Разбор на Stack Overflow](https://stackoverflow.com/questions/66426477)", "");
  }
  lines.push(
    "## Форматирование открытого документа",
    "",
    "Прогон передаёт несохранённый текст в функцию форматирования Sreda, сравнивает весь результат с ожидаемым и форматирует его второй раз. Количество ниже показывает воспроизведённые преобразования. В порог диагностик входят только замечания, которые IDE умеет объяснить.",
    "",
    "| Форматтер | Проверено преобразований | Расхождения с ожидаемым результатом |",
    "|---|---:|---:|",
  );
  for (const [tool, proof] of Object.entries(formatting)) {
    lines.push(
      "| [" +
        tool +
        "](" +
        proof.source +
        ") | " +
        Object.keys(proof.verified).length +
        " | " +
        proof.skipped.length +
        " |",
    );
  }
  lines.push("");
}
lines.push(
  "## Повторение проверки",
  "",
  "Для проверки исправлений в интерфейсе укажите в переменной окружения SREDA_PACKAGED_EXE абсолютный путь к собранному исполняемому файлу Sreda. В Windows версия для проверки Ninja находится в release-0.4.28/win-unpacked/Sreda.exe. Интерфейсные тесты сохраняют подтверждения отдельно от прогонов компилятора и компоновщика.",
  "",
    "В корне проекта с установленными инструментами выполните команды ниже. Прогоны сохраняют проверенные случаи и пропуски в каталоге .sreda/diagnostic-audit. Последняя команда возвращает код 1, пока общий прирост от базы 0.4.18 меньше 3 500 различных подтверждённых причин.",
  "",
  "\`\`\`sh",
  "node --import tsx scripts/diagnostics/check-editors.ts",
  "node --import tsx scripts/diagnostics/check-clang-warnings.ts",
  "node --import tsx scripts/diagnostics/check-clang-tidy.ts",
  "node --import tsx scripts/diagnostics/check-clang-fixits.ts",
  "node --import tsx scripts/diagnostics/check-jenkins.ts",
  "node --import tsx scripts/diagnostics/check-builds.ts",
  "node --import tsx scripts/diagnostics/check-spring.ts",
  "node --import tsx scripts/diagnostics/check-junit.ts",
  "node --import tsx scripts/diagnostics/check-junit-engine.ts",
  "node --import tsx scripts/diagnostics/check-spring-properties.ts",
  "node --import tsx scripts/diagnostics/check-javac.ts",
  "node --import tsx scripts/diagnostics/check-java-semantics.ts",
  "node --import tsx scripts/diagnostics/check-formatters.ts",
  "node --import tsx scripts/diagnostics/check-gofmt.ts",
  "node --import tsx scripts/diagnostics/check-stylua.ts",
  "node --import tsx scripts/diagnostics/check-clang-format-options.ts",
  "node --import tsx scripts/diagnostics/check-cpp-classes.ts",
  "node --import tsx scripts/diagnostics/check-cpp-templates.ts",
  "node --import tsx scripts/diagnostics/check-c-flow.ts",
  "node --import tsx scripts/diagnostics/check-c-array.ts",
  "node --import tsx scripts/diagnostics/check-make.ts",
  "pnpm exec playwright test make.spec.ts make-target.spec.ts",
  "node --import tsx scripts/diagnostics/check-ninja.ts",
  "pnpm exec playwright test ninja.spec.ts",
  "node scripts/diagnostics/ninja-evidence.mjs",
  "python scripts/diagnostics/check-ansible-specs.py <ansible_core-2.20.0-py3-none-any.whl>",
  "pnpm exec playwright test ansible.spec.ts go-navigation.spec.ts",
  "pnpm exec playwright test c-flow.spec.ts",
  "pnpm exec playwright test c-array.spec.ts",
  "pnpm exec playwright test cpp-templates.spec.ts",
  "node --import tsx scripts/diagnostics/check-preprocessor.ts",
  "node --import tsx scripts/diagnostics/check-cmake-configure.ts",
  "pnpm exec playwright test cmake-configure.spec.ts",
  "pnpm exec playwright test preprocessor.spec.ts",
  "node --import tsx scripts/diagnostics/check-link-projects.ts",
  "pnpm exec playwright test link-projects.spec.ts",
  "pnpm exec playwright test cpp-classes.spec.ts",
  "node --import tsx scripts/diagnostics/check-roslyn.ts",
  "node --import tsx scripts/diagnostics/check-dotnet-analyzers.ts",
  "node --import tsx scripts/diagnostics/check-manifests.ts",
  "node --import tsx scripts/diagnostics/check-configs.ts",
  "node --import tsx scripts/diagnostics/check-configs.ts --required",
  "node --import tsx scripts/diagnostics/check-config-enums.ts",
  "node --import tsx scripts/diagnostics/check-cmake-policies.ts",
  "node --import tsx scripts/diagnostics/check-aspnet-routing.ts",
  "node --import tsx scripts/diagnostics/check-aspnet-analyzers.ts",
  "node --import tsx scripts/diagnostics/check-maven-model.ts",
  "node --import tsx scripts/diagnostics/check-dotnet-projects.ts",
  "node --import tsx scripts/diagnostics/check-pip.ts",
  "node --import tsx scripts/diagnostics/check-go-modules.ts",
  "node --import tsx scripts/diagnostics/check-ruff.ts",
  "node --import tsx scripts/diagnostics/check-pyright.ts",
  "node --import tsx scripts/diagnostics/check-pyright-projects.ts",
  "node --import tsx scripts/diagnostics/check-ruff-editor.ts",
  "node --import tsx scripts/diagnostics/check-ruff-editor.ts --defaults",
  "node --import tsx scripts/diagnostics/check-shellcheck.ts",
  "node --import tsx scripts/diagnostics/check-shell-syntax.ts",
  "pnpm exec playwright test shell-syntax.spec.ts",
  "node scripts/diagnostics/shell-syntax-evidence.mjs",
  "node --import tsx scripts/diagnostics/check-pydantic.ts",
  "node --import tsx scripts/diagnostics/check-pydantic-models.ts",
  "node --import tsx scripts/diagnostics/check-uvicorn.ts",
  "node --import tsx scripts/diagnostics/check-fastapi.ts",
  "node scripts/diagnostics/audit.mjs --write-report --check",
  "\`\`\`",
  "",
  "Происхождение справочников и редакции источников указаны в [атрибуции](../resources/diagnostics/NOTICE.md). Ссылки на источники схем приведены в [описании снимков](../resources/schemas/NOTICE.md).",
  "",
);
if (process.argv.includes("--write-report"))
  await fs.writeFile("docs/diagnostic-coverage.ru.md", lines.join("\n"));
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({
    newCauses:addedCauses.size,
    keyboardRepairs:stageKeyboard.size,
    target:{minimum:stageMinimum, upper:stageUpper},
    withoutVerifiedPairs:unverified,
    belowBaseline:belowBaseline.map(([scope, expected]) => ({scope, expected, confirmed:counts.get(scope) ?? 0})),
    missingBaselineProofs,
  }, null, 2));
} else {
  console.log(
    "Kubernetes:",
    counts.get("Kubernetes") ?? 0,
    "Ruff:",
    counts.get("Ruff") ?? 0,
    "New verified causes since 0.4.18:", addedCauses.size,
    "With verified keyboard repairs:", stageKeyboard.size,
    "Stage target:", stageMinimum + "–" + stageUpper,
    "Without verified pairs:", unverified.length,
  );
  if (belowBaseline.length) console.log("Below 0.4.18 coverage:", belowBaseline.map(([scope, count]) =>
    scope + " " + (counts.get(scope) ?? 0) + "/" + count).join(", "));
  if (missingBaselineProofs.length) console.log("Missing 0.4.18 proofs:", missingBaselineProofs.length,
    missingBaselineProofs.slice(0, 12).join(", "));
}
if (process.argv.includes("--check") && (addedCauses.size < stageMinimum || belowBaseline.length || missingBaselineProofs.length))
  process.exitCode = 1;
