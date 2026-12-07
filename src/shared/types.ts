import type {
  BuildSystem,
  ProjectLanguage,
  TemplateId,
  LanguageId,
} from "./languages";
import type { JavaProjectOptions } from "./project-options";
import type { DevOpsConfigQuery, DevOpsConnection, DevOpsKubeconfig, DevOpsPreferences, DevOpsQuery, DevOpsSnapshot, DevOpsTunnelStatus } from "./devops";
export type Theme = "system" | "light" | "dark";
export type Locale = "ru" | "en";
export type ToolName =
  | "cmake"
  | "make"
  | "ninja"
  | "clangd"
  | "clang-tidy"
  | "clang-format"
  | "lldb-dap"
  | "codelldb"
  | "git"
  | "ssh"
  | "cc"
  | "cxx"
  | LanguageToolName;
export type LanguageToolName =
  | "python"
  | "java"
  | "javac"
  | "go"
  | "gopls"
  | "gofmt"
  | "dlv"
  | "dotnet"
  | "csharp-ls"
  | "netcoredbg"
  | "lua"
  | "lua-language-server"
  | "stylua"
  | "helm_ls"
  | "helm"
  | "actionlint"
  | "hadolint"
  | "promtool"
  | "docker"
  | "kubectl"
  | "hubble"
  | "shfmt"
  | "shellcheck"
  | "bash";
// Language servers bundled with the app need no executable path setting.
export interface Settings {
  theme: Theme;
  locale: Locale;
  fontSize: number;
  tools: Partial<Record<ToolName | LanguageToolName, string>>;
  recent: string[];
  devops?: DevOpsPreferences;
  cmakePresets?: Record<string,string>;
}
export interface FileEntry {
  name: string;
  path: string;
  directory: boolean;
}
export interface FileContent {
  path: string;
  content: string;
  stamp: number;
  language?: LanguageId;
}
export interface Target {
  name: string;
  kind: string;
  executable?: string;
  manualExecutable?: boolean;
  entry?: string;
  mainClass?: string;
  classpath?: string;
  buildTask?: string;
  linkLibraries?: { name: string; file: string; line: number }[];
}
export interface Workspace {
  root: string;
  name: string;
  buildSystem: BuildSystem;
  template?: TemplateId;
  targets: Target[];
  buildDir: string;
  configurePresets?: string[];
  cmakePreset?: string;
  cmakeConfiguration?: string;
}
export interface DiagnosticLocation {
  path:string;
  relativePath:string;
  line:number;
  column:number;
  message:string;
}
export interface Diagnostic {
  flowFix?: { ru:string; en:string; edits:{ range:{start:{line:number;character:number};end:{line:number;character:number}};newText:string }[] };
  documentLanguage?: string;
  path: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  relatedNotes?: string[];
  relatedLocations?: DiagnosticLocation[];
  nativeFixes?: string[];
  testSourceLine?: string;
  reportedSourceLine?: string;
  instantiationByteColumn?: number;
  linkReplacement?: { from: string; to: string };
  cmakeReplacement?: { from: string; to: string };
  makeEdit?: import("./manifest-edit").ManifestEdit;
  ninjaEdit?: import("./manifest-edit").ManifestEdit;
  defEdit?: import("./manifest-edit").ManifestEdit;
  linkerScriptEdit?: import("./manifest-edit").ManifestEdit;
  linkerScriptInput?: string;
  presetEdit?: import("./manifest-edit").ManifestEdit;
  promEdit?: import("./manifest-edit").ManifestEdit;
  workflowEdit?: import("./manifest-edit").ManifestEdit;
  dockerEdit?: import("./manifest-edit").ManifestEdit;
  helmEdit?: import("./manifest-edit").ManifestEdit;
  buildSourceStamp?: number;
  nativeAdvice?: {explanation:string;action:string};
  severity: "error" | "warning" | "info";
  message: string;
  hint?: string;
  source?: string;
  code?: string | number;
  reference?: import("./diagnostic-help").DiagnosticReference;
  sourceDocumentation?: string;
}
export interface ToolStatus {
  name: ToolName | LanguageToolName;
  path: string | null;
}
export interface GitFile {
  path: string;
  index: string;
  worktree: string;
  originalPath?: string;
}
export interface GitStatus {
  branch: string;
  files: GitFile[];
  error?: string;
}
export interface DebugFrame {
  id: number;
  name: string;
  line: number;
  column: number;
  source?: { path?: string };
}
export interface DebugVariable {
  name: string;
  value: string;
  type?: string;
  variablesReference: number;
}
export interface DebugState {
  status: "idle" | "starting" | "running" | "paused";
  threadId?: number;
  frames: DebugFrame[];
  variables: DebugVariable[];
  reason?: string;
}
export type IDEEvent =
  | {
      type: "output";
      channel: "build" | "run" | "language" | "debug";
      text: string;
    }
  | { type: "diagnostics"; items: Diagnostic[]; reveal?: boolean }
  | { type: "formatDiagnostics"; workspace: string; file: string; items: Diagnostic[]; snapshot?: string }
  | { type: "lsp"; method: string; params: any; server?: string }
  | { type: "terminal"; data: string }
  | { type: "terminalExit"; code: number }
  | { type: "runExit"; code: number | null; signal?: string | null }
  | { type: "debug"; state: DebugState }
  | { type: "theme"; dark: boolean };

