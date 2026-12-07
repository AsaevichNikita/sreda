import { askAssistant, cancelAssistant } from "./assistant";
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, nativeTheme, shell as electronShell } from "electron";
import { documentationUrls } from "../shared/diagnostic-help";
import { diagnosticExampleUrls } from "../shared/diagnostic-example";
import { isCatalogUrl } from "./diagnostic-catalog";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as pty from "@lydell/node-pty";
import {
  inspectWorkspace,
  fileTree,
  readText,
  writeText,
  within,
  createTemplate,
} from "./workspace";
import { ToolRegistry } from "./tools";
import { ProjectService } from "./project";
import {completePath,windowsPaths} from "./path-completion";
import { LanguageManager } from "./language";
import { formatDocument } from "./format";
import { debugSpec } from "./debug-spec";
import { GitService } from "./git";
import { DebugService } from "./debug";
import { execute } from "./process";
import { createLanguageTemplate } from "./templates";
import { projectTemplates } from "../shared/languages";
import { identifyLanguage } from "./infrastructure";
import { openTidyProfile } from "./tidy-profile";
import { inspectNativeFile } from "./clang-flow";
import {inspectHelm} from "./helm-inspection";
import {inspectPrometheus} from "./prometheus-inspection";
import {inspectPromConfig} from "./prometheus-config";
import {inspectPromTests} from "./prometheus-tests";
import {inspectOperator} from "./prometheus-operator";
import {inspectMonitors} from "./prometheus-monitors";
import {inspectWorkflow} from "./actions-inspection";
import {inspectDockerfile} from "./hadolint";
import {inspectGitLabPipeline} from "./gitlab-pipeline";
import {checkDevOpsQuery, devopsTopology} from "./devops";
import { devopsConfiguration } from "./devops-config";
import { githubSourceUrl } from "./devops-config-files";
import {inspectPod} from "./devops-inspector";
import { IssueReports,githubReportRequest,hasGitHubSession } from "./issue-report";
import { ReportDiagnostics } from "./report-diagnostics";
import { captureReportImage } from "./report-screenshot";
import {compareConfiguration,compareConfigurationMap,renderConfigurationForCluster} from "./devops-compare";
import { DevOpsTunnels, validatedTunnel } from "./devops-tunnels";
import { inspectDevOpsKubeconfig, listDevOpsKubeContexts, testDevOpsKubeConnection } from "./devops-kube-connection";
import type { DevOpsEnvironment, DevOpsPreferences, DevOpsQuery, KubernetesConnection } from "../shared/devops";
import type { IDEApi, IDEEvent, Settings, Workspace } from "../shared/types";

if (process.env.SREDA_USER_DATA)
  app.setPath("userData", process.env.SREDA_USER_DATA);
process.env.SREDA_APP_PATH = app.getAppPath();
process.env.SREDA_STATE_PATH = app.getPath("userData");
let window: BrowserWindow;
let settings: Settings = {
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
};
let project: ProjectService | null = null;
let inspection:AbortController|undefined;
let language: LanguageManager | null = null;
let git: GitService | null = null;
let debug: DebugService | null = null;
let terminal: pty.IPty | null = null;
let startingTerminal: Promise<void> | null = null;
let unavailableWorkspace: string | undefined;
const tools = new ToolRegistry(() => settings);
const reportErrors=new ReportDiagnostics();
const reports=new IssueReports(githubReportRequest);
const emit = (event: IDEEvent) => {
  reportErrors.event(event);
  if (window && !window.isDestroyed())
    window.webContents.send("sreda:event", event);
};
const current = () => {
  if (!project) throw new Error("Open a project first");
  return project;
};
const root = () => current().workspace.root;
let settingsWrites = Promise.resolve();
function saveSettings() {
  const file = path.join(app.getPath("userData"), "settings.json");
  const contents = JSON.stringify(settings, null, 2);
  const pending = settingsWrites.then(async () => {
    await fs.writeFile(file + ".tmp", contents, { mode: 0o600 });
    await fs.rename(file + ".tmp", file);
  });
  settingsWrites = pending.catch(() => {});
  return pending;
}

