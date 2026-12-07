import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import {
  FolderOpen,
  Files,
  GitBranch,
  Bug,
  Settings2,
  Keyboard,
  Play,
  Square,
  Hammer,
  RefreshCw,
  FilePlus,
  ChevronRight,
  ChevronDown,
  FileCode2,
  Folder,
  X,
  Plus,
  Minus,
  WrapText, ListEnd, Maximize2, Minimize2, Eraser,
  Check,
  TerminalSquare,
  Search,
  Command,
  CircleAlert,
  TriangleAlert,
  CircleCheck,
  ArrowDownToLine,
  StepForward,
  ArrowDown,
  ArrowUp,
  Pause,
  SlidersHorizontal,
  Wrench,
  SunMoon,
  ListTree, Crosshair, ChevronsDownUp, TestTubeDiagonal, ArrowLeftRight, ScanSearch, Waypoints,
  Code2, GitCompare, Network,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  DebugState,
  DebugVariable,
  Diagnostic,
  FileContent,
  FileEntry,
  GitStatus,
  Settings,
  ToolStatus,
  IDEEvent,
  GoTestSelection,
  Workspace,
} from "../shared/types";
import { translate, type TextKey } from "./i18n";
import { Editor, revealEditorLocation, type EditorHandle } from "./Editor";
import { readGoTargets, goSelection, type GoTestTarget } from "./go-test-targets";
import { ProjectContextMenu } from "./ProjectContextMenu";
import { appKeys, editorKeys, matchesKey } from "../shared/keymap";
import {
  infrastructureProfile,
  infrastructureNames,
} from "../shared/infrastructure";
import {
  requestQuickFixes,
  applyQuickFix,
  type QuickFixes,
} from "./quick-fixes";
import { javaActionTitle } from "../shared/java-semantic-help";
import { Terminal } from "./Terminal";
import { AssistantChat } from "./AssistantChat";
import type { DevOpsSnapshot } from "../shared/devops";
import { DiffView } from "./DiffView";
import {
  isCpp,
  monaco,
  formatSnapshot,
  hasLanguageService,
  serverName,
  displayLanguage,
} from "./monaco";
import {
  projectTemplates,
  languageNames,
  buildSystemNames,
  type ProjectLanguage,
  type TemplateId,
} from "../shared/languages";
import { diagnosticHint } from "../shared/diagnostic-hints";
import { ReportIssue } from "./ReportIssue";
import { actionError } from "../shared/action-error";
import { errorMessage } from "../shared/error-message";
import { diagnosticHelp } from "../shared/diagnostic-help";
import { diagnosticExample } from "../shared/diagnostic-example";
import { javaTemplate } from "../shared/project-options";
import { DiagnosticExplanation } from "./DiagnosticExplanation";
import { DevOpsWorkspace } from "./DevOpsWorkspace";
import { WorkbenchDialog } from "./WorkbenchDialog";
import appIcon from "../../resources/sreda-icon.png";
import { version as appVersion } from "../../package.json";

type Tab = FileContent & { saved: string };
type Panel = "output" | "problems" | "terminal" | "languageLog";
type Side = "project" | "git" | "debug";
const dockSize = { min: 228, initial: 290, max: 420 };
type Modal =
  | "settings"
  | "shortcuts"
  | "commands"
  | "create"
  | "newFile"
  | "newDirectory"
  | "args"
  | "dependencies"
  | "quickfix"
  | null;
const basename = (value: string) => value.split(/[\\/]/).pop() ?? value;
const api = window.sreda;