export interface GoTestSelection {
  file: string;
  tests: string[];
  benchmarks: string[];
}
export interface IDEApi {
  askAssistant(request:import("./assistant").AssistantRequest):Promise<{answer:string;complete:boolean}>;
  cancelAssistant(id:string):Promise<void>;
  prepareIssueReport(mode:"developer"|"devops"):Promise<{id:string;image:string;direct:boolean}>;
  dismissIssueReport(id:string):Promise<void>;
  submitIssueReport(id:string,note:string):Promise<{url:string;attached:boolean}>;
  openIssueForm(id:string,note:string):Promise<void>;
  openReportedIssue(url:string):Promise<void>;
  openDocumentation(url: string): Promise<void>;
  bootstrap(): Promise<{
    settings: Settings;
    dark: boolean;
    platform: string;
    workspace: Workspace | null;
    unavailableWorkspace?: string;
  }>;
  settings(value: Partial<Settings>): Promise<Settings>;
  tools(): Promise<ToolStatus[]>;
  openWorkspace(path?: string): Promise<Workspace | null>;
  createProject(options: {
    name: string;
    language: ProjectLanguage;
    buildSystem?: BuildSystem;
    template?: TemplateId;
    java?: JavaProjectOptions;
  }): Promise<Workspace | null>;
  tree(path?: string): Promise<FileEntry[]>;
  devopsTopology(query: DevOpsQuery, useProject?: boolean): Promise<DevOpsSnapshot>;
  devopsConfiguration(query: DevOpsConfigQuery, target?: DevOpsQuery): Promise<DevOpsSnapshot>;
  chooseDevOpsKubeconfig(): Promise<DevOpsKubeconfig | null>;
  devopsTunnel(id: string, action?: "start" | "stop"): Promise<DevOpsTunnelStatus>;
  listDevOpsKubeContexts(query: DevOpsQuery): Promise<string[]>;
  testDevOpsKubeConnection(query: DevOpsQuery): Promise<DevOpsConnection>;
  openDevOpsSource(url: string): Promise<void>;
  compareDevOpsMap(config:DevOpsConfigQuery,query:DevOpsQuery):Promise<DevOpsSnapshot>;
  compareDevOpsConfig(config:DevOpsConfigQuery,query:DevOpsQuery,id:string):Promise<{original:string;modified:string}>;
  inspectDevOpsPod(query:DevOpsQuery,request:import("./devops").PodInspection):Promise<import("./devops").PodReport>;
  completePath(file:string,ref:import("./path-reference").PathReference):Promise<{name:string;insert:string;replace:number;directory:boolean}[]>;
  copyRelativePath(file:string):Promise<void>;
  readFile(path: string): Promise<FileContent>;
  writeFile(path: string, content: string, stamp: number): Promise<FileContent>;
  newFile(path: string): Promise<FileContent>;
  openTidyConfig(source?: string): Promise<string>;
  inspectNativeFile(file:string): Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectHelmChart(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectPrometheus(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectPromConfig(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectPromTests(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectPromOperator(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectPromMonitors(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectWorkflow(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectDockerfile(file:string):Promise<{path:string;stamp:number;items:Diagnostic[]}|null>;
  inspectGitLabPipeline(file:string):Promise<{path:string;stamp:number;items:Diagnostic[];partial:boolean}|null>;
  newDirectory(path: string): Promise<string>;
  configure(preset?:string): Promise<Workspace>;
  build(target?: string): Promise<{ code: number; diagnostics: Diagnostic[] }>;
  test(scope?: GoTestSelection): Promise<{ code: number; stdout: string; stderr: string; diagnostics: Diagnostic[] }>;
  addDependency(name: string, version: string): Promise<void>;
  run(target: string, args: string[]): Promise<void>;
  runWrite(data: string): Promise<void>;
  chooseExecutable(target: string): Promise<Workspace>;
  stop(): Promise<void>;
  lspRequest(method: string, params: any): Promise<any>;
  lspNotify(method: string, params: any): Promise<void>;
  format(path: string, content: string, snapshot?: string): Promise<string>;
  terminalStart(): Promise<void>;
  terminalCopy(text: string): Promise<void>;
  terminalWrite(data: string): Promise<void>;
  terminalResize(cols: number, rows: number): Promise<void>;
  gitStatus(): Promise<GitStatus>;
  gitDiff(
    path: string,
    staged: boolean,
  ): Promise<{ original: string; modified: string }>;
  gitStage(paths: string[], stage: boolean): Promise<void>;
  gitApply(patch: string): Promise<void>;
  gitCommit(message: string): Promise<string>;
  gitHistory(): Promise<string>;
  debugStart(
    target: string,
    breakpoints: Record<string, number[]>,
    args: string[],
  ): Promise<void>;
  debugBreakpoints(path: string, lines: number[]): Promise<any>;
  debugCommand(
    command: "continue" | "next" | "stepIn" | "stepOut" | "pause" | "stop",
  ): Promise<void>;
  debugVariables(reference: number): Promise<DebugVariable[]>;
  debugFrame(id: number): Promise<DebugVariable[]>;
  onEvent(listener: (event: IDEEvent) => void): () => void;
}
declare global {
  interface Window {
    sreda: IDEApi;
  }
}