const projectOperations = new Set<Promise<unknown>>();
const formatRequests = new Map<string,symbol>();
const projectCommands = new Set(["configure", "build", "run", "test", "addDependency", "debugStart"]);
let switchingWorkspace = false;
function closeTerminal() {
  startingTerminal = null;
  const previous = terminal;
  terminal = null;
  previous?.kill();
}
function startTerminal(): Promise<void> {
  if (terminal || switchingWorkspace || window.isDestroyed()) return Promise.resolve();
  if (startingTerminal) return startingTerminal;
  const cwd = root();
  const shell = process.platform === "win32" ? "powershell.exe" : (process.env.SHELL ?? "/bin/bash");
  const pending = tools.environment().then((env) => {
    if (startingTerminal !== pending) return;
    const session = pty.spawn(shell, [], {
      name: "xterm-256color", cwd, cols: 100, rows: 18,
      env: env as Record<string, string>,
    });
    terminal = session;
    session.onData((data) => {
      if (terminal === session) emit({ type: "terminal", data });
    });
    session.onExit((event) => {
      if (terminal !== session) return;
      terminal = null;
      emit({ type: "terminalExit", code: event.exitCode });
    });
  }).finally(() => {
    if (startingTerminal === pending) startingTerminal = null;
  });
  startingTerminal = pending;
  return pending;
}
async function closeWorkspace() {
  inspection?.abort();
  closeTerminal();
  language?.close();
  language = null;
  await debug?.close();
  debug = null;
  await project?.stop();
}
async function openWorkspace(directory: string): Promise<Workspace> {
  const workspace = await inspectWorkspace(directory);
  if (workspace.buildSystem==="cmake") workspace.cmakePreset=settings.cmakePresets?.[workspace.root];
  if (switchingWorkspace) throw new Error("WORKSPACE_SWITCHING");
  switchingWorkspace = true;
  try {
    await Promise.allSettled([...projectOperations]);
    await closeWorkspace();
    reportErrors.reset();reports.clear();
    const owner = new LanguageManager(workspace, tools, emit);
    language = owner;
    project = new ProjectService(workspace, tools, emit, () => owner.refreshCompilationDatabase());
    git = new GitService(workspace.root, tools);
    debug = new DebugService(workspace.root, tools, emit);
    settings.recent = [
      workspace.root,
      ...settings.recent.filter((value) => value !== workspace.root),
    ].slice(0, 8);
    await saveSettings();
    return workspace;
  } finally {
    switchingWorkspace = false;
  }
}

async function runInspection<T>(work:(signal:AbortSignal)=>Promise<T>){
  inspection?.abort();
  const run=new AbortController();
  inspection=run;
  try{return await work(run.signal);}
  catch(error){if(run.signal.aborted)return null;throw error;}
  finally{if(inspection===run)inspection=undefined;}
}

const selectedKubeconfigs = new Set<string>();
const tunnels = new DevOpsTunnels();
function requireKubeconfig(query: DevOpsQuery) {
  if (query?.kubeconfig !== undefined && !selectedKubeconfigs.has(query.kubeconfig))
    throw new Error("DEVOPS_KUBE_CONFIG_UNSELECTED");
}