export function App() {
  const [settings, setSettings] = useState<Settings>({
    theme: "system",
    locale: "ru",
    fontSize: 14,
    tools: {},
    recent: [],
  });
  const [settingsReady, setSettingsReady] = useState(false);
  const [systemDark, setSystemDark] = useState(true);
  const [platform, setPlatform] = useState("win32");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [compareFile,setCompareFile]=useState<{path:string; line:number}|null>(null);
  const [mode, setMode] = useState<"developer"|"devops">("developer");
  const [tree, setTree] = useState<FileEntry[]>([]);
  const [treeRevision, setTreeRevision] = useState(0);
  const [revealDirectory, setRevealDirectory] = useState("");
  const [treeGeneration,setTreeGeneration]=useState(0);
  const [treeMenu, setTreeMenu] = useState<{
    path:string;
    x: number;
    y: number;
    directory: string;
  } | null>(null);
  const [chatOpen,setChatOpen]=useState(false);
  const [chatMap,setChatMap]=useState<DevOpsSnapshot|null>(null);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const devOpsDrafts = useMemo(() => tabs
    .filter(tab => tab.content !== tab.saved && /\.(?:ya?ml|json|tpl)$/i.test(tab.path))
    .map(tab => ({ path: tab.path, content: tab.content })), [tabs]);
  const [active, setActive] = useState("");
  const [side, setSide] = useState<Side>("project");
  const [dockWidth, setDockWidth] = useState(dockSize.initial);
  const dockDrag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const [panel, setPanel] = useState<Panel>("output");
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelMaximized, setPanelMaximized] = useState(false);
  const [logOptions, setLogOptions] = useState({
    output: { wrap: true, follow: true },
    languageLog: { wrap: true, follow: true },
  });
  const scrollPositions = useRef({ output: 0, languageLog: 0 });
  const logPanel = panel === "output" || panel === "languageLog" ? panel : undefined;
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState<TextKey | null>(null);
  const [status, setStatus] = useState<TextKey>("ready");
  const [output, setOutput] = useState("");
  const [languageLog, setLanguageLog] = useState("");
  const [buildDiagnostics, setBuildDiagnostics] = useState<Diagnostic[]>([]);
  const [flowReports,setFlowReports] = useState<Record<string,{stamp:number;items:Diagnostic[]}>>({});
  const inspectionRequest=useRef(0);
  const [formatDiagnostics, setFormatDiagnostics] = useState<Record<string, Extract<IDEEvent, {type:"formatDiagnostics"}>>>({});
  const [codeDiagnostics, setCodeDiagnostics] = useState<
    Record<string, Diagnostic[]>
  >({});
  const [notification, setNotification] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [quickFixes, setQuickFixes] = useState<QuickFixes | null>(null);
  const [fixLoading, setFixLoading] = useState(false);
  const [toolStatus, setToolStatus] = useState<ToolStatus[]>([]);
  const [git, setGit] = useState<GitStatus>({ branch: "", files: [] });
  const [commitMessage, setCommitMessage] = useState("");
  const [history, setHistory] = useState("");
  const [diff, setDiff] = useState<{
    path: string;
    original: string;
    modified: string;
    staged: boolean;
    baseline?: string;
    assistant?: boolean;
  } | null>(null);
  const [debug, setDebug] = useState<DebugState>({
    status: "idle",
    frames: [],
    variables: [],
  });
  const [breakpoints, setBreakpoints] = useState<Record<string, number[]>>({});
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [projectName, setProjectName] = useState("hello-world");
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectLanguage, setProjectLanguage] =
    useState<ProjectLanguage>("cpp");
  const [projectTemplate, setProjectTemplate] =
    useState<TemplateId>("cpp-cmake");
  const [javaFramework, setJavaFramework] = useState<"console" | "spring">("console");
  const [javaBuild, setJavaBuild] = useState<"maven" | "gradle" | "gradle-kotlin">("maven");
  const [newFileName, setNewFileName] = useState("");
  const [newItemDirectory, setNewItemDirectory] = useState("");
  const [packageName, setPackageName] = useState("");
  const [packageVersion, setPackageVersion] = useState("");
  const [query, setQuery] = useState("");
  const [runArgs, setRunArgs] = useState("");
  const [programInput, setProgramInput] = useState("");
  const [pending, setPending] = useState<(() => void) | null>(null);
  const handle = useRef<EditorHandle>({ editor: null });
  const latest = useRef<any>({});
  const saveQueue = useRef(Promise.resolve());
  const outputElement = useRef<HTMLPreElement>(null);
  const t = translate(settings.locale);
  const dark =
    settings.theme === "system" ? systemDark : settings.theme === "dark";
  const file = tabs.find((value) => value.path === active);
  const nativeFile=file && (file.language==="c" || file.language==="cpp") ? file : undefined;
  const helmFile=file && (file.language==="helm" || /(?:^|[\\/])Chart\.yaml$/.test(file.path))?file:undefined;
  const profile=file && infrastructureProfile(file.path,file.content);
  const inspector=profile==="prometheus-rules"?{label:"inspectPrometheus",busy:"inspectingPrometheus",run:api.inspectPrometheus} as const:
    profile==="prometheus"?{label:"inspectPromConfig",busy:"inspectingPromConfig",run:api.inspectPromConfig} as const:
    profile==="prometheus-tests"?{label:"inspectPromTests",busy:"inspectingPromTests",run:api.inspectPromTests} as const:
    profile==="prometheus-operator"?{label:"inspectPromOperator",busy:"inspectingPromOperator",run:api.inspectPromOperator} as const:
    profile==="prometheus-monitors"?{label:"inspectPromMonitors",busy:"inspectingPromMonitors",run:api.inspectPromMonitors} as const:
    profile==="github-workflow"?{label:"inspectWorkflow",busy:"inspectingWorkflow",run:api.inspectWorkflow} as const:
    profile==="dockerfile"?{label:"inspectDockerfile",busy:"inspectingDockerfile",run:api.inspectDockerfile} as const:
    profile==="gitlab-ci"?{label:"inspectGitLabPipeline",busy:"inspectingGitLabPipeline",run:api.inspectGitLabPipeline} as const:
    helmFile?{label:"inspectHelm",busy:"inspectingHelm",run:api.inspectHelmChart} as const:
    nativeFile?{label:"inspectNative",busy:"inspectingNative",run:api.inspectNativeFile} as const:undefined;
  const goTestFile=file?.path.endsWith("_test.go")?file:undefined;
  const [goIndex,setGoIndex]=useState<{path:string;text:string;targets:GoTestTarget[]}|null>(null);
  const goTargets=goIndex && goIndex.path===goTestFile?.path && goIndex.text===goTestFile.content ? goIndex.targets : [];
  useEffect(()=>{
    if(!goTestFile)return;
    const {path,content}=goTestFile;
    let cancelled=false;
    const timer=setTimeout(()=>void readGoTargets(api,path).then(targets=>{
      if(!cancelled)setGoIndex({path,text:content,targets});
    }).catch(()=>{if(!cancelled)setGoIndex(null);}),250);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[goTestFile?.path,goTestFile?.content]);
  function editorCommand(id:string){
    const editor=handle.current.editor;
    if(!editor?.getModel())return;
    editor.focus();
    editor.trigger("toolbar",id,{});
  }
  async function runGoTest(line?:number){
    if(!goTestFile || busy)return;
    const path=goTestFile.path;
    const model=handle.current.editor?.getModel(),version=model?.getVersionId();
    const targets=goTargets.length?goTargets:await readGoTargets(api,path);
    if(model!==handle.current.editor?.getModel() || model?.getVersionId()!==version)return;
    const selection=goSelection(path,targets,line);
    if(!selection)throw new Error(settings.locale==="ru"?"gopls не нашёл в этом файле тестов Test или бенчмарков Benchmark.":"gopls found no Test or Benchmark functions in this file.");
    await buildAction("test",selection);
  }
  async function switchGoFile(){
    if(!file?.path.endsWith(".go"))return;
    const name=basename(file.path), dir=file.path.slice(0,-name.length);
    const other=name.endsWith("_test.go")?name.slice(0,-8)+".go":name.slice(0,-3)+"_test.go";
    const match=(await api.tree(dir)).find(entry=>!entry.directory && entry.name===other);
    if(!match)throw new Error((settings.locale==="ru"?"В этом пакете нет файла ":"This package has no file named ")+other);
    await openFile(match.path);
  }
  const toolDiagnostics = useMemo(() => [...buildDiagnostics, ...Object.entries(flowReports).flatMap(([file,report])=>{
    const current=(path:string,stamp:number|undefined)=>{
      const tab=tabs.find(t=>t.path===path);
      return !tab || tab.stamp===stamp && tab.content===tab.saved;
    };
    return current(file,report.stamp) ? report.items.filter(item=>current(item.path,item.buildSourceStamp)) : [];
  }), ...Object.values(formatDiagnostics).flatMap(report => {
    const model = monaco.editor.getModel(monaco.Uri.file(report.file));
    if (!report.snapshot || (model && formatSnapshot(model) === report.snapshot)) return report.items;
    // An error in an external style file belongs to that file's own contents.
    return report.items.filter(item => item.path !== report.file);
  })], [buildDiagnostics, flowReports, formatDiagnostics, tabs]);
  const diagnostics = useMemo(() => {
    const seen = new Set<string>();
    return [...toolDiagnostics, ...Object.values(codeDiagnostics).flat()].filter(item => {
      const file = item.path ? monaco.Uri.file(item.path).toString() : item.source;
      const key = JSON.stringify([file, item.line, item.column, item.message]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [toolDiagnostics, codeDiagnostics]);
  const errorCount = diagnostics.filter(
    (item) => item.severity === "error",
  ).length;
  const warningCount = diagnostics.filter(
    (item) => item.severity === "warning",
  ).length;
  const fileDiagnostics = useMemo(() => {
    if (!file) return [];
    const uri = monaco.Uri.file(file.path).toString();
    return diagnostics.filter(item => item.path && monaco.Uri.file(item.path).toString() === uri);
  }, [file?.path, diagnostics]);
  const lineDiagnostics = fileDiagnostics.filter(item =>
    item.line <= cursor.line && (item.endLine ?? item.line) >= cursor.line);
  const cursorDiagnostic = lineDiagnostics.find(item =>
    (item.line < cursor.line || item.column <= cursor.column) &&
    ((item.endLine ?? item.line) > cursor.line || cursor.column <= (item.endColumn ?? item.column))) ??
    lineDiagnostics.sort((a,b) => Math.abs(a.column-cursor.column) - Math.abs(b.column-cursor.column))[0];

  function error(value: unknown) {
    const message = errorMessage(value);
    const fixErrors: Record<string, TextKey> = {
      FIX_UNSUPPORTED: "fixUnsupported",
      FIX_OPEN_FILES: "fixOpenFiles",
      FIX_STALE: "fixStale",
      RUN_TARGET_MISSING: "noRunnableTarget",
      WORKSPACE_SWITCHING: "switchingWorkspace",
    };
    if (fixErrors[message]) {
      const infrastructure = workspace?.template?.startsWith("devops-") ||
        tree.some(entry => infrastructureProfile(entry.path)) ||
        tabs.some(tab => infrastructureProfile(tab.path, tab.content));
      setNotification(t(message === "RUN_TARGET_MISSING" && workspace?.buildSystem === "none" && infrastructure ? "noInfrastructureRun" : fixErrors[message]));
      return;
    }
    const tool = /TOOL_MISSING:([\w+-]+)/.exec(message)?.[1];
    setNotification(
      tool
        ? `${t("toolMissing")}: ${tool}. ${t("toolMissingText")}`
        : message.includes("EXECUTABLE_MISSING")
          ? t("executableMissing")
          : message.includes("BUILD_FAILED")
            ? t("buildFailed")
            : message.includes("File changed on disk")
              ? t("saveConflict")
              : actionError(value, settings.locale),
    );
  }
  const safely = (action: () => Promise<unknown>) => void action().catch(error);
  const openToolSettings = () => {
    setModal("settings");
    safely(async () => setToolStatus(await api.tools()));
  };
  async function showQuickFixes() {
    const editor = handle.current.editor;
    const model=editor?.getModel();
    if (!editor || !model) return;
    if (!hasLanguageService(model.uri.fsPath,model.getLanguageId()) && !fileDiagnostics.length) return;
    setQuickFixes(null);
    setFixLoading(true);
    setModal("quickfix");
    try {
      const savedStamp=file && monaco.Uri.file(file.path).toString()===model.uri.toString() && file.saved.replaceAll("\r\n","\n")===model.getValue(monaco.editor.EndOfLinePreference.LF)?file.stamp:undefined;
      setQuickFixes(await requestQuickFixes(editor, api, toolDiagnostics,savedStamp));
    } finally {
      setFixLoading(false);
    }
  }
  async function useQuickFix(action: any) {
    if (!quickFixes) return;
    setFixLoading(true);
    try {
      const models = await applyQuickFix(quickFixes, action, api);
      setTabs((tabs) =>
        tabs.map((tab) => {
          const model = models.find(
            (model) =>
              model.uri.toString() === monaco.Uri.file(tab.path).toString(),
          );
          return model ? { ...tab, content: model.getValue() } : tab;
        }),
      );
      for (const model of models) {
        if (model !== handle.current.editor?.getModel())
          await api.lspNotify("textDocument/didChange", {
            textDocument: {
              uri: model.uri.toString(),
              version: model.getVersionId(),
            },
            contentChanges: [{ text: model.getValue() }],
          });
      }
      setModal(null);
      requestAnimationFrame(() => handle.current.editor?.focus());
    } finally {
      setFixLoading(false);
    }
  }
  async function refreshTree() {
    setTree(await api.tree());
    setTreeRevision((value) => value + 1);
  }
  function showTreeMenu(event: MouseEvent, entry?: FileEntry) {
    if (!workspace || side !== "project") return;
    event.preventDefault();
    event.stopPropagation();
    const rectangle = event.currentTarget.getBoundingClientRect();
    setTreeMenu({
      path:entry?.path??workspace.root,
      x: event.clientX || rectangle.left + 24,
      y: event.clientY || rectangle.top + 24,
      directory: entry
        ? entry.directory
          ? entry.path
          : entry.path.replace(/[\\/][^\\/]+$/, "")
        : workspace.root,
    });
  }
  function newItem(kind: "newFile" | "newDirectory", directory: string) {
    setTreeMenu(null);
    setNewItemDirectory(directory);
    setNewFileName("");
    setModal(kind);
  }
  async function refreshGit() {
    setGit(await api.gitStatus());
  }
  function setWorkspaceState(value: Workspace) {
    setWorkspace(value);
    setTarget((previous) =>
      value.targets.some((item) => item.name === previous)
        ? previous
        : (value.targets.find((item) => item.kind === "EXECUTABLE")?.name ??
          value.targets[0]?.name ??
          ""),
    );
  }
  async function activate(value: Workspace | null) {
    if (!value) return;
    setChatOpen(false);setChatMap(null);
    for (const model of monaco.editor.getModels()) model.dispose();
    setTabs([]);
    setActive("");
    setPanelMaximized(false);
    scrollPositions.current = { output: 0, languageLog: 0 };
    setDiff(null);
    setOutput("");
    setBuildDiagnostics([]);
    inspectionRequest.current++;
    setFlowReports({});
    setFormatDiagnostics({});
    setCodeDiagnostics({});
    setBreakpoints({});
    setStatus("ready");
    // Opening a folder also discovers its build targets. A Run click between
    // the first render and that discovery would start a second configure.
    if (value.buildSystem !== "none") setBusy("configuring");
    setWorkspaceState(value);
    setSide("project");
    try {
      setTree(await api.tree());
      setSettings((await api.bootstrap()).settings);
      await refreshGit();
      if (value.buildSystem !== "none") await configure(undefined, false);
    } catch (error) {
      setBusy(null);
      throw error;
    }
  }
  function guard(action: () => void) {
    if (tabs.some((value) => value.content !== value.saved))
      setPending(() => action);
    else action();
  }
  async function openFile(path: string, line?: number, column = 1) {
    const uri = monaco.Uri.file(path).toString();
    const open = latest.current.tabs.find((tab: Tab) => monaco.Uri.file(tab.path).toString() === uri);
    if (open) path = open.path;
    else {
      const value = await api.readFile(path);
      setTabs((previous) =>
        previous.some((item) => item.path === value.path)
          ? previous
          : [...previous, { ...value, saved: value.content }],
      );
      path = value.path;
    }
    handle.current.pendingLocation = line === undefined ? undefined : {uri:monaco.Uri.file(path).toString(),lineNumber:line,column};
    setActive(path);
    setPanelMaximized(false);
    setDiff(null);
    revealEditorLocation(handle.current);
  }
  function saveAll() {
    const root = latest.current.workspace?.root;
    const save = saveQueue.current.then(async () => {
      if (!root || latest.current.workspace?.root !== root) return;
      for (const tab of latest.current.tabs as Tab[]) {
        const model = monaco.editor.getModel(monaco.Uri.file(tab.path));
        // Monaco sees typed characters before React commits the tab state.
        // Untouched models can normalize line endings when they are opened.
        const content = model && model.getVersionId() > 1 ? model.getValue() : tab.content;
        if (content === tab.saved) continue;
        const saved = await api.writeFile(tab.path, content, tab.stamp);
        if (latest.current.workspace?.root !== root) return;
        const markSaved = (previous: Tab[]) => previous.map(value =>
          value.path === saved.path && value.stamp === tab.stamp
            ? { ...value, stamp: saved.stamp, saved: saved.content }
            : value,
        );
        // A queued Run can start before React commits the new file timestamp.
        latest.current.tabs = markSaved(latest.current.tabs);
        setTabs(markSaved);
        if (hasLanguageService(saved.path, tab.language))
          void api.lspNotify("textDocument/didSave", {
            textDocument: { uri: monaco.Uri.file(saved.path).toString() },
          }).catch(reason => {
            setLanguageLog(value => (value + String(reason) + "\n").slice(-250000));
          });
      }
      if (latest.current.workspace?.root === root) await refreshGit();
    });
    // Report the error to this caller while allowing a later save to retry.
    saveQueue.current = save.catch(() => {});
    return save;
  }
  async function inspectFile() {
    if (!workspace || !file || !inspector || busy) return;
    const id=++inspectionRequest.current, root=workspace.root, path=file.path;
    setBusy(inspector.busy);
    try {
      await saveAll();
      if (latest.current.workspace?.root!==root || inspectionRequest.current!==id) return;
      const report=await inspector.run(path);
      if (latest.current.workspace?.root!==root || inspectionRequest.current!==id) return;
      if (!report) {setStatus("ready");return;}
      setFlowReports(previous=>({...previous,[report.path]:report}));
      setPanel("problems"); setPanelOpen(true);
      setStatus(report.items.length ? "inspectionFound" : "partial" in report && report.partial ? "inspectionPartial" : "inspectionClean");
    } finally {
      if (inspectionRequest.current===id) setBusy(null);
    }
  }
  async function configure(preset?:string, reveal = true) {
    setBusy("configuring");
    if (reveal) {
      setPanelOpen(true);
      setPanel("output");
    }
    try {
      await saveAll();
      setWorkspaceState(await api.configure(preset));
      setStatus("ready");
    } catch (failure) {
      const current=(await api.bootstrap()).workspace;
      if (current) setWorkspaceState(current);
      throw failure;
    } finally {
      setBusy(null);
    }
  }
  async function buildAction(kind: "build" | "run" | "debug" | "test", selection?:GoTestSelection) {
    if (busy) return;
    setBusy("building");
    setPanelOpen(true);
    setPanel("output");
    setNotification("");
    try {
      await saveAll();
      let selected = target;
      if (kind !== "test" && !workspace?.targets.length) {
        const value = await api.configure();
        setWorkspaceState(value);
        selected =
          value.targets.find((item) => item.kind === "EXECUTABLE")?.name ??
          value.targets[0]?.name ??
          "";
      }
      if (kind === "test") {
        const result = await api.test(selection);
        const failures = result.diagnostics.some((issue) => issue.severity === "error");
        setStatus(result.code === 0 && !failures ? "success" : "failed");
        if (failures) setPanel("problems");
      } else if (kind === "build") {
        const result = await api.build(selected || undefined);
        setStatus(result.code === 0 ? "success" : "failed");
        if (result.code !== 0) setPanel("problems");
      } else if (kind === "run") {
        setStatus("running");
        await api.run(selected, runArgs.split("\n").filter(Boolean));
      } else {
        setSide("debug");
        await api.debugStart(
          selected,
          breakpoints,
          runArgs.split("\n").filter(Boolean),
        );
      }
      const value = (await api.bootstrap()).workspace;
      if (value) setWorkspaceState(value);
      await refreshTree();
    } catch (failure) {
      setStatus("failed");
      throw failure;
    } finally {
      setBusy(null);
    }
  }
  async function format() {
    const editor = handle.current.editor,
      model = editor?.getModel();
    if (!editor || !model || !file) return;
    if (hasLanguageService(file.path, model.getLanguageId())) {
      try {
        await editor.getAction("editor.action.formatDocument")?.run();
      } catch {
        const source = model.getValue(), snapshot = formatSnapshot(model);
        const content = await api.format(file.path, source, snapshot);
        if (editor.getModel() !== model || formatSnapshot(model) !== snapshot || content === source) return;
        editor.executeEdits("format", [
          { range: model.getFullModelRange(), text: content },
        ]);
      }
    } else await editor.getAction("editor.action.formatDocument")?.run();
  }
  async function updateSettings(patch: Partial<Settings>) {
    setSettings(await api.settings(patch));
  }
  function closeTab(path: string) {
    const close = () => {
      const rest = tabs.filter((value) => value.path !== path);
      setTabs(rest);
      if (active === path) setActive(rest.at(-1)?.path ?? "");
      const model = monaco.editor.getModel(monaco.Uri.file(path));
      if (model && hasLanguageService(path, model.getLanguageId()))
        safely(() =>
          api.lspNotify("textDocument/didClose", {
            textDocument: { uri: model.uri.toString() },
          }),
        );
      model?.dispose();
    };
    if (
      tabs.find((value) => value.path === path)?.content !==
      tabs.find((value) => value.path === path)?.saved
    )
      setPending(() => close);
    else close();
  }
  function breakpoint(path: string, line: number) {
    const current = breakpoints[path] ?? [];
    const lines = current.includes(line)
      ? current.filter((value) => value !== line)
      : [...current, line].sort((a, b) => a - b);
    setBreakpoints((previous) => ({ ...previous, [path]: lines }));
    if (debug.status !== "idle")
      safely(() => api.debugBreakpoints(path, lines));
  }
  async function showDiff(path: string, staged: boolean) {
    setDiff({ path, staged, ...(await api.gitDiff(path, staged)) });
  }
  async function stage(path: string, staged: boolean) {
    await api.gitStage([path], !staged);
    await refreshGit();
    setDiff(null);
  }

  const actions: {
    id: string;
    label: TextKey;
    icon: LucideIcon;
    shortcut?: string;
    action: () => void;
    workspace?: boolean;
  }[] = [
    ...(inspector?[{id:inspector.label,label:inspector.label,icon:ScanSearch,workspace:true,action:()=>safely(inspectFile)}]:[]),
    ...(workspace && (file?.language === "cpp" || file?.language === "c" ||
      ["cmake","native","make","ninja"].includes(workspace.buildSystem)) ? [{
      id:"tidyConfig",label:"tidyConfig" as const,icon:SlidersHorizontal,workspace:true,
      action:() => safely(async () => {
        const source = file?.language === "c" || file?.language === "cpp" ? file.path : undefined;
        const path = await api.openTidyConfig(source);
        if (latest.current.workspace?.root !== workspace.root) return;
        await refreshTree();
        await openFile(path);
      }),
    }] : []),
    ...(goTestFile?[{id:"contextTest",label:"contextTest" as const,icon:TestTubeDiagonal,shortcut:"Ctrl+Shift+F10",
      action:()=>safely(()=>runGoTest(handle.current.editor?.getPosition()?.lineNumber))}]:[]),
    ...(file?.path.endsWith(".go")?[{id:"goCounterpart",label:"goCounterpart" as const,icon:ArrowLeftRight,shortcut:"Ctrl+Shift+T",
      action:()=>safely(switchGoFile)}]:[]),
    {
      id: "quickfix",
      label: "quickfix",
      icon: Wrench,
      shortcut: "Alt+Enter",
      action: () => safely(showQuickFixes),
      workspace: true,
    },
    {
      id: "dependencies",
      label: "dependencies",
      icon: Plus,
      action: () => setModal("dependencies"),
      workspace: true,
    },
    {
      id: "test",
      label: "test",
      icon: Play,
      action: () => safely(() => buildAction("test")),
      workspace: true,
    },
    {
      id: "open",
      label: "open",
      icon: FolderOpen,
      shortcut: "Ctrl+O",
      action: () =>
        guard(() => safely(async () => activate(await api.openWorkspace()))),
    },
    {
      id: "create",
      label: "create",
      icon: Plus,
      action: () => guard(() => setModal("create")),
    },
    {
      id: "save",
      label: "save",
      icon: ArrowDownToLine,
      shortcut: "Ctrl+S",
      action: () => safely(saveAll),
      workspace: true,
    },
    {
      id: "configure",
      label: "configure",
      icon: RefreshCw,
      action: () => safely(configure),
      workspace: true,
    },
    {
      id: "build",
      label: "build",
      icon: Hammer,
      shortcut: "Ctrl+F9",
      action: () => safely(() => buildAction("build")),
      workspace: true,
    },
    {
      id: "run",
      label: "run",
      icon: Play,
      shortcut: "Shift+F10",
      action: () => safely(() => buildAction("run")),
      workspace: true,
    },
    {
      id: "debug",
      label: "debug",
      icon: Bug,
      shortcut: "Shift+F9",
      action: () => safely(() => buildAction("debug")),
      workspace: true,
    },
    {
      id: "format",
      label: "format",
      icon: SlidersHorizontal,
      shortcut: "Ctrl+Alt+L",
      action: () => safely(format),
      workspace: true,
    },
    {
      id: "terminal",
      label: "terminal",
      icon: TerminalSquare,
      shortcut: "Alt+F12",
      action: () => {
        setPanelOpen(true);
        setPanel("terminal");
      },
      workspace: true,
    },
    {
      id: "git",
      label: "git",
      icon: GitBranch,
      shortcut: "Alt+9",
      action: () => {
        setSide("git");
        safely(refreshGit);
      },
      workspace: true,
    },
    {
      id: "settings",
      label: "settings",
      icon: Settings2,
      shortcut: "Ctrl+Alt+S",
      action: openToolSettings,
    },
    {
      id: "shortcuts",
      label: "shortcuts",
      icon: Keyboard,
      shortcut: "Ctrl+Alt+H",
      action: () => setModal("shortcuts"),
    },
  ];
  latest.current = {
    settings,
    tabs,
    pending,
    modal,
    debug,
    workspace,
    actions,
    openFile,
    error,
    guard,
    saveAll,
  };
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.lang = settings.locale;
  }, [dark, settings.locale]);
  useEffect(() => {
    void api
      .bootstrap()
      .then(async (state) => {
        setSettings(state.settings);
        setSettingsReady(true);
        setSystemDark(state.dark);
        setPlatform(state.platform);
        if (state.workspace) await activate(state.workspace);
        if (state.unavailableWorkspace)
          setNotification(
            `${translate(state.settings.locale)("restoreFailed")} ${state.unavailableWorkspace}`,
          );
      })
      .catch(reason => {
        setSettingsReady(true);
        error(reason);
      });
    const unsubscribe = api.onEvent((event) => {
      if (event.type === "theme") setSystemDark(event.dark);
      if (event.type === "output") {
        if (event.channel === "language")
          setLanguageLog((value) => (value + event.text).slice(-250000));
        else setOutput((value) => (value + event.text).slice(-500000));
      }
      if (event.type === "diagnostics") {
        setBuildDiagnostics(event.items);
        if (event.reveal) { setPanelOpen(true); setPanel("problems"); }
      }
      if (event.type === "formatDiagnostics" && event.workspace === latest.current.workspace?.root) {
        const model = monaco.editor.getModel(monaco.Uri.file(event.file));
        const current = !event.snapshot || (model && formatSnapshot(model) === event.snapshot);
        setFormatDiagnostics(previous => {
          const next = {...previous};
          if (event.items.length) next[event.file] = event;
          else delete next[event.file];
          return next;
        });
        if (event.items.some(item => current || item.path !== event.file)) {
          setPanelOpen(true);
          setPanel("problems");
        }
      }
      if (event.type === "runExit") {
        setStatus("ready");
        setOutput((value) => value + `\n[exit ${event.signal ?? event.code}]\n`);
      }
      if (event.type === "debug") {
        setDebug(event.state);
        if (
          event.state.status === "paused" &&
          event.state.frames[0]?.source?.path
        )
          void latest.current
            .openFile(
              event.state.frames[0].source.path,
              event.state.frames[0].line,
            )
            .catch(latest.current.error);
      }
      if (
        event.type === "lsp" &&
        event.method === "textDocument/publishDiagnostics"
      ) {
        const uri = monaco.Uri.parse(event.params.uri);
        const model = monaco.editor.getModel(uri);
        const content = model?.getValue();
        if (model)
          monaco.editor.setModelMarkers(
            model,
            "sreda-language",
            event.params.diagnostics.map((item: any) => ({
              startLineNumber: item.range.start.line + 1,
              startColumn: item.range.start.character + 1,
              endLineNumber: item.range.end.line + 1,
              endColumn: item.range.end.character + 1,
              message: (() => {
                const context = { ...item, path: uri.fsPath, source: item.source ?? event.server, content, line: item.range.start.line + 1 };
                const locale = latest.current.settings.locale;
                const help = diagnosticHelp(context, locale);
                const sample = diagnosticExample(context, locale);
                const parts = help && (help.matched || sample) ? [item.message, help.title, sample?.explanation ?? help.explanation, help.action, help.sourceExcerpt] : [item.message];
                return [...parts, ...(item.relatedNotes ?? [])].filter(Boolean).join("\n\n");
              })(),
              severity:
                item.severity === 1
                  ? monaco.MarkerSeverity.Error
                  : item.severity === 2
                    ? monaco.MarkerSeverity.Warning
                    : monaco.MarkerSeverity.Info,
              source: item.source ?? event.server,
              code: item.code == null ? undefined : String(item.code),
            })),
          );
        setCodeDiagnostics((value) => ({
          ...value,
          [uri.fsPath]: event.params.diagnostics.map((item: any) => ({
            path: uri.fsPath,
            line: item.range.start.line + 1,
            column: item.range.start.character + 1,
            endLine: item.range.end.line + 1,
            endColumn: item.range.end.character + 1,
            severity:
              item.severity === 1
                ? "error"
                : item.severity === 2
                  ? "warning"
                  : "info",
            message: item.message,
            source: item.source ?? event.server,
            code: item.code,
            reference: item.reference,
            sourceDocumentation: item.sourceDocumentation,
            relatedNotes: item.relatedNotes,
            relatedLocations: item.relatedLocations,
            documentLanguage: item.documentLanguage,
            nativeFixes: item.nativeFixes,
            hint: diagnosticHint(item.message),
          })),
        }));
      }
    });
    const keyboard = (event: KeyboardEvent) => {
      if (latest.current.pending || latest.current.modal) return;
      if(event.target instanceof Element && event.target.closest(".assistant-chat")) return;
      const editor = handle.current.editor;
      const editorKey = editorKeys.find((binding) =>
        matchesKey(event, binding),
      );
      if (editorKey && editor?.hasTextFocus()) {
        event.preventDefault();
        event.stopPropagation();
        editor.trigger("keyboard", editorKey.command, {});
        return;
      }
      const id = appKeys.find((binding) => matchesKey(event, binding))?.id;
      if((id==="contextTest" || id==="goCounterpart") &&
          (!editor?.hasTextFocus() || !latest.current.actions.some((a:{id:string})=>a.id===id))) return;
      if (id === "quickfix" && !editor?.hasTextFocus()) return;
      const debugCommands: Record<
        string,
        "continue" | "next" | "stepIn" | "stepOut"
      > = {
        continue: "continue",
        stepOver: "next",
        stepInto: "stepIn",
        stepOut: "stepOut",
      };
      if (id && debugCommands[id]) {
        if (latest.current.debug.status === "paused") {
          event.preventDefault();
          event.stopPropagation();
          void api.debugCommand(debugCommands[id]).catch(latest.current.error);
        }
        return;
      }
      if (id === "stop") {
        event.preventDefault();
        event.stopPropagation();
        void api.stop().catch(latest.current.error);
        return;
      }
      if (id === "commands") {
        event.preventDefault();
        setQuery("");
        setModal("commands");
        return;
      }
      if (event.code === "Escape") {
        setModal(null);
        setNotification("");
        setTreeMenu(null);
      }
      if (id) {
        event.preventDefault();
        event.stopPropagation();
        const action = latest.current.actions.find(
          (value: any) => value.id === id,
        );
        if (action && (!action.workspace || latest.current.workspace))
          action.action();
      }
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (latest.current.tabs.some((tab: Tab) => tab.content !== tab.saved)) {
        event.preventDefault();
        event.returnValue = false as any;
        setPending(() => () => {
          setTabs([]);
          latest.current.tabs = [];
          window.close();
        });
      }
    };
    window.addEventListener("keydown", keyboard, true);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", keyboard, true);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);
  const visibleLog = logPanel === "output" ? output : languageLog;
  useLayoutEffect(() => {
    const element = outputElement.current;
    if (!element || !panelOpen || !logPanel) return;
    element.scrollTop = logOptions[logPanel].follow ? element.scrollHeight : scrollPositions.current[logPanel];
  }, [visibleLog, logOptions, logPanel, panelOpen, panelMaximized]);
  function toggleLogOption(key: "wrap" | "follow") {
    if (!logPanel) return;
    if (outputElement.current) scrollPositions.current[logPanel] = outputElement.current.scrollTop;
    setLogOptions(previous => ({
      ...previous, [logPanel]: { ...previous[logPanel], [key]: !previous[logPanel][key] },
    }));
  }
  const command = (id: string) =>
    actions.find((value) => value.id === id)!.action();
  const keyLabel = (value?: string) =>
    platform === "darwin"
      ? value?.replaceAll("Ctrl", "⌘").replaceAll("Alt", "⌥")
      : value;
  const resizeDock = (width: number) => setDockWidth(Math.min(dockSize.max, Math.max(dockSize.min, width)));

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src={appIcon} width={25} height={25} alt="" />
          <strong>Sreda</strong>
          <span className="version">{appVersion}</span>
        </div>
        <button
          className="project-switch"
          onClick={() => command("open")}
          title={workspace?.root ?? t("open")}
        >
          <FolderOpen size={15} />
          <span>{workspace?.name ?? t("open")}</span>
          <ChevronDown size={13} />
        </button>
        {workspace && (
          <button
            className="new-project-button"
            onClick={() => command("create")}
          >
            <Plus size={15} />
            {t("create")}
          </button>
        )}
        {file && /\.ya?ml$/i.test(file.path) && mode==="developer" && <>
          {file.saved!==file.content && <button className="topbar-compare"
            title={settings.locale==="ru"?"Сравнить с файлом на диске":"Compare with disk"}
            aria-label={settings.locale==="ru"?"Сравнить с файлом на диске":"Compare with disk"}
            onClick={()=>setDiff({path:file.path,original:file.saved,modified:file.content,staged:true,baseline:settings.locale==="ru"?"На диске → В редакторе":"On disk → Editor"})}>
            <GitCompare size={15}/><span>{settings.locale==="ru"?"Сравнить с файлом на диске":"Compare with disk"}</span>
          </button>}
          <button className="topbar-compare"
            title={settings.locale==="ru"?"Сравнить YAML с кластером":"Compare YAML with cluster"}
            aria-label={settings.locale==="ru"?"Сравнить YAML с кластером":"Compare YAML with cluster"}
            onClick={()=>{setCompareFile({path:file.path,line:cursor.line});setMode("devops");}}>
            <Network size={15}/><span>{settings.locale==="ru"?"Сравнить YAML с кластером":"Compare YAML with cluster"}</span>
          </button>
        </>}
        <div className="workbench-modes" role="group" aria-label={settings.locale==="ru"?"Режим работы":"Workbench mode"}>
          <button type="button" aria-pressed={mode==="developer"} onClick={()=>setMode("developer")}>
            <Code2 size={15}/><span>{settings.locale==="ru"?"Разработчик":"Developer"}</span>
          </button>
          <button type="button" aria-pressed={mode==="devops"} onClick={()=>setMode("devops")}>
            <Network size={15}/><span>DevOps</span>
          </button>
        </div>
        <button
          className="command-search"
          aria-label={t("findCommand")}
          title={t("findCommand") + " · " + keyLabel("Ctrl+Shift+A")}
          onClick={() => {
            setModal("commands");
            setQuery("");
          }}
        >
          <Search size={14} />
          <span>{t("findCommand")}</span>
          <kbd>{keyLabel("Ctrl+Shift+A")}</kbd>
        </button>
        <div className="toolbar-actions">
          <button aria-pressed={chatOpen} onClick={()=>setChatOpen(!chatOpen)}>{settings.locale==="ru"?"ИИ-чат":"AI chat"}</button>
          <ReportIssue mode={mode} locale={settings.locale}/>
          <IconButton
            icon={Keyboard}
            title={t("shortcuts")}
            onClick={() => command("shortcuts")}
          />
          <IconButton
            icon={SunMoon}
            title={t("theme")}
            onClick={() => safely(() => updateSettings({
              theme: settings.theme === "system" ? "dark" : settings.theme === "dark" ? "light" : "system",
            }))}
          />
          <IconButton
            icon={Settings2}
            title={t("settings")}
            onClick={() => command("settings")}
          />
        </div>
      </header>
      <AssistantChat key={workspace?.root??""} open={chatOpen} ru={settings.locale==="ru"} file={file} map={mode==="devops"?chatMap:null} onClose={()=>setChatOpen(false)} onPreview={p=>{if(p.path!==file?.path||file.content!==p.original){setNotification(settings.locale==="ru"?"Откройте исходную версию файла или запросите новую правку.":"Open the original file or request a fresh edit.");return;}setMode("developer");setChatOpen(false);setDiff({...p,assistant:true,staged:true,baseline:settings.locale==="ru"?"В редакторе → Предложение ИИ":"Editor → AI proposal"});}}/>
      {settingsReady && <DevOpsWorkspace preferences={settings.devops}
      workspaceRoot={workspace?.root} branch={git.branch.replace(/^(?:No commits yet on|Initial commit on)\s+/, "")}
      onOpenProject={path => guard(() => safely(async () => activate(await api.openWorkspace(path))))}
      onToolSettings={openToolSettings}
      onRemember={async devops => {
        const updated = await api.settings({ devops });
        setSettings(current => ({ ...current, devops: updated.devops }));
      }} onSnapshot={setChatMap} compareFile={compareFile} consumeCompareFile={()=>setCompareFile(null)} key={workspace?.root??""} visible={mode==="devops"} onCompare={(path,d,baseline)=>{setMode("developer");setDiff({path,staged:true,baseline,...d});}} locale={settings.locale} drafts={devOpsDrafts} onOpen={source=>safely(async()=>{
        if(source.path===undefined){await api.openDevOpsSource(source.url);return;}
        setMode("developer");
        setSide("project");
        await openFile(source.path,source.line,source.column);
        requestAnimationFrame(()=>handle.current.editor?.focus());
      })}/>}
      <div className="workbench" hidden={mode==="devops"} style={{ "--dock-width": `${dockWidth}px` } as CSSProperties}>
        <div className="runbar">
          <div className="run-target">
            {!!workspace?.configurePresets?.length && (
              <select aria-label={t("cmakePreset")} title={t("cmakePreset")} disabled={!!busy}
                value={workspace.cmakePreset ?? ""} onChange={event=>{const name=event.target.value;safely(()=>configure(name));}}>
                <option value="">{t("cmakeDefault")}</option>
                {workspace.configurePresets.map(name=><option key={name} value={name}>{name}</option>)}
              </select>
            )}
            <span className="target-label">{t("target")}</span>
            <select
              aria-label={t("target")}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              disabled={!workspace || !!busy}
            >
              {!workspace?.targets.length && (
                <option value="">{t("noTarget")}</option>
              )}
              {workspace?.targets.map((item) => (
                <option value={item.name} key={item.name}>
                  {item.kind === "NINJA_DEFAULT" ? t("ninjaDefault") : item.kind === "MAKE_DEFAULT" ? t("makeDefault") + (item.buildTask ? " · "+item.buildTask : "") : item.name}
                  {item.kind === "EXECUTABLE" ? " ▸" : ""}
                </option>
              ))}
            </select>
            {(workspace?.buildSystem === "make" || workspace?.buildSystem === "ninja") && (
              <IconButton
                icon={FolderOpen}
                title={t("chooseExecutable")}
                onClick={() =>
                  safely(async () =>
                    setWorkspaceState(await api.chooseExecutable(target)),
                  )
                }
              />
            )}
            <IconButton
              icon={SlidersHorizontal}
              title={t("args")}
              disabled={!workspace}
              onClick={() => setModal("args")}
            />
          </div>
          <div className="run-buttons">
            {(goTestFile || (workspace && ["go","maven","gradle","python","dotnet"].includes(workspace.buildSystem))) && (
              <IconButton icon={TestTubeDiagonal} title={goTestFile ? t("contextTest")+" ("+keyLabel("Ctrl+Shift+F10")+")" : t("test")}
                disabled={!!busy || status==="running" || debug.status!=="idle"}
                onClick={()=>goTestFile?command("contextTest"):command("test")} />
            )}
            <IconButton
              icon={Hammer}
              title={`${t("build")} (${keyLabel("Ctrl+F9")})`}
              disabled={!workspace || !!busy}
              onClick={() => command("build")}
            />
            <button
              className="run-button"
              title="Shift+F10"
              disabled={
                !workspace ||
                !!busy ||
                status === "running" ||
                debug.status !== "idle"
              }
              onClick={() => command("run")}
            >
              <Play size={14} fill="currentColor" />
              {t("run")}
            </button>
            {(inspector) && <IconButton icon={ScanSearch} title={t(inspector.label)} disabled={!!busy} onClick={()=>safely(inspectFile)} />}
            <IconButton
              icon={Bug}
              title={`${t("debug")} (Shift+F9)`}
              disabled={!workspace || !!busy || debug.status !== "idle"}
              onClick={() => command("debug")}
            />
            <IconButton
              icon={Square}
              title={t("stop")}
              disabled={!workspace}
              onClick={() =>
                safely(async () => {
                  await api.stop();
                  setStatus("ready");
                })
              }
            />
          </div>
          {workspace && <div className="run-utility" aria-label={t("panelTools")} role="group">
            {([
              ["terminal", TerminalSquare, "toggleTerminal"],
              ["problems", CircleAlert, "toggleProblems"],
            ] as const).map(([id, Icon, label]) => (
              <IconButton key={id} icon={Icon} title={t(label)} pressed={panelOpen && panel === id}
                onClick={() => {
                  setPanelOpen(!(panelOpen && panel === id));
                  setPanel(id);
                }} />
            ))}
          </div>}
        </div>
        <main className="main-area">
          {!workspace ? (
            <div className="welcome">
              <div className="welcome-symbol">s</div>
              <h1>{t("welcome")}</h1>
              <p>{t("welcomeText")}</p>
              <div className="welcome-actions">
                <button className="primary" onClick={() => command("open")}>
                  <FolderOpen size={17} />
                  {t("open")}
                  <kbd>{keyLabel("Ctrl+O")}</kbd>
                </button>
                <button onClick={() => command("create")}>
                  <Plus size={17} />
                  {t("create")}
                </button>
              </div>
              {settings.recent.length > 0 && (
                <div className="recent-projects">
                  <h2>{t("recent")}</h2>
                  {settings.recent.map((path) => (
                    <button
                      key={path}
                      onClick={() =>
                        safely(async () =>
                          activate(await api.openWorkspace(path)),
                        )
                      }
                    >
                      <Folder size={16} />
                      <span>
                        {basename(path)}
                        <small>{path}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="editor-tabs">
                {tabs.map((tab) => (
                  <div
                    className={`editor-tab ${tab.path === active ? "selected" : ""}`}
                    key={tab.path}
                  >
                    <button
                      onClick={() => {
                        setActive(tab.path);
                        setPanelMaximized(false);
                        setDiff(null);
                      }}
                      title={tab.path}
                    >
                      <FileCode2 size={14} />
                      {basename(tab.path)}
                      {tab.content !== tab.saved && (
                        <span className="dirty-dot" />
                      )}
                    </button>
                    <button
                      className="tab-close"
                      title={t("close")}
                      onClick={() => closeTab(tab.path)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="editor-area" style={panelMaximized && panelOpen ? {display: "none"} : undefined}>
                {file && (
                  <div className="breadcrumbs">
                    <div className="breadcrumb-path" title={file.path}>{workspace.name}
                    <ChevronRight size={12} />
                    {file.path
                      .slice(workspace.root.length + 1)
                      .split(/[\\/]/)
                      .join(" / ")}</div>
                    <span>
                      {file.language === "helm"
                        ? "Helm"
                        : (infrastructureNames[
                            infrastructureProfile(file.path, file.content) ?? ""
                          ] ??
                          (hasLanguageService(file.path, file.language)
                            ? serverName(file.path, file.language)
                            : ""))}
                    </span>
                    {fileDiagnostics.length > 0 && <div className="inspection-tools">
                      <IconButton icon={ArrowUp} title={t("previousProblem")+" (Shift+F2)"}
                        onClick={()=>editorCommand("editor.action.marker.prev")} />
                      <IconButton icon={ArrowDown} title={t("nextProblem")+" (F2)"}
                        onClick={()=>editorCommand("editor.action.marker.next")} />
                      <IconButton icon={Wrench} title={t("quickfix")+" (Alt+Enter)"}
                        disabled={!lineDiagnostics.length} onClick={()=>safely(showQuickFixes)} />
                    </div>}
                    {file.path.endsWith(".go") && <IconButton icon={ArrowLeftRight} title={t("goCounterpart")+" ("+keyLabel("Ctrl+Shift+T")+")"}
                      onClick={()=>command("goCounterpart")} />}
                    {hasLanguageService(file.path,file.language) && <>
                      <IconButton icon={ListTree} title={t("fileStructure")+" ("+keyLabel("Ctrl+F12")+")"} onClick={()=>editorCommand("editor.action.quickOutline")} />
                      <IconButton icon={ScanSearch} title={t("findUsages")+" (Alt+F7)"} onClick={()=>editorCommand("editor.action.referenceSearch.trigger")} />
                      {file.language && ["go","c","cpp","java","csharp","python"].includes(file.language) &&
                        <IconButton icon={Waypoints} title={t("implementation")+" ("+keyLabel("Ctrl+Alt+B")+")"}
                          onClick={()=>editorCommand("editor.action.goToImplementation")} />}
                    </>}
                  </div>
                )}
                <Editor
                  goTargets={goTargets}
                  onGoTest={line=>safely(()=>runGoTest(line))}
                  buildDiagnostics={toolDiagnostics}
                  locale={settings.locale}
                  file={file}
                  fontSize={settings.fontSize}
                  dark={dark}
                  onChange={(path, content, language) =>
                    setTabs((values) =>
                      values.map((value) =>
                        value.path === path ? { ...value, content, language } : value,
                      ),
                    )
                  }
                  onCursor={(line, column) => setCursor({ line, column })}
                  onBreakpoint={breakpoint}
                  breakpoints={breakpoints}
                  debugLine={
                    debug.status === "paused" && debug.frames[0]?.source?.path
                      ? {
                          path: debug.frames[0].source.path,
                          line: debug.frames[0].line,
                        }
                      : undefined
                  }
                  handle={handle.current}
                  onError={error}
                  onQuickFix={() => safely(showQuickFixes)}
                  onOpen={(path, line, column) =>
                    safely(() => openFile(path, line, column))
                  }
                />
                {!file && (
                  <div className="editor-empty">
                    <Command size={38} />
                    <p>{t("noFile")}</p>
                    <div>
                      <kbd>{keyLabel("Ctrl+Shift+A")}</kbd>
                      <span>{t("commands")}</span>
                    </div>
                    <div>
                      <kbd>Shift+F10</kbd>
                      <span>{t("run")}</span>
                    </div>
                    <div>
                      <kbd>{keyLabel("Ctrl+Alt+L")}</kbd>
                      <span>{t("format")}</span>
                    </div>
                  </div>
                )}
                {diff && (
                  <DiffView
                    {...diff}
                    onAccept={diff.assistant?()=>{const editor=handle.current.editor,model=editor?.getModel();if(!editor||!model||model.uri.toString()!==monaco.Uri.file(diff.path).toString()||model.getValue()!==diff.original){setNotification(settings.locale==="ru"?"Файл изменился. Запросите актуальную правку.":"File changed. Request a fresh edit.");return;}editor.pushUndoStop();editor.executeEdits("assistant",[{range:model.getFullModelRange(),text:diff.modified}]);editor.pushUndoStop();setDiff(null);editor.focus();}:undefined}
                    dark={dark}
                    locale={settings.locale}
                    onClose={() => setDiff(null)}
                    onStage={async (patch) => {
                      try {
                        await api.gitApply(patch);
                        await refreshGit();
                        await showDiff(diff.path, false);
                      } catch (value) {
                        error(value);
                      }
                    }}
                  />
                )}
              </div>
              <div className={`bottom-panel ${panelOpen ? (panelMaximized ? "maximized" : "") : "collapsed"}`}>
                <div className="panel-tabs">
                  {(
                    ["output", "problems", "terminal", "languageLog"] as const
                  ).map((id) => (
                    <button
                      key={id}
                      className={panel === id && panelOpen ? "selected" : ""}
                      onClick={() => {
                        setPanel(id);
                        setPanelOpen(true);
                      }}
                    >
                      {t(id)}
                      {id === "problems" && diagnostics.length > 0 && (
                        <span className="count">{diagnostics.length}</span>
                      )}
                    </button>
                  ))}
                  <div className="panel-tools">
                    {panelOpen && logPanel && <>
                      <IconButton icon={WrapText} title={t("wrapLog")} pressed={logOptions[logPanel].wrap} onClick={() => toggleLogOption("wrap")} />
                      <IconButton icon={ListEnd} title={t("followLog")} pressed={logOptions[logPanel].follow} onClick={() => toggleLogOption("follow")} />
                      <IconButton
                      icon={Eraser}
                      title={t("clear")}
                      onClick={() => {
                        scrollPositions.current[logPanel] = 0;
                        if (panel === "output") setOutput("");
                        else setLanguageLog("");
                      }}
                      />
                    </>}
                    {panelOpen && <IconButton icon={panelMaximized ? Minimize2 : Maximize2}
                      title={t(panelMaximized ? "restorePanel" : "maximizePanel")}
                      onClick={() => setPanelMaximized(value => !value)} />}
                    <IconButton
                      icon={panelOpen ? ChevronDown : ChevronRight}
                      title={t(panelOpen ? "collapsePanel" : "expandPanel")}
                      onClick={() => setPanelOpen(!panelOpen)}
                    />
                  </div>
                </div>
                <div
                  className="panel-body"
                  style={{ display: panelOpen ? undefined : "none" }}
                >
                  {logPanel && (
                    <div className="console-pane">
                      <pre key={logPanel} className={`output-log${logOptions[logPanel].wrap ? "" : " unwrapped"}`} ref={outputElement}
                        onScroll={event => {
                          if (panelOpen && !logOptions[logPanel].follow) scrollPositions.current[logPanel] = event.currentTarget.scrollTop;
                        }}>
                        {panel === "output"
                          ? output || t("ready")
                          : languageLog || t("languageLog")}
                      </pre>
                      {panel === "output" && status === "running" && (
                        <form
                          className="program-input"
                          onSubmit={(event) => {
                            event.preventDefault();
                            safely(async () => {
                              await api.runWrite(programInput + "\n");
                              setOutput(
                                (value) => value + "> " + programInput + "\n",
                              );
                              setProgramInput("");
                            });
                          }}
                        >
                          <input
                            aria-label={t("stdin")}
                            placeholder={t("stdin")}
                            value={programInput}
                            onChange={(event) =>
                              setProgramInput(event.target.value)
                            }
                          />
                          <button>{t("send")}</button>
                        </form>
                      )}
                    </div>
                  )}
                  {panel === "problems" && (
                    <div className="problems-list">
                      {diagnostics.length ? (
                        diagnostics.map((item, index) => (
                          <div key={index}>
                          <button
                            className="problem-row"
                            key={index}
                            onClick={() =>
                              item.path &&
                              safely(() =>
                                openFile(item.path, item.line, item.column),
                              )
                            }
                          >
                            <CircleAlert size={15} className={item.severity} />
                            <div>
                              <span>{item.message}</span>
                            </div>
                            <span className="problem-location" title={item.path && `${item.path}:${item.line}:${item.column}`}>
                              {item.path ? basename(item.path) + ":" + item.line : item.source}
                            </span>
                          </button>
                          <DiagnosticExplanation context={{ ...item, content: tabs.find(tab => monaco.Uri.file(tab.path).toString() === monaco.Uri.file(item.path).toString())?.content }} locale={settings.locale} fallback={item.hint ? t(item.hint as TextKey) : undefined} onError={error} onOpenLocation={openFile} />
                          </div>
                        ))
                      ) : (
                        <div className="panel-empty">
                          <CircleCheck size={22} />
                          <div>
                            {t("noProblems")}
                            <small>{t("noProblemsText")}</small>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <Terminal
                    key={workspace.root}
                    workspace={workspace.root}
                    platform={platform}
                    visible={panel === "terminal" && panelOpen}
                    dark={dark}
                    onError={error}
                  />
                </div>
              </div>
            </>
          )}
        </main>
        <aside
          className="sidebar" id="tool-windows" aria-label={t("toolWindows")}
          onContextMenu={(event) => showTreeMenu(event)}
        >
          <div className="dock-resizer" role="separator" tabIndex={0} aria-orientation="vertical"
            aria-label={t("resizeToolWindows")} aria-controls="tool-windows"
            aria-valuemin={dockSize.min} aria-valuemax={dockSize.max} aria-valuenow={dockWidth}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              dockDrag.current = { pointerId: event.pointerId, x: event.clientX, width: dockWidth };
              event.currentTarget.focus();
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = dockDrag.current;
              if (drag?.pointerId === event.pointerId) resizeDock(drag.width + drag.x - event.clientX);
            }}
            onLostPointerCapture={() => { dockDrag.current = null; }}
            onDoubleClick={() => resizeDock(dockSize.initial)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              resizeDock(event.key === "Home" ? dockSize.min : event.key === "End" ? dockSize.max :
                dockWidth + (event.key === "ArrowLeft" ? 16 : -16));
            }} />
          <nav className="dock-tabs" aria-label={t("toolWindows")}>
            {(
              [
                ["project", Files, t("project")],
                ["git", GitBranch, "Git"],
                ["debug", Bug, t("debug")],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                aria-pressed={side === id}
                title={label}
                aria-label={label}
                onClick={() => {
                  setSide(id);
                  if (id === "git" && workspace) safely(refreshGit);
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
                {id === "git" && git.files.length > 0 && (
                  <span className="dock-badge" aria-hidden="true">{git.files.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="section-heading">
            <div>
              {side === "project" && workspace && (
                <>
                <IconButton icon={Crosshair} title={t("revealFile")} disabled={!file} onClick={()=>{
                  if(file){setRevealDirectory(file.path);setTreeRevision(r=>r+1);}
                }} />
                <IconButton icon={ChevronsDownUp} title={t("collapseTree")} onClick={()=>{
                  setRevealDirectory("");setTreeGeneration(n=>n+1);
                }} />
                <IconButton
                  icon={FilePlus}
                  title={t("newFile")}
                  onClick={() => newItem("newFile", workspace.root)}
                />
                </>
              )}
              <IconButton
                icon={RefreshCw}
                title={t("refresh")}
                disabled={!workspace}
                onClick={() =>
                  safely(side === "git" ? refreshGit : refreshTree)
                }
              />
            </div>
          </div>
          {!workspace ? (
            <div className="sidebar-empty">
              <FolderOpen size={26} />
              <p>{t("open")}</p>
              <button onClick={() => command("open")}>{t("open")}</button>
            </div>
          ) : side === "project" ? (
            <>
              <div className="project-root">
                <ChevronDown size={14} />
                <strong>{workspace.name}</strong>
                <span>{buildSystemNames[workspace.buildSystem]}</span>
              </div>
              <div className="file-tree">
                {tree.map((entry) => (
                  <TreeNode
                    key={treeGeneration+":"+entry.path}
                    entry={entry}
                    depth={0}
                    active={active}
                    open={(path) => safely(() => openFile(path))}
                    onError={error}
                    contextMenu={showTreeMenu}
                    revision={treeRevision}
                    revealDirectory={revealDirectory}
                  />
                ))}
              </div>
              <div className="sidebar-footer">
                <span className="status-dot" />
                {buildSystemNames[workspace.buildSystem]}
                <button
                  onClick={() => safely(configure)}
                  title={t("configure")}
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </>
          ) : side === "git" ? (
            <div className="git-panel">
              <div className="branch-label">
                <GitBranch size={14} />
                {git.branch || "Git"}
              </div>
              {git.error ? (
                <p className="muted">{t("notRepo")}</p>
              ) : (
                <>
                  <textarea
                    value={commitMessage}
                    onChange={(event) => setCommitMessage(event.target.value)}
                    placeholder={t("commitMessage")}
                    aria-label={t("commitMessage")}
                  />
                  <button
                    className="primary wide"
                    disabled={
                      !commitMessage.trim() ||
                      !git.files.some(
                        (item) => item.index !== " " && item.index !== "?",
                      )
                    }
                    onClick={() =>
                      safely(async () => {
                        const message = await api.gitCommit(commitMessage);
                        setOutput((value) => value + message);
                        setCommitMessage("");
                        await refreshGit();
                      })
                    }
                  >
                    <Check size={15} />
                    {t("commit")}
                  </button>
                  {[true, false].map((staged) => (
                    <div key={String(staged)} className="git-group">
                      <div className="subheading">
                        {t(staged ? "staged" : "changes")}
                        <span>
                          {
                            git.files.filter((item) =>
                              staged
                                ? item.index !== " " && item.index !== "?"
                                : item.worktree !== " ",
                            ).length
                          }
                        </span>
                      </div>
                      {git.files
                        .filter((item) =>
                          staged
                            ? item.index !== " " && item.index !== "?"
                            : item.worktree !== " ",
                        )
                        .map((item) => (
                          <div className="git-file" key={item.path}>
                            <button
                              onClick={() =>
                                safely(() => showDiff(item.path, staged))
                              }
                              title={item.path}
                            >
                              <FileCode2 size={14} />
                              <span>{basename(item.path)}</span>
                              <em>{staged ? item.index : item.worktree}</em>
                            </button>
                            <IconButton
                              icon={staged ? Minus : Plus}
                              title={t(staged ? "unstage" : "stage")}
                              onClick={() =>
                                safely(() => stage(item.path, staged))
                              }
                            />
                          </div>
                        ))}
                    </div>
                  ))}
                  {!git.files.length && (
                    <div className="muted small">{t("noChanges")}</div>
                  )}
                  <button
                    className="text-button"
                    onClick={() =>
                      safely(async () =>
                        setHistory(history ? "" : await api.gitHistory()),
                      )
                    }
                  >
                    {t("history")}
                  </button>
                  {history && <pre className="git-history">{history}</pre>}
                </>
              )}
            </div>
          ) : (
            <div className="debug-sidebar">
              <div className={`debug-state ${debug.status}`}>
                <span className="status-dot" />
                {t(debug.status === "running" ? "running" : debug.status)}
              </div>
              <div className="debug-controls">
                <IconButton
                  icon={debug.status === "paused" ? Play : Pause}
                  title={t(debug.status === "paused" ? "continue" : "pause")}
                  disabled={debug.status === "idle"}
                  onClick={() =>
                    safely(() =>
                      api.debugCommand(
                        debug.status === "paused" ? "continue" : "pause",
                      ),
                    )
                  }
                />
                <IconButton
                  icon={StepForward}
                  title={t("stepOver")}
                  disabled={debug.status !== "paused"}
                  onClick={() => safely(() => api.debugCommand("next"))}
                />
                <IconButton
                  icon={ArrowDown}
                  title={t("stepInto")}
                  disabled={debug.status !== "paused"}
                  onClick={() => safely(() => api.debugCommand("stepIn"))}
                />
                <IconButton
                  icon={ArrowUp}
                  title={t("stepOut")}
                  disabled={debug.status !== "paused"}
                  onClick={() => safely(() => api.debugCommand("stepOut"))}
                />
                <IconButton
                  icon={Square}
                  title={t("stop")}
                  onClick={() => safely(() => api.debugCommand("stop"))}
                />
              </div>
              {debug.status === "idle" && (
                <p className="muted small">{t("debugHint")}</p>
              )}
              <div className="subheading">{t("variables")}</div>
              {debug.variables.map((variable, index) => (
                <Variable
                  key={`${index}-${variable.name}`}
                  variable={variable}
                  onError={error}
                />
              ))}
              <div className="subheading">{t("stack")}</div>
              {debug.frames.map((frame) => (
                <button
                  className="stack-frame"
                  key={frame.id}
                  onClick={() =>
                    safely(async () => {
                      const variables = await api.debugFrame(frame.id);
                      setDebug((value) => ({ ...value, variables }));
                      if (frame.source?.path)
                        await openFile(frame.source.path, frame.line);
                    })
                  }
                >
                  <span>{frame.name}</span>
                  <small>
                    {frame.source?.path && basename(frame.source.path)}:
                    {frame.line}
                  </small>
                </button>
              ))}
              <div className="subheading">{t("breakpoints")}</div>
              {Object.entries(breakpoints).flatMap(([path, lines]) =>
                lines.map((line) => (
                  <button
                    className="breakpoint-row"
                    key={`${path}:${line}`}
                    onClick={() => safely(() => openFile(path, line))}
                  >
                    <span className="red-dot" />
                    {basename(path)}
                    <span>{line}</span>
                  </button>
                )),
              )}
            </div>
          )}
        </aside>
      </div>
      <footer className="statusbar">
        <div>
          <GitBranch size={12} />
          {git.branch || "Sreda"}
          <span className="status-separator" />
          <button
            aria-label={`${t("errors")}: ${errorCount}`}
            onClick={() => {
              setPanel("problems");
              setPanelOpen(true);
            }}
          >
            <CircleAlert size={12} />
            {errorCount}
          </button>
          <button
            aria-label={`${t("warnings")}: ${warningCount}`}
            className={warningCount ? "warning" : ""}
            onClick={() => {
              setPanel("problems");
              setPanelOpen(true);
            }}
          >
            <TriangleAlert size={12} />
            {warningCount}
          </button>
        </div>
        <div className={busy ? "status-busy" : ""}>
          <span className="status-dot" />
          {t(busy ?? status)}
        </div>
        <div>
          {file && (
            <>
              <span>
                Ln {cursor.line}, Col {cursor.column}
              </span>
              <span>UTF-8</span>
              <span>{file.language ? languageNames[file.language] : displayLanguage(file.path)}</span>
            </>
          )}
          <button onClick={() => command("settings")}>
            {settings.locale.toUpperCase()}
          </button>
        </div>
      </footer>
      {notification && (
        <div className="notification" role="alert">
          <CircleAlert size={18} />
          <DiagnosticExplanation context={{ message: notification, path: active, content: file?.content }} locale={settings.locale} original onError={error} />
          <button title={t("close")} onClick={() => setNotification("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {treeMenu && (
        <ProjectContextMenu
          x={treeMenu.x}
          y={treeMenu.y}
          locale={settings.locale}
          close={() => setTreeMenu(null)}
          create={(kind) => newItem(kind, treeMenu.directory)}
          copy={()=>{setTreeMenu(null);void api.copyRelativePath(treeMenu.path).catch(error);}}
        />
      )}
      {modal && (
        <WorkbenchDialog
          key={modal}
          label={t(modal)}
          className={modal === "settings" ? "settings-modal" : modal === "commands" ? "command-modal" : ""}
          dismissOnBackdrop
          onDismiss={() => setModal(null)}
        >
            <div className="modal-heading">
              <h2>{t(modal === "args" ? "args" : modal)}</h2>
              <IconButton
                icon={X}
                title={t("close")}
                onClick={() => setModal(null)}
              />
            </div>
            {modal === "quickfix" && (
              <div
                className="command-list"
                onKeyDown={(event) => {
                  if (
                    !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
                  )
                    return;
                  const buttons = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>(
                      "button:not(:disabled)",
                    ),
                  );
                  if (!buttons.length) return;
                  event.preventDefault();
                  const index = buttons.indexOf(
                    document.activeElement as HTMLButtonElement,
                  );
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? buttons.length - 1
                        : (index +
                            (event.key === "ArrowDown" ? 1 : -1) +
                            buttons.length) %
                          buttons.length;
                  buttons[next].focus();
                }}
              >
                {fixLoading ? (
                  <p role="status">{t("fixLoading")}</p>
                ) : quickFixes?.actions.length ? (
                  quickFixes.actions.map((action, index) => (
                    <button
                      key={index}
                      autoFocus={index === 0 && !action.disabled}
                      disabled={!!action.disabled}
                      title={action.disabled?.reason}
                      onClick={() => safely(() => useQuickFix(action))}
                    >
                      <Wrench size={16} />
                      <span>{action.sredaTitle?.[settings.locale] ?? (quickFixes.uri.toLowerCase().endsWith(".java") ? javaActionTitle(action.title,settings.locale) : action.title)}
                        {action.sredaPreview && <code className="fix-preview" aria-hidden="true">{action.sredaPreview}</code>}
                      </span>
                    </button>
                  ))
                ) : (
                  <p>{t(cursorDiagnostic ? "fixManual" : "fixEmpty")}</p>
                )}
                {!fixLoading && cursorDiagnostic && <DiagnosticExplanation context={{ ...cursorDiagnostic, content: file?.content }} locale={settings.locale} original onError={error}
                  onOpenLocation={async (path,line,column)=>{await openFile(path,line,column); setModal(null);}} />}
              </div>
            )}
            {modal === "dependencies" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  safely(async () => {
                    await saveAll();
                    setBusy("configuring");
                    setPanel("output");
                    setPanelOpen(true);
                    try {
                      await api.addDependency(packageName, packageVersion);
                      for (const tab of latest.current.tabs as Tab[]) {
                        const fresh = await api.readFile(tab.path);
                        if (fresh.content !== tab.content) {
                          monaco.editor
                            .getModel(monaco.Uri.file(tab.path))
                            ?.setValue(fresh.content);
                          setTabs((previous) =>
                            previous.map((item) =>
                              item.path === tab.path
                                ? { ...fresh, saved: fresh.content }
                                : item,
                            ),
                          );
                        }
                      }
                      setModal(null);
                      await configure();
                      await refreshTree();
                      await refreshGit();
                    } finally {
                      setBusy(null);
                    }
                  });
                }}
              >
                <p className="settings-description">{t("dependenciesText")}</p>
                <label>
                  {t("packageName")}
                  <input
                    data-dialog-focus
                    required
                    value={packageName}
                    onChange={(event) => setPackageName(event.target.value)}
                    placeholder={
                      (workspace?.buildSystem === "maven" || workspace?.buildSystem === "gradle")
                        ? "org.apache.commons:commons-lang3"
                        : workspace?.buildSystem === "go"
                          ? "github.com/google/uuid"
                          : workspace?.buildSystem === "dotnet"
                            ? "Newtonsoft.Json"
                            : "requests"
                    }
                  />
                </label>
                <label>
                  {t("packageVersion")}
                  <input
                    value={packageVersion}
                    required={workspace?.buildSystem === "maven" || workspace?.buildSystem === "gradle"}
                    onChange={(event) => setPackageVersion(event.target.value)}
                  />
                </label>
                <div className="modal-actions">
                  <button type="button" onClick={() => setModal(null)}>
                    {t("cancel")}
                  </button>
                  <button type="submit" className="primary" disabled={!!busy}>
                    {t("install")}
                  </button>
                </div>
              </form>
            )}
            {modal === "settings" && (
              <>
                <div className="settings-grid">
                  <label>
                    {t("theme")}
                    <select
                      value={settings.theme}
                      onChange={(event) =>
                        safely(() =>
                          updateSettings({
                            theme: event.target.value as Settings["theme"],
                          }),
                        )
                      }
                    >
                      {(["system", "dark", "light"] as const).map((value) => (
                        <option value={value} key={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("locale")}
                    <select
                      value={settings.locale}
                      onChange={(event) =>
                        safely(() =>
                          updateSettings({
                            locale: event.target.value as Settings["locale"],
                          }),
                        )
                      }
                    >
                      <option value="ru">Русский</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                  <label>
                    {t("fontSize")}
                    <input
                      type="number"
                      min="10"
                      max="28"
                      value={settings.fontSize}
                      onChange={(event) =>
                        safely(() =>
                          updateSettings({ fontSize: +event.target.value }),
                        )
                      }
                    />
                  </label>
                </div>
                <h3>{t("toolPaths")}</h3>
                <p className="muted small">{t("toolPathsText")}</p>
                <div className="tool-list">
                  {toolStatus.map((tool) => (
                    <div className="tool-setting" key={tool.name}>
                      <label>
                        {tool.name}
                        <span
                          className={tool.path ? "tool-found" : "tool-missing"}
                        >
                          {t(tool.path ? "detected" : "missing")}
                        </span>
                        <input
                          defaultValue={settings.tools[tool.name] ?? ""}
                          placeholder={tool.path ?? t("automatic")}
                          onBlur={(event) => {
                            const value = event.target.value.trim();
                            if (value !== (settings.tools[tool.name] ?? ""))
                              safely(async () => {
                                await updateSettings({
                                  tools: {
                                    ...settings.tools,
                                    [tool.name]: value,
                                  },
                                });
                                setToolStatus(await api.tools());
                              });
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </>
            )}
            {modal === "shortcuts" && (
              <div className="shortcut-list">
                <div>
                  <span>{settings.locale === "ru" ? "Скопировать выделение в терминале" : "Copy terminal selection"}</span>
                  <kbd>{platform === "darwin" ? "⌘C" : platform === "win32" ? "Ctrl+C / Ctrl+Shift+C / Ctrl+Insert" : "Ctrl+Shift+C / Ctrl+Insert"}</kbd>
                </div>
                {editorKeys.map((binding) => (
                  <div key={binding.shortcut}>
                    <span>{binding[settings.locale]}</span>
                    <kbd>{keyLabel(binding.shortcut)}</kbd>
                  </div>
                ))}
                {(
                  [
                    "continue",
                    "stepOver",
                    "stepInto",
                    "stepOut",
                    "stop",
                  ] as const
                ).map((id) => {
                  const binding = appKeys.find((binding) => binding.id === id)!;
                  return (
                    <div key={id}>
                      <span>{t(id)}</span>
                      <kbd>
                        {keyLabel(
                          ("ctrl" in binding && binding.ctrl ? "Ctrl+" : "") +
                            ("shift" in binding && binding.shift
                              ? "Shift+"
                              : "") +
                            binding.code,
                        )}
                      </kbd>
                    </div>
                  );
                })}
                {actions
                  .filter((action) => action.shortcut)
                  .map((action) => (
                    <div key={action.id}>
                      <span>{t(action.label)}</span>
                      <kbd>{keyLabel(action.shortcut)}</kbd>
                    </div>
                  ))}
                <div>
                  <span>{t("commands")}</span>
                  <kbd>{keyLabel("Ctrl+Shift+A")}</kbd>
                </div>
                <div>
                  <span>
                    {settings.locale === "ru"
                      ? "Перейти к определению"
                      : "Go to definition"}
                  </span>
                  <kbd>F12</kbd>
                </div>
              </div>
            )}
            {modal === "commands" && (
              <>
                <input
                  data-dialog-focus
                  placeholder={t("findCommand")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <div className="command-list">
                  {actions
                    .filter(
                      (action) =>
                        t(action.label)
                          .toLowerCase()
                          .includes(query.toLowerCase()) &&
                        (!action.workspace || workspace),
                    )
                    .map((action) => (
                      <button
                        key={action.id}
                        disabled={!!busy && ["configure","build","run","debug","test"].includes(action.id)}
                        onClick={() => {
                          setModal(null);
                          action.action();
                        }}
                      >
                        <action.icon size={16} />
                        <span>{t(action.label)}</span>
                        <kbd>{keyLabel(action.shortcut)}</kbd>
                      </button>
                    ))}
                </div>
              </>
            )}
            {modal === "create" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (creatingProject) return;
                  setCreatingProject(true);
                  safely(async () => {
                    try {
                      const value = await api.createProject({
                        name: projectName,
                        language: projectLanguage,
                        template: projectLanguage === "java"
                          ? javaTemplate(
                              javaFramework,
                              javaBuild === "maven" ? "maven" : "gradle",
                              javaBuild === "gradle-kotlin" ? "kotlin" : "groovy",
                            )
                          : projectTemplate,
                      });
                      if (value) {
                        setModal(null);
                        await activate(value);
                      }
                    } finally {
                      setCreatingProject(false);
                    }
                  });
                }}
              >
                <label>
                  {t("name")}
                  <input
                    data-dialog-focus
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                    pattern="[a-zA-Z][a-zA-Z0-9_-]{0,63}"
                    required
                  />
                </label>
                <div className="settings-grid">
                  <label>
                    {t("language")}
                    <select
                      value={projectLanguage}
                      onChange={(event) => {
                        const language = event.target.value as ProjectLanguage;
                        setProjectLanguage(language);
                        setProjectTemplate(
                          projectTemplates.find(
                            (item) => item.language === language,
                          )!.id,
                        );
                      }}
                    >
                      {(
                        [
                          "cpp",
                          "c",
                          "python",
                          "go",
                          "java",
                          "csharp",
                          "lua",
                          "devops",
                        ] as const
                      ).map((language) => (
                        <option key={language} value={language}>
                          {language === "devops"
                            ? "DevOps / Infrastructure"
                            : languageNames[language]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("projectType")}
                    {projectLanguage === "java" ? (
                      <select value={javaFramework} onChange={event => setJavaFramework(event.target.value as typeof javaFramework)}>
                        <option value="console">{settings.locale === "ru" ? "Консольное приложение" : "Console application"}</option>
                        <option value="spring">Spring Boot</option>
                      </select>
                    ) : (
                    <select
                      value={projectTemplate}
                      onChange={(event) =>
                        setProjectTemplate(event.target.value as TemplateId)
                      }
                    >
                      {projectTemplates
                        .filter((item) => item.language === projectLanguage)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {settings.locale === "ru"
                              ? item.label
                                  .replace("Console", "Консоль")
                                  .replace("HTTP service", "HTTP-сервис")
                              : item.label}
                          </option>
                        ))}
                    </select>
                    )}
                  </label>
                  {projectLanguage === "java" && <label>
                    {settings.locale === "ru" ? "Система сборки" : "Build system"}
                    <select value={javaBuild} onChange={event => setJavaBuild(event.target.value as typeof javaBuild)}>
                      <option value="maven">Maven · pom.xml</option>
                      <option value="gradle">Gradle · Groovy (build.gradle)</option>
                      <option value="gradle-kotlin">Gradle · Kotlin (build.gradle.kts)</option>
                    </select>
                  </label>}
                </div>
                <div className="modal-actions">
                  <button type="button" onClick={() => setModal(null)}>
                    {t("cancel")}
                  </button>
                  <button className="primary" type="submit" disabled={creatingProject}>
                    {creatingProject ? t("openingProject") : t("createAt")}
                  </button>
                </div>
              </form>
            )}
            {(modal === "newFile" || modal === "newDirectory") && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  safely(async () => {
                    const destination = `${newItemDirectory}/${newFileName.trim()}`;
                    const value =
                      modal === "newDirectory"
                        ? await api.newDirectory(destination)
                        : await api.newFile(destination);
                    setRevealDirectory(newItemDirectory);
                    await refreshTree();
                    setModal(null);
                    if (typeof value !== "string") await openFile(value.path);
                  });
                }}
              >
                <label>
                  {t(modal === "newDirectory" ? "directoryName" : "fileName")}
                  <input
                    data-dialog-focus
                    value={newFileName}
                    onChange={(event) => setNewFileName(event.target.value)}
                    required
                    pattern=".*\S.*"
                  />
                </label>
                <p className="muted small">
                  {t("createInside")}: {newItemDirectory}
                </p>
                <div className="modal-actions">
                  <button className="primary">{t(modal)}</button>
                </div>
              </form>
            )}
            {modal === "args" && (
              <>
                <textarea
                  className="args-input"
                  data-dialog-focus
                  value={runArgs}
                  onChange={(event) => setRunArgs(event.target.value)}
                />
                <div className="modal-actions">
                  <button className="primary" onClick={() => setModal(null)}>
                    {t("apply")}
                  </button>
                </div>
              </>
            )}
        </WorkbenchDialog>
      )}
      {pending && (
        <WorkbenchDialog
          label={t("unsaved")}
          onDismiss={() => setPending(null)}
        >
            <h2>{t("unsaved")}</h2>
            <div className="modal-actions">
              <button onClick={() => setPending(null)}>{t("cancel")}</button>
              <button
                onClick={() => {
                  const action = pending;
                  setPending(null);
                  action();
                }}
              >
                {t("discard")}
              </button>
              <button
                className="primary"
                onClick={() =>
                  safely(async () => {
                    await saveAll();
                    const action = pending;
                    setPending(null);
                    action();
                  })
                }
              >
                {t("saveClose")}
              </button>
            </div>
        </WorkbenchDialog>
      )}
    </div>
  );
}

function IconButton({
  icon: Icon,
  title,
  onClick,
  disabled,
  pressed,
}: {
  icon: LucideIcon;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      className="icon-button"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16} />
    </button>
  );
}
function TreeNode({
  entry,
  depth,
  active,
  open,
  onError,
  contextMenu,
  revision,
  revealDirectory,
}: {
  entry: FileEntry;
  depth: number;
  active: string;
  open: (path: string) => void;
  onError: (error: unknown) => void;
  contextMenu: (event: MouseEvent, entry: FileEntry) => void;
  revision: number;
  revealDirectory: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const node=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!entry.directory && revealDirectory===entry.path)node.current?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[revealDirectory,entry.path,revision]);
  useEffect(() => {
    const reveal =
      revealDirectory === entry.path ||
      revealDirectory.startsWith(entry.path + "/") ||
      revealDirectory.startsWith(entry.path + "\\");
    if (!entry.directory || (!expanded && !reveal)) return;
    let disposed = false;
    void api
      .tree(entry.path)
      .then((children) => {
        if (!disposed) {
          setChildren(children);
          if (reveal) setExpanded(true);
        }
      })
      .catch(onError);
    return () => {
      disposed = true;
    };
  }, [revision, revealDirectory, entry.path]);
  const toggle = async () => {
    if (!entry.directory) return open(entry.path);
    if (!expanded) setChildren(await api.tree(entry.path));
    setExpanded(!expanded);
  };
  return (
    <>
      <button
        className={`tree-item ${active === entry.path ? "selected" : ""}`}
        ref={node}
        style={{ paddingLeft: 12 + depth * 14 }}
        onClick={() => void toggle().catch(onError)}
        onContextMenu={(event) => contextMenu(event, entry)}
        aria-expanded={entry.directory ? expanded : undefined}
        title={entry.path}
      >
        {entry.directory ? (
          expanded ? (
            <ChevronDown size={12} />
          ) : (
            <ChevronRight size={12} />
          )
        ) : (
          <span className="tree-indent" />
        )}
        {entry.directory ? (
          <Folder size={15} />
        ) : (
          <FileCode2
            size={14}
            className={isCpp(entry.path) ? "cpp-file" : ""}
          />
        )}
        <span>{entry.name}</span>
      </button>
      {expanded &&
        children.map((child) => (
          <TreeNode
            key={child.path}
            entry={child}
            depth={depth + 1}
            active={active}
            open={open}
            onError={onError}
            contextMenu={contextMenu}
            revision={revision}
            revealDirectory={revealDirectory}
          />
        ))}
    </>
  );
}
function Variable({
  variable,
  onError,
}: {
  variable: DebugVariable;
  onError: (error: unknown) => void;
}) {
  const [children, setChildren] = useState<DebugVariable[] | null>(null);
  return (
    <div className="variable">
      <button
        onClick={() =>
          variable.variablesReference &&
          void (
            children
              ? Promise.resolve(setChildren(null))
              : api
                  .debugVariables(variable.variablesReference)
                  .then(setChildren)
          ).catch(onError)
        }
        title={variable.type}
      >
        {variable.variablesReference > 0 ? (
          children ? (
            <ChevronDown size={12} />
          ) : (
            <ChevronRight size={12} />
          )
        ) : (
          <span className="tree-indent" />
        )}
        <span className="variable-name">{variable.name}</span>
        <span className="variable-value">{variable.value}</span>
      </button>
      {children && (
        <div className="variable-children">
          {children.map((child, index) => (
            <Variable key={index} variable={child} onError={onError} />
          ))}
        </div>
      )}
    </div>
  );
}