function devOpsPreferences(value: DevOpsPreferences, restoring = false): DevOpsPreferences {
  const { runtime, kubernetes, environments, activeEnvironment } = value;
  if (runtime !== "docker" && runtime !== "kubernetes")
    throw new Error("Invalid DevOps connection settings");
  const connections = new Set<string>();
  const connection = ({ context, namespace, kubeconfig }: KubernetesConnection): KubernetesConnection => {
    const query = { runtime: "kubernetes", context, namespace, kubeconfig, relay: "", observations: false } as const;
    checkDevOpsQuery(query);
    if (kubeconfig !== undefined) {
      if (typeof kubeconfig !== "string" || !path.isAbsolute(kubeconfig) || kubeconfig.includes("\0"))
        throw new Error("DEVOPS_KUBE_CONFIG_UNSELECTED");
      if (restoring) connections.add(kubeconfig);
      else requireKubeconfig(query);
    }
    return { context, namespace, kubeconfig };
  };
  const preferences: DevOpsPreferences = { runtime, ...(kubernetes && { kubernetes: connection(kubernetes) }) };
  if (environments !== undefined) {
    const valid = (text: unknown, length: number): text is string =>
      typeof text === "string" && text.length <= length && !/[\x00-\x1f]/.test(text);
    const ids = new Set<string>();
    if (!Array.isArray(environments)) throw new Error("DEVOPS_PROFILE_INPUT");
    const profiles: DevOpsEnvironment[] = [];
    for (const profile of environments) {
      const { id, name, workspace, chart, release, valuesFiles, overlay, tunnel } = profile;
      if (!valid(id, 64) || !/^[a-z0-9-]+$/.test(id) || ids.has(id) ||
          !valid(name, 100) || !name.trim() ||
          !Array.isArray(valuesFiles) || valuesFiles.some(file => !valid(file, 1000)) ||
          [chart, release, overlay].some(field => field !== undefined && !valid(field, 1000)) ||
          (workspace && (!valid(workspace.root, 4000) || !path.isAbsolute(workspace.root) || !valid(workspace.branch, 255)))) {
        throw new Error("DEVOPS_PROFILE_INPUT");
      }
      ids.add(id);
      profiles.push({ id, name: name.trim(), connection: connection(profile.connection),
        workspace: workspace ? { root: workspace.root, branch: workspace.branch } : undefined,
        chart, release, valuesFiles: [...valuesFiles], overlay, tunnel: tunnel ? validatedTunnel(tunnel) : undefined });
    }
    if (profiles.length) preferences.environments = profiles;
    if (activeEnvironment && ids.has(activeEnvironment)) preferences.activeEnvironment = activeEnvironment;
  }
  for (const file of connections) selectedKubeconfigs.add(file);
  return preferences;
}

const handlers: Omit<IDEApi, "onEvent"> = {
  askAssistant, cancelAssistant:async id=>cancelAssistant(id),
  prepareIssueReport:async mode=>{
    const [image,direct]=await Promise.all([captureReportImage(window),hasGitHubSession()]);
    return {...reports.prepare(image,app.getVersion(),mode==="devops"?"devops":"developer",reportErrors.snapshot()),direct};
  },
  dismissIssueReport:async id=>reports.clear(id),
  submitIssueReport:(id,note)=>reports.submit(id,note),
  openIssueForm:async(id,note)=>{
    const {image,url}=reports.browser(id,note);
    const png = Uint8Array.from(nativeImage.createFromBuffer(image).toPNG());
    await clipboard.write([new ClipboardItem({"image/png": new Blob([png], {type:"image/png"})})]);
    await electronShell.openExternal(url);
  },
  openReportedIssue:async url=>{
    if(!/^https:\/\/github\.com\/AsaevichNikita\/sreda\/issues\/[1-9]\d*$/.test(url)) throw Error("REPORT_EXPIRED");
    await electronShell.openExternal(url);
  },
  openDocumentation: async (url) => {
      if (!["https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/","https://stackoverflow.com/questions/63540035/check-failed-pods-logs-in-a-kubernetes-cluster"].includes(url) && !documentationUrls.has(url) && !diagnosticExampleUrls.has(url) && !isCatalogUrl(url)) throw new Error("Unknown documentation link");
    await electronShell.openExternal(url);
  },
  bootstrap: async () => ({
    settings,
    dark: nativeTheme.shouldUseDarkColors,
    platform: process.platform,
    workspace: project?.workspace ?? null,
    unavailableWorkspace,
  }),
  settings: async (patch) => {
    if (patch.devops !== undefined) {
      settings.devops = devOpsPreferences(patch.devops);
      tunnels.reconcile(settings.devops.environments ?? []);
    }
    if (patch.theme && ["system", "dark", "light"].includes(patch.theme))
      settings.theme = patch.theme;
    if (patch.locale && ["ru", "en"].includes(patch.locale))
      settings.locale = patch.locale;
    if (patch.fontSize)
      settings.fontSize = Math.min(28, Math.max(10, Number(patch.fontSize)));
    if (patch.tools) {
      settings.tools = patch.tools;
      tools.clear();
      language?.restart();
    }
    nativeTheme.themeSource = settings.theme;
    await saveSettings();
    return settings;
  },
  tools: () => tools.status(),
  openWorkspace: async (directory) => {
    if (!directory) {
      const result = await dialog.showOpenDialog(window, {
        properties: ["openDirectory"],
      });
      if (result.canceled) return null;
      directory = result.filePaths[0];
    }
    return openWorkspace(directory);
  },
  createProject: async (options) => {
    const template = projectTemplates.find(
      (item) =>
        item.id ===
        (options.template ?? `${options.language}-${options.buildSystem}`),
    );
    if (!template) throw new Error("Invalid project template");
    const result = await dialog.showOpenDialog(window, {
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled) return null;
    const directory = await createLanguageTemplate(
      result.filePaths[0],
      options.name,
      template.id,
      options.java,
    );
    const gitExecutable = await tools.find("git");
    if (gitExecutable) await execute(gitExecutable, ["init"], directory);
    return openWorkspace(directory);
  },
  tree: (directory) => fileTree(root(), directory),
  devopsTopology: (query, useProject) => {
    requireKubeconfig(query);
    const root = useProject === false ? undefined : project?.workspace.root;
    return devopsTopology(query,root,root ?? app.getPath("userData"),tools);
  },
  devopsConfiguration: (query, target) => {
    if (!target) return devopsConfiguration(query,project?.workspace.root,tools);
    requireKubeconfig(target);
    return renderConfigurationForCluster(query,target,project?.workspace.root,app.getPath("userData"),tools);
  },
  chooseDevOpsKubeconfig: async () => {
    const result = await dialog.showOpenDialog(window,{title:"Выбрать kubeconfig / Select kubeconfig",properties:["openFile"],
      defaultPath:settings.devops?.environments?.find(profile => profile.id === settings.devops?.activeEnvironment)?.connection.kubeconfig
        ?? settings.devops?.kubernetes?.kubeconfig ?? process.env.KUBECONFIG?.split(path.delimiter)[0] ?? path.join(app.getPath("home"),".kube","config")});
    if(result.canceled || !result.filePaths[0]) return null;
    const value = await inspectDevOpsKubeconfig(result.filePaths[0],app.getPath("userData"),tools);
    selectedKubeconfigs.add(value.file);
    return value;
  },
  listDevOpsKubeContexts: query => {
    requireKubeconfig(query);
    return listDevOpsKubeContexts(query.kubeconfig, app.getPath("userData"), tools);
  },
  devopsTunnel: async (id, action) => {
    const profile = settings.devops?.environments?.find(value => value.id === id);
    if (!profile?.tunnel) throw new Error("DEVOPS_TUNNEL_INPUT");
    if (action === "start") return tunnels.start(id, profile.tunnel, tools, app.getPath("userData"));
    if (action === "stop") tunnels.stop(id);
    return tunnels.status(id);
  },
  testDevOpsKubeConnection: query => {
    requireKubeconfig(query);
    return testDevOpsKubeConnection(query,project?.workspace.root ?? app.getPath("userData"),tools);
  },
  openDevOpsSource: async url => { await electronShell.openExternal(githubSourceUrl(url)); },
  inspectDevOpsPod:(query,request)=>{requireKubeconfig(query);return inspectPod(query,request,app.getPath("userData"),tools);},
  compareDevOpsMap:(config,query)=>{requireKubeconfig(query);return compareConfigurationMap(config,query,project?.workspace.root,app.getPath("userData"),tools);},
  compareDevOpsConfig:(config,query,id)=>{requireKubeconfig(query);return compareConfiguration(config,query,id,project?.workspace.root,app.getPath("userData"),tools);},
  completePath: (file,ref)=>completePath(root(),file,ref),
  copyRelativePath: async file=>{
    const base=root(), relative=path.relative(base,await within(base,file)) || ".";
    clipboard.writeText(windowsPaths(base,process.platform)?relative:relative.split(path.sep).join("/"));
  },
  readFile: async (file) => {
    const result = await readText(root(), file);
    return {
      ...result,
      language: await identifyLanguage(root(), result.path, result.content),
    };
  },
  writeFile: async (file, content, stamp) => {
    const owner = language, value = await writeText(root(), file, content, stamp);
    if (owner === language && path.basename(value.path) === ".clang-tidy") owner?.reloadClangTidy();
    return value;
  },
  openTidyConfig: async source => {
    const owner = language, result = await openTidyProfile(root(),source);
    if (result.created && owner === language) owner?.reloadClangTidy();
    return result.path;
  },
  inspectNativeFile:file=>runInspection(signal=>inspectNativeFile(current().workspace,file,tools,signal)),
  inspectHelmChart:file=>runInspection(async signal=>inspectHelm(root(),file,await tools.require("helm"),signal)),
  inspectWorkflow:file=>runInspection(async signal=>inspectWorkflow(root(),file,await tools.require("actionlint"),signal)),
  inspectDockerfile:file=>runInspection(async signal=>inspectDockerfile(root(),file,await tools.require("hadolint"),signal)),
  inspectGitLabPipeline:file=>runInspection(signal=>inspectGitLabPipeline(root(),file,signal)),
  inspectPrometheus:file=>runInspection(async signal=>inspectPrometheus(root(),file,await tools.require("promtool"),signal)),
  inspectPromConfig:file=>runInspection(async signal=>inspectPromConfig(root(),file,await tools.require("promtool"),signal)),
  inspectPromTests:file=>runInspection(async signal=>inspectPromTests(root(),file,await tools.require("promtool"),signal)),
  inspectPromOperator:file=>runInspection(async signal=>inspectOperator(root(),file,await tools.require("promtool"),signal)),
  inspectPromMonitors:file=>runInspection(signal=>inspectMonitors(root(),file,signal,()=>tools.require("promtool"))),
  newFile: async (file) => {
    file = await within(root(), file);
    await fs.writeFile(file, "", { flag: "wx" });
    return readText(root(), file);
  },
  newDirectory: async (directory) => {
    directory = await within(root(), directory);
    await fs.mkdir(directory);
    return directory;
  },
  configure: async preset => {
    const owner=current(), ws=owner.workspace;
    if (preset!==undefined) {
      if (owner.busy || owner.child || typeof preset!=="string" || !ws.configurePresets ||
          preset!=="" && !ws.configurePresets.includes(preset)) throw new Error("Unavailable CMake configure preset");
      ws.cmakePreset=preset;
      settings.cmakePresets={...settings.cmakePresets,[ws.root]:preset};
      await saveSettings();
    }
    return owner.configure();
  },
  build: (target) => current().build(target),
  test: (scope) => current().test(scope),
  addDependency: (name, version) => current().addDependency(name, version),
  run: (target, args) => current().run(target, args),
  runWrite: async (data) => {
    current().input(data);
  },
  chooseExecutable: async (target) => {
    const workspace = current().workspace;
    const result = await dialog.showOpenDialog(window, {
      defaultPath: workspace.root,
      properties: ["openFile"],
    });
    if (!result.canceled) {
      const item = workspace.targets.find((value) => value.name === target);
      if (item) { item.executable = result.filePaths[0]; item.manualExecutable = true; }
    }
    return workspace;
  },
  stop: async () => {
    inspection?.abort();
    await project?.stop();
    await debug?.close();
  },
  lspRequest: async (method, params) => {
    const allowed = [
      "textDocument/completion",
      "completionItem/resolve",
      "textDocument/hover",
      "textDocument/definition",
      "textDocument/implementation",
      "textDocument/references",
      "textDocument/formatting",
      "textDocument/documentSymbol",
      "textDocument/codeLens",
      "textDocument/signatureHelp",
      "textDocument/codeAction",
      "codeAction/resolve",
    ];
    if (!allowed.includes(method))
      throw new Error("Unsupported language request");
    if (params.textDocument?.uri)
      await within(root(), fileURLToPath(params.textDocument.uri));
    if (params.uri) await within(root(), fileURLToPath(params.uri));
    return language?.request(method, params);
  },
  lspNotify: async (method, params) => {
    if (
      ![
        "textDocument/didOpen",
        "textDocument/didChange",
        "textDocument/didClose",
        "textDocument/didSave",
      ].includes(method)
    )
      throw new Error("Unsupported language notification");
    if (params.textDocument?.uri)
      await within(root(), fileURLToPath(params.textDocument.uri));
    await language?.notify(method, params);
  },
  format: async (file, content, snapshot) => {
    file = await within(root(), file);
    const workspace = root();
    const session = project, request = Symbol();
    formatRequests.set(file,request);
    try {
      return await formatDocument(file, content, workspace, tools, language!, items => {
        if (project === session && formatRequests.get(file) === request)
          emit({type:"formatDiagnostics",workspace,file,items,snapshot});
      });
    } finally {
      if (formatRequests.get(file) === request) formatRequests.delete(file);
    }
  },
  terminalStart: startTerminal,
  terminalCopy: async (text) => {
    if (typeof text !== "string") throw new TypeError("Expected terminal selection text");
    if (text) await clipboard.writeText(text);
  },
  terminalWrite: async (data) => {
    const owner = project;
    if (startingTerminal) await startingTerminal;
    if (project === owner) terminal?.write(data);
  },
  terminalResize: async (cols, rows) => {
    if (cols > 0 && rows > 0 && cols < 1000 && rows < 1000)
      terminal?.resize(cols, rows);
  },
  gitStatus: async () => {
    current();
    return git!.status();
  },
  gitDiff: async (file, staged) => {
    current();
    return git!.diff(file, staged);
  },
  gitStage: async (files, stage) => {
    current();
    await git!.stage(files, stage);
  },
  gitApply: async (patch) => {
    current();
    if (patch.length > 2_000_000) throw new Error("Patch is too large");
    await git!.apply(patch);
  },
  gitCommit: async (message) => {
    current();
    return git!.commit(message);
  },
  gitHistory: async () => {
    current();
    return git!.history();
  },
  debugStart: async (target, breakpoints, args) => {
    for (const file of Object.keys(breakpoints)) await within(root(), file);
    const result = await current().build(target);
    if (result.code !== 0) throw new Error("BUILD_FAILED");
    await debug!.startSpec(
      await debugSpec(current(), tools, language!, target, args),
      breakpoints,
    );
  },
  debugBreakpoints: async (file, lines) => {
    await within(root(), file);
    return debug?.breakpoints(file, lines);
  },
  debugCommand: async (command) => {
    await debug?.command(command);
  },
  debugVariables: async (reference) =>
    (await debug?.variables(reference)) ?? [],
  debugFrame: async (id) => (await debug?.frame(id)) ?? [],
};

app.whenReady().then(async () => {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  try {
    settings = {
      ...settings,
      ...JSON.parse(
        await fs.readFile(
          path.join(app.getPath("userData"), "settings.json"),
          "utf8",
        ),
      ),
    };
  } catch {
    /* first launch */
  }
  if (settings.devops) {
    try { settings.devops = devOpsPreferences(settings.devops, true); }
    catch { delete settings.devops; }
  }
  nativeTheme.themeSource = settings.theme;
  const rendererFile = path.join(__dirname, "renderer", "index.html");
  const devOrigin = "http://127.0.0.1:5173";
  const useDevServer = !app.isPackaged && process.env.SREDA_DEV_URL === devOrigin;
  const trustedRenderer = useDevServer ? devOrigin + "/" : pathToFileURL(rendererFile).href;
  window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 900,
    minHeight: 600,
    title: "Sreda",
    icon: path.join(app.getAppPath(), "resources", "sreda-icon.png"),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#29292e" : "#eeedf3",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });
  // Electron skips window-all-closed when quit is requested directly. The
  // window's closed event also runs then, after any unsaved-edits prompt.
  window.on("closed", closeTerminal);
  window.on("closed", () => tunnels.close());
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-frame-navigate", event => event.preventDefault());
  window.webContents.on("will-redirect", event => event.preventDefault());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  const session = window.webContents.session;
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  ipcMain.handle("sreda", async (event, method: string, args: unknown[]) => {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      event.senderFrame?.url !== trustedRenderer ||
      typeof method !== "string" ||
      !Object.hasOwn(handlers, method) ||
      !Array.isArray(args)
    )
      throw new Error("Invalid IPC request");
    const track = projectCommands.has(method);
    if (track && switchingWorkspace) throw new Error("WORKSPACE_SWITCHING");
    try{
      const result=(handlers[method as keyof typeof handlers] as (...args:any[])=>any)(...args);
      if(!track)return await result;
      projectOperations.add(result);
      try{return await result;}finally{projectOperations.delete(result);}
    }catch(error){reportErrors.rejected(method,error);throw error;}
  });
  nativeTheme.on("updated", () =>
    emit({ type: "theme", dark: nativeTheme.shouldUseDarkColors }),
  );
  const startupDirectory = process.env.SREDA_WORKSPACE || settings.recent?.[0];
  if (startupDirectory) {
    try {
      await openWorkspace(startupDirectory);
    } catch {
      unavailableWorkspace = startupDirectory;
    }
  }
  if (useDevServer) await window.loadURL(trustedRenderer);
  else await window.loadFile(rendererFile);
  window.show();
});
app.on("window-all-closed", () => {
  void Promise.allSettled([closeWorkspace(), settingsWrites]).then(() => app.quit());
});
