import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  X,
  Box,
  Boxes,
  Maximize2, Minimize2,
  CircleAlert,
  Code2,
  ChevronDown,
  FileCode2,
  FileQuestion,
  FolderOpen,
  GitCompare,
  Network,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Server,
  Workflow,
} from "lucide-react";
import type {
  DeploymentSource,
  DevOpsEnvironment,
  DevOpsLink,
  DevOpsNode,
  DevOpsPreferences,
  DevOpsQuery,
  DevOpsSnapshot,
} from "../shared/devops";
import type { Locale } from "../shared/types";
import { actionError } from "../shared/action-error";
import { errorMessage } from "../shared/error-message";
import {
  cardWidth as width,
  cardHeight as height,
  mapLayout,
  workloadKey,
} from "./devops-layout";
import { kubernetesSettingsPreviews, plannedMap, profileSourceMatches, workloadContainerPreviews, type ContainerChange } from "./devops-project-view";
import { sourceExplanation } from "./devops-source-status";
import { containerKey, type KubeContainer } from "../shared/kubernetes-containers";
import { kindHue } from "./kind-hue";
import { PodInspector } from "./PodInspector";

const text = {
  ru: {
    title: "Карта инфраструктуры",
    runtime: "Среда",
    context: "Контекст",
    current: "Текущий контекст CLI",
    namespace: "Все пространства имён",
    scope: "Пространство имён",
    source: "Наблюдение",
    off: "Топология",
    tcp: "Снимок TCP через /proc",
    hubble: "События Hubble",
    relay: "Адрес Hubble Relay",
    refresh: "Обновить",
    auto: "Каждые 15 с",
    loading: "Читаем ресурсы…",
    find: "Найти ресурс",
    layout: "Схема связей",
    inventory: "Ресурсы",
    noNodes: "Нет ресурсов для этих условий.",
    noObserved:
      "В этом снимке нет наблюдаемых связей между отображаемыми ресурсами.",
    choose: "Выберите ресурс на схеме",
    original: "Исходник развёртывания",
    open: "Открыть в редакторе",
    multiple: "Выберите декларацию",
    noSource: "Исходник в открытом проекте не сопоставлен.",
    connections: "Связи",
    noLinks: "Связи не обнаружены в этом снимке.",
    updated: "Снимок",
    coverage: "Прочитано TCP-таблиц",
    noCat: "Нет /bin/cat",
    denied: "Запрещено чтение через exec",
    graphLimit: "На схеме показана часть ресурсов. Уточните поиск.",
    stale: "Показан предыдущий снимок",
    tool: "Укажите путь к инструменту в настройках Sreda или добавьте его в PATH.",
    kinds: {
      container: "Контейнер",
      network: "Сеть",
      pod: "Pod",
      service: "Service",
      resource: "Ресурс",
    },
    unready: "Эндпоинт не готов",
    edges: {
      route: "Маршрут",
      dependency: "Зависимость запуска",
      reference: "Ссылка в конфигурации",
      network: "Общая сеть",
      endpoint: "Эндпоинт Service",
      owner: "Владелец ресурса",
      tcp: "Установленный TCP",
      forwarded: "Передано",
      dropped: "Отброшено",
    },
    notices: {
      "config-yaml": "Ошибка YAML",
      "config-helm": "Не удалось отрендерить чарт",
      "config-compose": "Override требует объединения с основным файлом",
      "worker-access": "Список нод недоступен. Фильтр показывает ноды, на которых размещены видимые Pod.",
      endpoints: "Service или EndpointSlice недоступны для чтения.",
      sources: "Поиск исходников ограничен размером проекта.",
      owners: "Часть типов ресурсов недоступна.",
      observations: "Данные наблюдения доступны частично.",
      limit: "Загружена часть ресурсов среды.",
      helm: "Часть сохранённых манифестов Helm недоступна.",
      "helm-missing": "В проекте есть Helm-чарты. Укажите путь к Helm в настройках инструментов.",
      "inventory-coverage": "Карта загружает поддерживаемые типы и CRD из проекта. EndpointSlice показаны связями. Secret доступны отдельно в карточке Pod.",
    },
  },
  en: {
    title: "Infrastructure map",
    runtime: "Runtime",
    context: "Context",
    current: "Current CLI context",
    namespace: "All namespaces",
    scope: "Namespace",
    source: "Observation",
    off: "Topology",
    tcp: "TCP snapshot using /proc",
    hubble: "Hubble events",
    relay: "Hubble Relay address",
    refresh: "Refresh",
    auto: "Every 15 s",
    loading: "Reading resources…",
    find: "Find a resource",
    layout: "Connection map",
    inventory: "Resources",
    noNodes: "No resources match these settings.",
    noObserved:
      "This snapshot contains no observed connections between displayed resources.",
    choose: "Select a resource on the map",
    original: "Deployment source",
    open: "Open in editor",
    multiple: "Choose a declaration",
    noSource: "No matching source in the open project.",
    connections: "Connections",
    noLinks: "No links were found in this snapshot.",
    updated: "Snapshot",
    coverage: "TCP tables read",
    noCat: "Missing /bin/cat",
    denied: "Read through exec denied",
    graphLimit: "Only some resources fit on the map. Refine the search.",
    stale: "Showing the previous snapshot",
    tool: "Set the executable in Sreda settings or add it to PATH.",
    kinds: {
      container: "Container",
      network: "Network",
      pod: "Pod",
      service: "Service",
      resource: "Resource",
    },
    unready: "Endpoint not ready",
    edges: {
      route: "Route",
      dependency: "Startup dependency",
      reference: "Configuration reference",
      network: "Shared network",
      endpoint: "Service endpoint",
      owner: "Resource owner",
      tcp: "Established TCP",
      forwarded: "Forwarded",
      dropped: "Dropped",
    },
    notices: {
      "config-yaml": "Invalid YAML",
      "config-helm": "Chart rendering failed",
      "config-compose": "Override requires a base file",
      "worker-access": "Cannot list nodes. The filter shows nodes hosting visible Pods.",
      endpoints: "Services or EndpointSlices could not be read.",
      sources: "Source indexing was limited by project size.",
      owners: "Some resource types could not be read.",
      observations: "Observation coverage is partial.",
      limit: "Only part of this runtime was loaded.",
      helm: "Some stored Helm manifests could not be read.",
      "helm-missing": "The project contains Helm charts. Configure the Helm executable in Tools.",
      "inventory-coverage": "The map loads supported kinds and CRDs declared in the project. EndpointSlices appear as links. Secrets are available separately in Pod details.",
    },
  },
};
const icons = {
  container: Box,
  network: Network,
  pod: Boxes,
  service: Workflow,
  resource: Server,
};
const emptyNodes: DevOpsNode[] = [];
const emptyLinks: DevOpsLink[] = [];
const containerSigns = { add: "+", remove: "−", image: "↻" } as const;
const initial: DevOpsQuery = {
  runtime: "docker",
  context: "",
  namespace: "",
  observations: false,
  relay: "",
};
const isObserved = (link: DevOpsLink) =>
  link.kind === "tcp" || link.kind === "forwarded" || link.kind === "dropped";
function trace(from: { x: number; y: number }, to: { x: number; y: number }) {
  const a = from.y + height / 2,
    b = to.y + height / 2;
  if (from.x === to.x)
    return `M ${from.x + width} ${a} C ${from.x + width + 36} ${a}, ${to.x + width + 36} ${b}, ${to.x + width} ${b}`;
  const x = from.x < to.x ? from.x + width : from.x,
    y = from.x < to.x ? to.x : to.x + width,
    mid = (x + y) / 2;
  return `M ${x} ${a} C ${mid} ${a}, ${mid} ${b}, ${y} ${b}`;
}

export function DevOpsView({
  visible,
  locale,
  onOpen,
  onOpenProject,
  onToolSettings,
  drafts,
  hasProject,
  onCompare,
  compareFile,
  consumeCompareFile,
  onSnapshot,
  preferences,
  onRemember,
  environment,
}: {
  preferences?: DevOpsPreferences;
  environment?: DevOpsEnvironment;
  onRemember: (preferences: DevOpsPreferences) => Promise<void>;
  onSnapshot?:(snapshot:DevOpsSnapshot|null)=>void;
  compareFile: { path: string; line: number } | null;
  consumeCompareFile: () => void;
  onCompare: (
    file: string,
    diff: { original: string; modified: string },
    baseline: string,
  ) => void;
  drafts: import("../shared/devops").DevOpsDraft[];
  hasProject: boolean;
  visible: boolean;
  locale: Locale;
  onOpen: (source: DeploymentSource) => void;
  onOpenProject: () => void;
  onToolSettings: () => void;
}) {
  const t = text[locale],
    ru = locale === "ru";
  const [origin, setOrigin] = useState<"live" | "local" | "github">("live"),
    [repo, setRepo] = useState(""),
    [ref, setRef] = useState(""),
    [folder, setFolder] = useState("");
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{if(!expanded)return;const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false);};window.addEventListener("keydown",escape);return ()=>window.removeEventListener("keydown",escape);},[expanded]);
  const viewport = useRef<HTMLDivElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const relayRef = useRef<HTMLInputElement>(null);
  const [relayMissing, setRelayMissing] = useState(false);
  const overview = useRef<{ zoom:number; left:number; top:number; search:string } | null>(null);
  const restoringOverview = useRef(false);
  const [size, setSize] = useState({ w: 800, h: 500 }),
    [zoom, setZoom] = useState(1);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    const el = viewport.current;
    if (!el || !visible) return;
    const update = () => {
      if (el.clientWidth && el.clientHeight)
        setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  const [valuesFile, setValuesFile] = useState(""),
    [overlay, setOverlay] = useState("");
  const configInput = (kind: "local" | "github") =>
    kind === "local"
      ? environment ? ({ kind, drafts, workspace: environment.workspace, valuesFiles: environment.valuesFiles,
          chart: environment.chart, release: environment.release, overlay: environment.overlay } as const)
        : ({ kind, drafts, valuesFile, overlay } as const)
      : ({ kind, repository: repo, ref, folder, valuesFile, overlay } as const);
  const [owner, setOwner] = useState(""),
    [connection, setConnection] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "matched" | "unmatched" | "changed">("all");
  const lastInventory = useRef<{ key: string; ids: Set<string> } | null>(null);
  const [newResources, setNewResources] = useState<Set<string>>(() => new Set());
  const [plan, setPlan] = useState<{ query: DevOpsQuery; snapshot: DevOpsSnapshot } | null>(null);
  const [planError, setPlanError] = useState("");
  const [picker, setPicker] = useState<DevOpsNode[] | null>(null);
  const [pick, setPick] = useState("");
  const pickRevision = useRef(0);
  const [comparing, setComparing] = useState(false);
  const namespaceList = useRef<string[]>([]);
  const namespaceControl = useRef<HTMLSelectElement>(null);
  const [customNamespace, setCustomNamespace] = useState(false);
  const connectionRevision = useRef(0);
  async function compare(node: DevOpsNode, source: "local" | "github") {
    const id = ++pickRevision.current;
    setComparing(true);
    setFailure("");
    try {
      const target = comparisonTarget();
      const result = await window.sreda.compareDevOpsConfig(configInput(source), target, node.id);
      if (id === pickRevision.current) {
        setPicker(null);
        onCompare(
          node.name + ".yaml",
          result,
          (ru ? "Кластер" : "Cluster") +
            " (" +
            (environment?.name || target.context || t.current) +
            ") → " +
            (source === "github"
              ? "GitHub"
              : ru
                ? "Локальный YAML"
                : "Local YAML"),
        );
      }
    } catch (e) {
      if (id === pickRevision.current) setFailure(actionError(e, locale));
    } finally {
      if (id === pickRevision.current) setComparing(false);
    }
  }
  function comparisonTarget(): DevOpsQuery {
    const selected = applied ?? query;
    return { ...selected, runtime: "kubernetes", context: selected.runtime === "kubernetes" ? selected.context : "" };
  }
  async function compareMap() {
    const source = origin === "github" ? "github" : "local";
    const id = ++request.current;
    setBusy(true);
    setFailure("");
    setOnlyObserved(false);
    setAuto(false);
    try {
      const result = await window.sreda.compareDevOpsMap(configInput(source), comparisonTarget());
      if (id === request.current) {
        setOrigin(source);
        setSnapshot(result);
        setOwner("");
        setSearch("");
        setSelected("");
      }
    } catch (e) {
      if (id === request.current) setFailure(actionError(e, locale));
    } finally {
      if (id === request.current) setBusy(false);
    }
  }
  async function chooseComparison(path?: string, line?: number) {
    const id = ++pickRevision.current;
    setFailure("");
    setComparing(true);
    setPicker(null);
    try {
      const target = environment || query.runtime === "kubernetes" ? comparisonTarget() : undefined;
      const inventory = await window.sreda.devopsConfiguration(configInput("local"), target);
      if (id !== pickRevision.current) return;
      const options = inventory.nodes.filter(
        (n) =>
          n.id.startsWith('["k8s"') &&
          (!path || n.sources.some((s) => s.path === path)),
      );
      if (
        !options.length &&
        inventory.notices.some((n) => n.code === "config-yaml")
      )
        throw Error(
          "DEVOPS_INVALID_YAML " +
            inventory.notices
              .filter((n) => n.code === "config-yaml")
              .map((n) => n.detail)
              .join(", "),
        );
      if (!options.length)
        throw Error(
          ru
            ? "В выбранных файлах нет ресурсов Kubernetes для сравнения. Проверьте apiVersion, kind и metadata.name или откройте папку чарта."
            : "No Kubernetes resources to compare. Check apiVersion, kind and metadata.name, or open the chart folder.",
        );
      const nearest = line === undefined ? undefined : options.flatMap(node =>
        node.sources.filter(source => source.path === path && source.line <= line)
          .map(source => ({ id: node.id, line: source.line })),
      ).sort((a, b) => b.line - a.line)[0];
      setPick(nearest?.id ?? options.find(node => preview.planned.has(node.id))?.id ?? options[0].id);
      setPicker(options);
    } catch (e) {
      if (id === pickRevision.current) setFailure(actionError(e, locale));
    } finally {
      if (id === pickRevision.current) setComparing(false);
    }
  }
  useEffect(() => {
    if (compareFile) {
      consumeCompareFile();
      void chooseComparison(compareFile.path, compareFile.line);
    }
  }, [compareFile]);

  const workerList = useRef<string[]>([]);
  const [customContext, setCustomContext] = useState(false);
  function invalidate() {
    overview.current = null;
    restoringOverview.current = false;
    request.current++;
    workerList.current = [];
    pickRevision.current++;
    setPicker(null);
    setComparing(false);
    connectionRevision.current++;
    setConnection("");
    setSnapshot(null);
    lastInventory.current = null;
    setNewResources(new Set());
    setSourceFilter("all");
    setPlan(null);
    setPlanError("");
    setBusy(false);
    setApplied(null);
    setSelected("");
    setFailure("");
    setOnlyObserved(false);
    setAuto(false);
    setOwner("");
  }
  async function configureCluster() {
    try {
      const config = await window.sreda.chooseDevOpsKubeconfig();
      if (!config) return;
      invalidate();
      const previous = remembered.current?.kubernetes;
      const sameFile = previous?.kubeconfig === config.file;
      const context = sameFile && (!previous.context || config.contexts.includes(previous.context))
        ? previous.context : config.current || config.contexts[0] || "";
      const sameContext = sameFile && previous.context === context;
      if (!sameContext) namespaceList.current = [];
      setCustomNamespace(false);
      setCustomContext(false);
      setContexts(config.contexts);
      const next = {
        ...query,
        worker: "",
        namespace: sameContext ? previous.namespace : "",
        kubeconfig: config.file,
        context,
        observations: false,
        relay: "",
      };
      setObservations("off");
      updateConnection(next);
      void refresh(next);
    } catch (err) {
      setFailure(actionError(err, locale));
    }
  }
  async function checkCluster() {
    const id = ++connectionRevision.current;
    setConnection(ru ? "Проверка…" : "Checking…");
    try {
      const result = await window.sreda.testDevOpsKubeConnection(query);
      if (id === connectionRevision.current)
        setConnection(
          [result.context, result.server, result.version].join(" · "),
        );
    } catch (err) {
      if (id === connectionRevision.current)
        setConnection(actionError(err, locale));
    }
  }
  async function scan(source: "local" | "github") {
    const id = ++request.current;
    setBusy(true);
    setFailure("");
    try {
      const target = source === "local" && environment ? comparisonTarget() : undefined;
      const result = await window.sreda.devopsConfiguration(configInput(source), target);
      if (id === request.current) {
        setSnapshot(result);
        setSelected("");
      }
    } catch (err) {
      if (id === request.current) setFailure(actionError(err, locale));
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  const remembered = useRef(preferences);
  const [query, setQuery] = useState<DevOpsQuery>(() => preferences?.runtime === "kubernetes"
    ? { ...initial, ...preferences.kubernetes, runtime: "kubernetes" }
    : initial),
    [snapshot, setSnapshot] = useState<DevOpsSnapshot | null>(null);
  const [applied, setApplied] = useState<DevOpsQuery | null>(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const [observations, setObservations] = useState("off"),
    [onlyObserved, setOnlyObserved] = useState(false);
  const [selected, setSelected] = useState(""),
    [search, setSearch] = useState(""),
    [auto, setAuto] = useState(false);
  const request = useRef(0),
    running = useRef(false),
    initialized = useRef(false),
    sourcesRef = useRef<HTMLDivElement>(null);
  const [contexts, setContexts] = useState<string[]>([]);
  useEffect(() => {
    if (!visible || origin !== "live" || query.runtime !== "kubernetes") return;
    let active = true;
    void window.sreda.listDevOpsKubeContexts(query).then(list => {
      if (active) setContexts(list);
    }).catch(() => { /* The map reports connection errors. */ });
    return () => { active = false; };
  }, [visible, origin, query.runtime, query.kubeconfig]);
  useEffect(() => {
    if (!environment) return;
    const selected = environment.connection, previous = remembered.current?.kubernetes;
    if (previous?.kubeconfig === selected.kubeconfig &&
        previous?.context === selected.context && previous?.namespace === selected.namespace) return;
    remembered.current = { runtime: "kubernetes", kubernetes: selected };
    const next = { ...initial, ...selected, runtime: "kubernetes" as const };
    invalidate();
    namespaceList.current = [];
    setContexts([]);
    setCustomContext(false);
    setCustomNamespace(false);
    setObservations("off");
    setOrigin("live");
    setQuery(next);
    if (visible && initialized.current) void refresh(next);
  }, [environment?.connection.kubeconfig, environment?.connection.context, environment?.connection.namespace]);
  function remember(next: DevOpsQuery) {
    const kubernetes = next.runtime === "kubernetes"
      ? { context: next.context.trim(), namespace: next.namespace.trim(), kubeconfig: next.kubeconfig }
      : remembered.current?.kubernetes;
    const previous = remembered.current;
    if (previous?.runtime === next.runtime && previous.kubernetes?.context === kubernetes?.context &&
        previous.kubernetes?.namespace === kubernetes?.namespace && previous.kubernetes?.kubeconfig === kubernetes?.kubeconfig) return;
    const value = { runtime: next.runtime, kubernetes };
    remembered.current = value;
    void onRemember(value).catch(error => {
      if (remembered.current !== value) return;
      remembered.current = previous;
      setFailure(actionError(error, locale));
    });
  }
  function updateConnection(next: DevOpsQuery) {
    setQuery(next);
    remember(next);
  }
  async function refresh(next: DevOpsQuery) {
    const revision = ++request.current;
    running.current = true;
    setBusy(true);
    setFailure("");
    try {
      const result = await window.sreda.devopsTopology(next, hasProject);
      if (request.current !== revision) return;
      if (next.runtime === "kubernetes")
        namespaceList.current = [
          ...new Set([
            ...namespaceList.current,
            ...result.nodes.map(n => n.scope).filter((v): v is string => !!v),
            ...(next.namespace ? [next.namespace] : []),
          ]),
        ].sort();
      if (result.contexts.length) setContexts(result.contexts);
      if (next.runtime === "kubernetes")
        workerList.current = [
          ...new Set([
            ...(next.worker ? workerList.current : []),
            ...(result.workerNames ?? []),
          ]),
        ].sort();
      if (next.runtime === "kubernetes")
        setOwner((current) =>
          result.nodes.some((n) => workloadKey(n) === current) ? current : "",
        );
      if (next.runtime === "kubernetes") {
        const key = JSON.stringify([next.kubeconfig, next.context, next.namespace, next.worker]);
        const previous = lastInventory.current;
        const ids = new Set(result.nodes.map(node => node.id));
        setNewResources(previous?.key === key
          ? new Set([...ids].filter(id => !previous.ids.has(id))) : new Set());
        lastInventory.current = { key, ids };
      } else {
        setNewResources(new Set());
        lastInventory.current = null;
      }
      setSnapshot(result);
      setApplied(next);
      if (!next.observations) setOnlyObserved(false);
      setSelected((id) =>
        result.nodes.some((node) => node.id === id) ? id : "",
      );
    } catch (error) {
      if (request.current === revision) setFailure(actionError(error, locale));
    } finally {
      if (request.current === revision) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  useEffect(() => {
    if (visible && !initialized.current) {
      initialized.current = true;
      void refresh(query);
    }
  }, [visible]);
  useEffect(() => {
    if (!visible || !auto || !applied) return;
    const interval = setInterval(() => {
      if (!running.current) void refresh(applied);
    }, 15000);
    return () => clearInterval(interval);
  }, [visible, auto, applied]);
  useEffect(() => {
    if (!visible || origin !== "live" || !hasProject ||
        applied?.runtime !== "kubernetes") return;
    let active = true;
    const timer = setTimeout(() => {
      void window.sreda.compareDevOpsMap(configInput("local"), applied)
        .then(snapshot => {
          if (active) {
            setPlan({ query: applied, snapshot });
            setPlanError("");
          }
        })
        .catch(error => {
          if (!active) return;
          setPlan(null);
          setPlanError(errorMessage(error) === "DEVOPS_NO_DECLARATIONS" ? "" : actionError(error, locale));
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [visible, origin, applied, snapshot?.sampledAt, hasProject, drafts, overlay, valuesFile, locale, environment]);
  function apply(event: React.FormEvent) {
    event.preventDefault();
    const relay = observations === "hubble" ? query.relay.trim() : "";
    if (observations === "hubble" && !relay) {
      const options = optionsRef.current;
      if (options && !options.matches(":popover-open")) options.showPopover();
      relayRef.current?.focus();
      setRelayMissing(true);
      return;
    }
    const next = {
      ...query,
      context: query.context.trim(),
      namespace: query.namespace.trim(),
      relay,
      observations: observations !== "off",
    };
    optionsRef.current?.hidePopover();
    updateConnection(next);
    void refresh(next);
  }
  useEffect(()=>{onSnapshot?.(snapshot);},[snapshot,onSnapshot]);
  const rawInventory = snapshot?.nodes ?? emptyNodes;
  const clusterView = origin === "live" && applied?.runtime === "kubernetes";
  const planSnapshot = clusterView && plan?.query === applied ? plan.snapshot : null;
  const profileMatches = useMemo(() => profileSourceMatches(rawInventory, environment ? planSnapshot : null),
    [rawInventory, environment, planSnapshot]);
  const inventory = useMemo(() => !profileMatches.size ? rawInventory : rawInventory.map(node => {
    const match = profileMatches.get(node.id);
    return match && !node.sources.length ? { ...node, sources: match.sources, sourceMatch: "profile-render" as const, sourceIssue: undefined } : node;
  }), [rawInventory, profileMatches]);
  const preview = useMemo(() => plannedMap(inventory, applied?.worker ? null : planSnapshot), [inventory, planSnapshot, applied?.worker]);
  const containerPreviews = useMemo(() => workloadContainerPreviews(inventory, planSnapshot), [inventory, planSnapshot]);
  const settingsPlan = planSnapshot ?? (snapshot?.comparison?.baseline === "cluster" ? snapshot : null);
  const settings = useMemo(
    () => kubernetesSettingsPreviews(inventory, settingsPlan, !!planSnapshot && !applied?.worker),
    [inventory, settingsPlan, planSnapshot, applied?.worker],
  );
  const allLinks = useMemo(() => preview.links.length
    ? [...(snapshot?.links ?? emptyLinks), ...preview.links]
    : snapshot?.links ?? emptyLinks, [snapshot, preview]);
  const nodes = useMemo(() => clusterView
    ? [...inventory, ...preview.nodes, ...settings.unrepresented] : inventory,
  [inventory, clusterView, preview, settings]);
  const sourceStatus = (item: DevOpsNode) => {
    if (preview.planned.has(item.id)) return "planned";
    if (settings.byNode.has(item.id) || containerPreviews.get(item.id)?.local.length) return "changed";
    return item.sources.length ? "matched" : "unmatched";
  };
  const sourceState = {
    planned: ru ? "Не развёрнут" : "Not deployed",
    changed: ru ? "Отличается от декларации" : "Differs from declaration",
    matched: ru ? "Исходник сопоставлен" : "Source matched",
    unmatched: ru ? "Источник не установлен" : "Source unresolved",
  };
  const byId = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const node = byId.get(selected),
    liveLinks = useMemo(
      () => (onlyObserved ? allLinks.filter(isObserved) : allLinks),
      [allLinks, onlyObserved],
    );
  const selectedContainers = node && containerPreviews.get(node.id);
  const selectedSettings = node && settings.byNode.get(node.id);
  const compareNode = selectedSettings?.manifest ?? selectedContainers?.manifest ?? (node && profileMatches.get(node.id)) ??
    (node?.id.startsWith('["k8s"') && (origin !== "live" || preview.planned.has(node.id)) ? node : undefined);
  const found = search.trim().toLowerCase(),
    seenByTraffic = onlyObserved
      ? new Set(liveLinks.flatMap((link) => [link.from, link.to]))
      : undefined;
  const workloadOptions = useMemo(
    () => [...new Set(nodes.map(workloadKey).filter(Boolean))].sort(),
    [nodes],
  );
  const { shown, links, graph } = useMemo(() => {
    const members = new Set(
      nodes.filter((n) => owner && workloadKey(n) === owner).map((n) => n.id),
    );
    const neighbors = new Set<string>();
    if (owner)
      for (const l of allLinks) {
        if (members.has(l.to)) neighbors.add(l.from);
        if (members.has(l.from)) neighbors.add(l.to);
      }
    const shown = nodes.filter(
      (item) =>
        (!clusterView || sourceFilter === "all" ||
          (sourceFilter === "matched" ? ["matched", "changed"].includes(sourceStatus(item)) : sourceStatus(item) === sourceFilter)) &&
        (!owner || members.has(item.id) || neighbors.has(item.id)) &&
        (!seenByTraffic || seenByTraffic.has(item.id)) &&
        (!found ||
          [
            item.name,
            item.scope,
            item.host,
            item.owner,
            item.resourceKind,
            item.managedBy,
            ...(item.images ?? []),
            ...(item.containers ?? []).map(container => container.name),
            ...[
              ...(containerPreviews.get(item.id)?.local ?? []),
              ...(containerPreviews.get(item.id)?.template ?? []),
            ].flatMap(({ container, previousImage }) => [container.name, container.image, previousImage]),
            ...(settings.byNode.get(item.id)?.change.fields ?? []).flatMap(field => [field.name, field.before, field.after]),
          ].some((v) => v?.toLowerCase().includes(found))),
    );
    const shownIds = new Set(shown.map((n) => n.id));
    const links = liveLinks.filter(
      (l) => shownIds.has(l.from) && shownIds.has(l.to),
    );
    return { shown, links, graph: mapLayout(shown, links, size.w) };
  }, [nodes, allLinks, liveLinks, found, owner, size.w, onlyObserved, containerPreviews, settings, clusterView, sourceFilter, preview]);
  const padX = Math.max(800,window.innerWidth),
    padY = Math.max(600,window.innerHeight);
  function frame(scale: number, center: boolean) {
    const el = viewport.current;
    if (!el) return;
    setZoom(scale);
    requestAnimationFrame(() =>
      el.scrollTo(
        graph.width * scale <= el.clientWidth || center
          ? padX + (graph.width * scale - el.clientWidth) / 2
          : padX - 12,
        graph.height * scale <= el.clientHeight || center
          ? padY + (graph.height * scale - el.clientHeight) / 2
          : padY - 12,
      ),
    );
  }
  const zoomAt = useCallback(
    (scale: number, x?: number, y?: number) => {
      const el = viewport.current;
      if (!el) return;
      const next = Math.min(3, Math.max(0.08, scale));
      if (next === zoom) return;
      const px = x ?? el.clientWidth / 2,
        py = y ?? el.clientHeight / 2;
      const left = padX + ((el.scrollLeft + px - padX) * next) / zoom - px;
      const top = padY + ((el.scrollTop + py - padY) * next) / zoom - py;
      flushSync(() => setZoom(next));
      el.scrollTo(left, top);
    },
    [padX, padY, zoom],
  );
  const comparison = planSnapshot?.comparison ?? snapshot?.comparison;
  const missingHelm = snapshot?.notices.some(notice => notice.code === "helm-missing");
  const mapNotices = snapshot?.notices.filter(notice => notice.code !== "helm-missing") ?? [];
  const added = useMemo(
    () => planSnapshot ? preview.planned : new Set(comparison?.added),
    [planSnapshot, preview, comparison],
  );
  const hasNodes = shown.length > 0;
  useEffect(() => {
    const el = viewport.current;
    if (!el || !visible || !hasNodes) return;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.shiftKey) return;
      event.preventDefault();
      const bounds = el.getBoundingClientRect();
      const px =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? el.clientHeight
            : 1);
      const step = Math.max(-300, Math.min(300, px));
      zoomAt(
        zoom * Math.exp(-step * 0.0018),
        event.clientX - bounds.left,
        event.clientY - bounds.top,
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [visible, hasNodes, zoom, zoomAt]);
  function fit() {
    frame(
      Math.max(
        0.08,
        Math.min(1, (size.w - 24) / graph.width, (size.h - 24) / graph.height),
      ),
      true,
    );
  }
  useEffect(() => {
    if (restoringOverview.current && !owner && overview.current && visible) {
      const saved = overview.current;
      overview.current = null;
      restoringOverview.current = false;
      setZoom(saved.zoom);
      const id = requestAnimationFrame(() => viewport.current?.scrollTo(saved.left, saved.top));
      return () => cancelAnimationFrame(id);
    }
    if (hasNodes && visible) frame(1, false);
  }, [owner, found, origin, query.worker, hasNodes, visible]);
  function focusWorkload(key: string) {
    const el = viewport.current;
    if (key && !owner && el) overview.current = {zoom, left:el.scrollLeft, top:el.scrollTop, search};
    restoringOverview.current = !key && !!owner && !!overview.current;
    setOwner(key);
    setSelected("");
    setSearch(restoringOverview.current ? overview.current!.search : "");
  }
  function chooseWorker(worker: string) {
    const next = { ...query, worker };
    overview.current = null;
    restoringOverview.current = false;
    setOwner("");
    setSelected("");
    setQuery(next);
    void refresh({...next, observations:observations !== "off", relay:observations === "hubble" ? next.relay : ""});
  }
  const onWorker = origin === "live" && query.runtime === "kubernetes" && !!query.worker;
  const backLabel = owner ? (ru ? "Назад ко всем приложениям" : "Back to all workloads")
    : onWorker ? (ru ? "Назад ко всем нодам" : "Back to all nodes") : (ru ? "Назад к карте" : "Back to map");
  const touches = node
    ? allLinks.filter(link => (link.from === node.id || link.to === node.id) &&
        byId.has(link.from) && byId.has(link.to))
    : [];
  const linkKinds = [
    ...new Set((snapshot ? liveLinks : []).map((link) => link.kind)),
  ];
  function open(item: DevOpsNode) {
    setSelected(item.id);
    if (item.sources.length === 1) onOpen(item.sources[0]);
    else
      requestAnimationFrame(() =>
        sourcesRef.current?.querySelector("button")?.focus(),
      );
  }
  const containerList = (containers: KubeContainer[]) => (
    <ul className="devops-images">
      {containers.map(container => (
        <li key={containerKey(container)}>
          <strong>{container.name}</strong>
          {container.kind === "init" && " · init"}
          {container.kind === "ephemeral" && (ru ? " · отладочный" : " · ephemeral")}
          {container.image && <code>{container.image}</code>}
        </li>
      ))}
    </ul>
  );
  const containerChangeList = (changes: ContainerChange[]) => (
    <ul className="devops-images">
      {changes.map(({ action, container, previousImage }) => (
        <li key={containerKey(container)} data-change={action}>
          <strong>{containerSigns[action]} {container.name}</strong>
          {container.kind === "init" && " · init"}
          {container.kind === "ephemeral" && (ru ? " · отладочный" : " · ephemeral")}
          {action === "remove" && (ru ? " · удалён" : " · removed")}
          {action === "image" && (ru ? " · образ изменён" : " · image changed")}
          {container.image && <code>{previousImage ? previousImage + " → " : ""}{container.image}</code>}
        </li>
      ))}
    </ul>
  );
  const portLabel = ru ? "Порты" : "Ports";
  const environmentLabel = ru ? "Окружение" : "Environment";
  const replicaLabel = ru ? "Реплики" : "Replicas";
  const fieldLabel = (category: "port" | "environment") =>
    category === "port" ? portLabel : environmentLabel;
  const previewLabel = origin === "github" ? "GitHub" : (ru ? "Локальный YAML" : "Local YAML");
  const envValue = ru ? "значение в YAML" : "value in YAML";
  return (
    <section className="devops-view" data-expanded={expanded} hidden={!visible} aria-label={t.title}>
      <div className="devops-heading">
        <div>
          <Network size={20} />
          <h1>{t.title}</h1>
        </div>
        {snapshot && (
          <span className="devops-time">
            {t.updated}{" "}
            <time dateTime={new Date(snapshot.sampledAt).toISOString()}>
              {new Date(snapshot.sampledAt).toLocaleTimeString(locale)}
            </time>
          </span>
        )}
      </div>
      <div className="devops-connections">
      <div className="devops-controls">
        <label>
          {ru ? "Источник карты" : "Map source"}
          <select
            aria-label={ru ? "Источник карты" : "Map source"}
            value={origin}
            onChange={(event) => {
              const value = event.target.value as typeof origin;
              invalidate();
              setOrigin(value);
              if (value === "local") void scan(value);
              if (value === "live") void refresh(query);
            }}
          >
            <option value="live">
              {ru ? "Запущенная инфраструктура" : "Live infrastructure"}
            </option>
            <option value="local">
              {ru ? "Файлы проекта" : "Project files"}
            </option>
            <option value="github">GitHub</option>
          </select>
        </label>
        {origin === "github" && (
          <>
            <label>
              GitHub URL
              <input
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="https://github.com/owner/repo"
              />
            </label>
            <label>
              {ru ? "Ветка / коммит" : "Branch / commit"}
              <input
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                placeholder="HEAD"
              />
            </label>
            <label>
              {ru ? "Папка" : "Folder"}
              <input
                placeholder={ru ? "Корень репозитория" : "Repository root"}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              />
            </label>
          </>
        )}
        {origin !== "live" && (!environment || origin === "github") && (
          <details>
            <summary>Helm / Kustomize</summary>
            <label>
              Values YAML
              <input
                placeholder={ru ? "По умолчанию из чарта" : "Chart defaults"}
                value={valuesFile}
                onChange={(e) => setValuesFile(e.target.value)}
              />
            </label>
            <label>
              Kustomization YAML
              <input
                value={overlay}
                onChange={(e) => setOverlay(e.target.value)}
              />
            </label>
          </details>
        )}
        {origin !== "live" && (
          <button className="primary" disabled={busy} onClick={() => void scan(origin)}>
            {ru ? "Построить карту" : "Build map"}
          </button>
        )}
        {snapshot?.configuration && (
          <span>
            {ru ? "По декларациям" : "Declared"} ·{" "}
            {snapshot.configuration.files} {ru ? "файлов" : "files"}{" "}
            {snapshot.configuration.revision?.slice(0, 10)}
          </span>
        )}
      </div>
      {origin === "live" && (
        <form className="devops-controls" onSubmit={apply}>
          <label>
            {t.runtime}
            <select
              aria-label={t.runtime}
              value={query.runtime}
              onChange={(event) => {
                const runtime = event.target.value as DevOpsQuery["runtime"],
                  next = { ...initial, ...(runtime === "kubernetes" ? remembered.current?.kubernetes : undefined), runtime };
                invalidate();
                namespaceList.current = [];
                setCustomNamespace(false);
                setCustomContext(false);
                updateConnection(next);
                setObservations("off");
                setOnlyObserved(false);
                setSearch("");
                setSnapshot(null);
                setApplied(null);
                setSelected("");
                setContexts([]);
                void refresh(next);
              }}
            >
              {!environment && <option value="docker">Docker</option>}
              <option value="kubernetes">Kubernetes</option>
            </select>
          </label>
          <label>
            {t.context}
            <select
              aria-label={t.context}
              value={customContext ? "@custom" : query.context}
              onChange={(event) => {
                if (event.target.value === "@custom") {
                  setCustomContext(true);
                  return;
                }
                setCustomContext(false);
                invalidate();
                namespaceList.current = [];
                setCustomNamespace(false);
                const next = {
                  ...query,
                  context: event.target.value,
                  namespace: "",
                  worker: "",
                };
                updateConnection(next);
                setObservations("off");
                void refresh({ ...next, observations: false, relay: "" });
              }}
            >
              <option value="">
                {query.kubeconfig
                  ? ru
                    ? "Текущий контекст файла"
                    : "File's current context"
                  : t.current}
              </option>
              {[
                ...new Set(
                  [...contexts, query.context].filter(Boolean),
                ),
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
              <option value="@custom">
                {ru ? "Ввести имя…" : "Enter name…"}
              </option>
            </select>
            {customContext && (
              <input
                aria-label={ru ? "Имя контекста" : "Context name"}
                value={query.context}
                onBlur={() => remember(query)}
                onChange={(e) => {
                  invalidate();
                  namespaceList.current = [];
                  setCustomNamespace(false);
                  setQuery({ ...query, context: e.target.value, namespace: "", worker: "" });
                }}
              />
            )}
          </label>
          {query.runtime === "kubernetes" && (
            <button type="button" className="map-kubeconfig" onClick={() => void configureCluster()}
              aria-label={ru ? "Выбрать kubeconfig" : "Choose kubeconfig"} title={query.kubeconfig}>
              <FolderOpen size={15} />
              <span>{ru ? "Выбрать kubeconfig" : "Choose kubeconfig"}</span>
              {query.kubeconfig && <small className="map-config-name">{query.kubeconfig.split(/[\\/]/).at(-1)}</small>}
            </button>
          )}
          {query.runtime === "kubernetes" && (
            <label>
              {t.scope}
              <select
                ref={namespaceControl}
                aria-label={t.scope}
                value={customNamespace ? "@custom" : query.namespace}
                onChange={(e) => {
                  if (e.target.value === "@custom") {
                    setCustomNamespace(true);
                    return;
                  }
                  setCustomNamespace(false);
                  invalidate();
                  const next = {
                    ...query,
                    namespace: e.target.value,
                    worker: "",
                  };
                  updateConnection(next);
                  void refresh({
                    ...next,
                    observations: observations !== "off",
                    relay: observations === "hubble" ? next.relay : "",
                  });
                }}
              >
                <option value="">{t.namespace}</option>
                {[
                  ...new Set(
                    [...namespaceList.current, query.namespace].filter(Boolean),
                  ),
                ].map((n) => (
                  <option key={n}>{n}</option>
                ))}
                <option value="@custom">
                  {ru ? "Ввести namespace…" : "Enter namespace…"}
                </option>
              </select>
              {customNamespace && (
                <input
                  aria-label={ru ? "Имя namespace" : "Namespace name"}
                  value={query.namespace}
                  onBlur={() => remember(query)}
                  onChange={(e) => {
                    invalidate();
                    setQuery({
                      ...query,
                      namespace: e.target.value,
                      worker: "",
                    });
                  }}
                />
              )}
            </label>
          )}
          <button type="submit" className="primary devops-refresh" disabled={busy}>
            <RefreshCw size={15} />
            {t.refresh}
          </button>
          <button type="button" className="map-options-trigger" popoverTarget="map-options">
            <Settings2 size={15} />
            {ru ? "Настройки карты" : "Map settings"}
            <ChevronDown size={13} />
          </button>
          <div ref={optionsRef} id="map-options" className="map-popover map-options" popover="auto"
            role="region" aria-label={ru ? "Настройки карты" : "Map settings"}>
          <label>
            {t.source}
            <select
              aria-label={t.source}
              value={observations}
              onChange={(event) => {
                setRelayMissing(false);
                setObservations(event.target.value);
              }}
            >
              <option value="off">{t.off}</option>
              <option value="tcp">{t.tcp}</option>
              {query.runtime === "kubernetes" && (
                <option value="hubble">{t.hubble}</option>
              )}
            </select>
          </label>
          {observations === "hubble" && (
            <label>
              {t.relay}
              <input
                ref={relayRef}
                aria-invalid={relayMissing || undefined}
                aria-describedby={relayMissing ? "map-relay-error" : undefined}
                value={query.relay}
                placeholder="localhost:4245"
                onChange={(event) => {
                  setRelayMissing(false);
                  setQuery({ ...query, relay: event.target.value });
                }}
              />
              {relayMissing && <small id="map-relay-error" className="error" role="alert">
                {ru ? "Укажите адрес Hubble Relay, например localhost:4245." : "Enter the Hubble Relay address, for example localhost:4245."}
              </small>}
            </label>
          )}
          {(observations !== (applied?.observations ? applied.relay ? "hubble" : "tcp" : "off") ||
            (observations === "hubble" && query.relay.trim() !== applied?.relay)) && (
            <button type="submit" className="primary">
              <RefreshCw size={15} />
              {ru ? "Применить наблюдение" : "Apply observation settings"}
            </button>
          )}
          <label className="devops-auto">
            <input
              type="checkbox"
              checked={auto}
              onChange={(event) => setAuto(event.target.checked)}
            />
            {t.auto}
          </label>
          {query.runtime === "kubernetes" && (
            <>
              <button type="button" onClick={() => void checkCluster()}>
                {ru ? "Проверить подключение" : "Test connection"}
              </button>
              {query.kubeconfig && (
                <button
                  type="button"
                  onClick={() => {
                    invalidate();
                    namespaceList.current = [];
                    setCustomNamespace(false);
                    setCustomContext(false);
                    setContexts([]);
                    setObservations("off");
                    const next = { ...initial, runtime: query.runtime };
                    updateConnection(next);
                    void refresh(next);
                  }}
                >
                  {ru ? "Системный kubeconfig" : "System kubeconfig"}
                </button>
              )}
            </>
          )}
          </div>
          {connection && query.runtime === "kubernetes" && <output className="map-connection-status">{connection}</output>}
        </form>
      )}
      </div>
      <div className="devops-tools">
        {clusterView && <label>
          {ru ? "Сопоставление" : "Source matching"}{" "}
          <select value={sourceFilter} onChange={event => {
            setSourceFilter(event.target.value as typeof sourceFilter);
            setSelected("");
          }}>
            <option value="all">{ru ? "Все ресурсы" : "All resources"}</option>
            <option value="unmatched">{ru ? "Несопоставленные" : "Unmatched"}</option>
            <option value="matched">{ru ? "Только сопоставленные" : "Matched only"}</option>
            <option value="changed">{ru ? "Отличаются от YAML" : "Differ from YAML"}</option>
          </select>
        </label>}
        {origin === "live" && query.runtime === "kubernetes" && (
          <label>
            {ru ? "Рабочая нода" : "Worker node"}{" "}
            <select
              aria-label={ru ? "Рабочая нода" : "Worker node"}
              value={query.worker ?? ""}
              onChange={(e) => chooseWorker(e.target.value)}
            >
              <option value="">{ru ? "Все ноды" : "All nodes"}</option>
              {[
                ...new Set(
                  [...workerList.current, query.worker].filter(
                    (v): v is string => !!v,
                  ),
                ),
              ].map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
        )}
        {(workloadOptions.length > 0 || owner) && (
          <label>
            Workload{" "}
            <select
              value={owner}
              onChange={(e) => focusWorkload(e.target.value)}
            >
              <option value="">
                {ru ? "Все приложения" : "All workloads"}
              </option>
              {workloadOptions.map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
          </label>
        )}
        <label className="devops-find">
          <Search size={16} />
          <input
            aria-label={t.find}
            placeholder={t.find}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button type="button" className="map-compare-trigger" popoverTarget="map-compare">
          <GitCompare size={15} />
          {ru ? "Сравнить" : "Compare"}
          <ChevronDown size={13} />
        </button>
        <div id="map-compare" className="map-popover map-compare" popover="auto"
          role="region" aria-label={ru ? "Сравнение с кластером" : "Compare with cluster"}>
          <button disabled={busy} onClick={(event) => {
            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
            void compareMap();
          }}>
            {ru ? "Сравнить карту с кластером" : "Compare map with cluster"}
          </button>
          <button disabled={comparing} onClick={(event) => {
            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
            void chooseComparison();
          }}>
            {ru ? "Сравнить YAML с кластером" : "Compare YAML with cluster"}
          </button>
        </div>
        {origin === "live" && applied?.observations && (
          <label className="devops-auto">
            <input
              type="checkbox"
              checked={onlyObserved}
              disabled={!applied?.observations}
              onChange={(event) => setOnlyObserved(event.target.checked)}
            />
            <Radio size={14} />
            {locale === "ru"
              ? "Только наблюдаемые связи"
              : "Observed links only"}
          </label>
        )}
        {snapshot?.observation && (
          <span>
            {t.coverage} {snapshot.observation.coverage}/
            {snapshot.observation.total}
          </span>
        )}
        {!!snapshot?.observation?.unavailableReaders && (
          <span>
            {t.noCat} ({snapshot.observation.unavailableReaders})
          </span>
        )}
        {!!snapshot?.observation?.deniedReaders && (
          <span>
            {t.denied} ({snapshot.observation.deniedReaders})
          </span>
        )}
        <span className="devops-total" role="status" aria-atomic="true">
          {t.inventory} {shown.length}/{nodes.length}
          {clusterView && shown.length < nodes.length
            ? ` · ${ru ? "Скрыто" : "Hidden"} ${nodes.length - shown.length}` : ""}
        </span>
      </div>
      {comparison && (!planSnapshot || added.size > 0 || comparison.unverified.length > 0) && (
        <div className="devops-feedback">
          <span className="map-added-key">+ {added.size}</span>
          {comparison.baseline === "disk"
            ? ru
              ? "Новые ресурсы относительно файла на диске"
              : "New resources compared with disk"
            : (planSnapshot
                ? (ru ? "Локальные ресурсы, которых нет в кластере" : "Local resources missing from the cluster")
                : (ru ? "Новые ресурсы относительно кластера" : "New resources compared with cluster")) +
              " · " +
              (query.context || t.current)}
          {!!comparison.unverified.length && (
            <details>
              <summary>
                {ru ? "Не удалось проверить" : "Could not verify"} ·{" "}
                {comparison.unverified.length}
              </summary>
              {comparison.unverified.map((msg) => (
                <p key={msg}>{actionError(msg, locale)}</p>
              ))}
            </details>
          )}
        </div>
      )}
      {clusterView && planError && (
        <div className="devops-feedback" role="status">
          {ru ? "Локальные изменения: " : "Local changes: "}{planError}
        </div>
      )}
      {picker && (
        <div className="devops-controls">
          <label>
            {ru ? "Локальный ресурс" : "Local resource"}
            <select
              aria-label={ru ? "Локальный ресурс" : "Local resource"}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              {picker.map((n) => (
                <option key={n.id} value={n.id}>
                  {[n.scope, n.resourceKind, n.name].join("/")} ·{" "}
                  {n.sources[0]?.relativePath}
                  {preview.planned.has(n.id) && (ru ? " · Не развёрнут" : " · Not deployed")}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={comparing}
            className="primary"
            onClick={() => {
              const n = picker.find((n) => n.id === pick);
              if (n) void compare(n, "local");
            }}
          >
            {ru ? "Показать diff" : "Show diff"} ·{" "}
            {(query.runtime === "kubernetes" && query.context) || t.current}
          </button>
          <button
            onClick={() => {
              pickRevision.current++;
              setPicker(null);
              setComparing(false);
            }}
          >
            {ru ? "Закрыть" : "Close"}
          </button>
        </div>
      )}
      {!!snapshot?.changes?.length && (
        <details className="devops-feedback">
          <summary>
            {ru ? "Изменения связей" : "Changed relationships"} (
            {snapshot.changes.length})
          </summary>
          <pre>{snapshot.changes.join("\n")}</pre>
        </details>
      )}
      {busy && (
        <div className="devops-feedback" role="status">
          {t.loading}
        </div>
      )}
      {failure && (
        <div className="devops-feedback devops-error" role="alert">
          <CircleAlert size={16} />
          <span>
            {snapshot && t.stale + ". "}
            {failure}
            {failure.includes("TOOL_MISSING:") && " " + t.tool}
          </span>
        </div>
      )}
      {missingHelm && (
        <div className="devops-feedback" role="status">
          <span>{t.notices["helm-missing"]}</span>
          <button type="button" onClick={onToolSettings}>{ru ? "Настроить Helm" : "Configure Helm"}</button>
        </div>
      )}
      {!!mapNotices.length && (
        <details className="devops-notices"><summary>{ru?"Примечания к карте":"Map notices"} · {mapNotices.length}</summary>
          {mapNotices.map((notice, index) => (
            <span key={index}>
              {t.notices[notice.code]} {notice.detail}
              {notice.code === "limit" && clusterView && <button type="button" onClick={() => namespaceControl.current?.focus()}>
                {ru ? "Выбрать namespace" : "Choose namespace"}
              </button>}
            </span>
          ))}
        </details>
      )}
      <div className="devops-body" data-inspector={!!node}>
        <div className="devops-map-shell">
          <div className="map-toolbar">
          {(owner || onWorker || node) && (
            <button type="button" className="map-back" onClick={()=>{
              if (owner) focusWorkload("");
              else if (onWorker) chooseWorker("");
              else setSelected("");
            }}><ArrowLeft size={15}/>{backLabel}</button>
          )}
          {(hasNodes||expanded) && (
            <div className="map-camera">
              <button aria-label={expanded?(ru?"Свернуть карту":"Restore map"):(ru?"Развернуть карту":"Expand map")} aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
              <button
                aria-label={ru ? "Уменьшить" : "Zoom out"}
                disabled={zoom <= 0.08}
                onClick={() => zoomAt(zoom / 1.25)}
              >
                −
              </button>
              <button
                onClick={() => zoomAt(1)}
                title={ru ? "Масштаб 100%" : "Reset zoom"}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                aria-label={ru ? "Увеличить" : "Zoom in"}
                disabled={zoom >= 3}
                onClick={() => zoomAt(zoom * 1.25)}
              >
                +
              </button>
              <button onClick={fit}>{ru ? "Вписать" : "Fit"}</button>
            </div>
          )}
          </div>
          <div
            className="devops-map"
            role="region"
            aria-label={t.layout}
            ref={viewport}
            tabIndex={0}
            onPointerDown={(e) => {
              if (!hasNodes || (e.button !== 0 && e.button !== 1)) return;
              suppressClick.current = false;
              const el = e.currentTarget;
              drag.current = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                left: el.scrollLeft,
                top: el.scrollTop,
                moved: false,
              };
              if (e.button === 1) e.preventDefault();
            }}
            onPointerMove={(e) => {
              const d = drag.current,
                el = e.currentTarget;
              if (!d || d.id !== e.pointerId || !e.buttons) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (!d.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
              if (!d.moved) {
                d.moved = true;
                el.setPointerCapture(e.pointerId);
                el.dataset.panning = "true";
              }
              el.scrollTo(d.left - dx, d.top - dy);
            }}
            onPointerUp={(e) => {
              suppressClick.current = !!drag.current?.moved;
              drag.current = null;
              delete e.currentTarget.dataset.panning;
            }}
            onPointerCancel={(e) => {
              drag.current = null;
              delete e.currentTarget.dataset.panning;
            }}
            onClickCapture={(e) => {
              if (suppressClick.current) {
                e.stopPropagation();
                suppressClick.current = false;
              }
            }}
          >
            {shown.length === 0 ? (
              !busy &&
              !failure && (
                <p className="devops-empty">
                  {onlyObserved ? t.noObserved : t.noNodes}
                </p>
              )
            ) : (
              <div
                style={{
                  width: 2 * padX + graph.width * zoom,
                  height: 2 * padY + graph.height * zoom,
                  position: "relative",
                  overflow: "clip",
                }}
              >
                <div
                  className="devops-stage"
                  style={{
                    width: graph.width,
                    height: graph.height,
                    left: padX,
                    top: padY,
                    transformOrigin: "0 0",
                    transform: "scale(" + zoom + ")",
                  }}
                >
                  {graph.frames.map((f) => {
                    const replicas = settings.byWorkload.get(f.key)?.change.replicas;
                    const replicaSummary = replicas ? `${replicaLabel} ${replicas.before} → ${replicas.after}` : "";
                    return (
                    <div
                      key={f.key}
                      className="map-frame"
                      style={{
                        "--kind-hue":kindHue(f.key.split("/").at(-2)??""),
                        left: f.x,
                        top: f.y,
                        width: f.width,
                        height: f.height,
                      } as React.CSSProperties}
                    >
                      <button
                        title={`${f.key} · ${f.count}${replicaSummary ? " · " + replicaSummary + " · " + previewLabel : ""} — ${ru ? "Показать приложение" : "Focus workload"}`}
                        aria-label={`${f.key} · ${f.count}`}
                        aria-description={replicaSummary ? replicaSummary + " · " + previewLabel : undefined}
                        onClick={() => focusWorkload(f.key)}
                      >
                        <span className="map-frame-prefix">{f.key.slice(0, f.key.lastIndexOf("/"))}</span>
                        <span aria-hidden="true">/</span>
                        <span className="map-frame-name">{f.key.slice(f.key.lastIndexOf("/") + 1)}</span>
                        {replicas ? <span className="map-frame-count map-replica-change">· {replicaSummary}</span>
                          : <span className="map-frame-count">· {f.count}</span>}
                      </button>
                    </div>
                    );
                  })}
                  <svg
                    className="devops-wires"
                    width={graph.width}
                    height={graph.height}
                    aria-hidden="true"
                  >
                    <defs>
                      <marker
                        id="devops-arrow"
                        viewBox="0 0 8 8"
                        refX="7"
                        refY="4"
                        markerWidth="7"
                        markerHeight="7"
                        orient="auto-start-reverse"
                      >
                        <path d="M0 0L8 4L0 8z" fill="context-stroke" />
                      </marker>
                    </defs>
                    {links.map((link, index) => (
                      <path
                        key={index}
                        data-link={link.kind}
                        data-ready={link.ready}
                        className={
                          "devops-wire " +
                          (selected
                            ? link.from === selected || link.to === selected
                              ? "selected"
                              : "dimmed"
                            : "")
                        }
                        d={trace(
                          graph.positions.get(link.from)!,
                          graph.positions.get(link.to)!,
                        )}
                        markerEnd={
                          [
                            "endpoint",
                            "forwarded",
                            "dropped",
                            "route",
                            "dependency",
                            "reference",
                          ].includes(link.kind)
                            ? "url(#devops-arrow)"
                            : undefined
                        }
                      />
                    ))}
                  </svg>
                  {shown.map((item) => {
                    const { x, y } = graph.positions.get(item.id)!,
                      Icon = icons[item.kind];
                    const match = clusterView ? sourceStatus(item) : undefined;
                    const discovered = clusterView && newResources.has(item.id);
                    const discoveryLabel = discovered ? (ru ? "Впервые в этом снимке" : "First seen in this snapshot") : "";
                    const pending = containerPreviews.get(item.id);
                    const fieldChanges = settings.byNode.get(item.id)?.change.fields ?? [];
                    const fieldSummary = [...new Set(fieldChanges.map(field => fieldLabel(field.kind)))].join(" · ");
                    const pendingKind = pending?.local.length ? "local" : pending?.template.length ? "template" : undefined;
                    const changes = pendingKind && pending ? pending[pendingKind] : [];
                    const names = (item.containers ?? []).map(container => container.name);
                    const status = pendingKind === "local" ? " · YAML" : pendingKind === "template" ? (ru ? " · шаблон" : " · template") : "";
                    const labels = changes.map(change => {
                      const sign = pendingKind === "template" && change.action === "add" ? "" : containerSigns[change.action] + " ";
                      return sign + change.container.name;
                    });
                    const containerDescription = [labels.length ? labels.join(", ") + status : names.join(", "),
                      fieldSummary ? fieldSummary + " · " + previewLabel : ""].filter(Boolean).join(" · ");
                    const changeSummary = labels.length > 1
                      ? (Object.keys(containerSigns) as ContainerChange["action"][]).flatMap(action => {
                          const count = changes.filter(change => change.action === action).length;
                          return count ? [containerSigns[action] + count] : [];
                        }).join(" ")
                      : labels[0];
                    const containerSummary = changeSummary
                      ? changeSummary + status
                      : names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "");
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-added={added.has(item.id) || undefined}
                        className={`devops-node ${selected === item.id ? "selected" : ""}`}
                        style={{ left: x, top: y, width, height, "--kind-hue":kindHue(item.resourceKind??item.kind) } as React.CSSProperties}
                        aria-label={`${item.resourceKind ?? t.kinds[item.kind]} ${item.name}`}
                        aria-description={[match && sourceState[match], containerDescription, discoveryLabel].filter(Boolean).join(" · ")}
                        aria-pressed={selected === item.id}
                        title={[item.name, match && sourceState[match], containerDescription, discoveryLabel].filter(Boolean).join("\n")}
                        onClick={() => setSelected(item.id)}
                        onDoubleClick={() => open(item)}
                      >
                        {added.has(item.id) && (
                          <b
                            className="map-added-sign"
                            aria-label={ru ? "Новый ресурс" : "New resource"}
                          >
                            +
                          </b>
                        )}
                        {discovered && (
                          <b className="map-live-added-sign" aria-label={discoveryLabel}>+</b>
                        )}
                        <Icon size={20} />
                        <span>
                          <strong>{item.name}</strong>
                          {fieldSummary ? <small className="devops-node-settings">{fieldSummary} · {origin === "github" ? "GitHub" : "YAML"}</small> : <small>
                            {item.scope ??
                              item.resourceKind ??
                              t.kinds[item.kind]}
                            {item.host && ` · ${item.host}`}
                            {preview.planned.has(item.id)
                              ? (ru ? " · Не развёрнут" : " · Not deployed")
                              : item.state && ` · ${item.state}`}
                          </small>}
                          {containerSummary && (
                            <small className="devops-node-containers" data-preview={pendingKind}
                              data-change={changes.length === 1 ? changes[0].action : undefined}>
                              {containerSummary}
                            </small>
                          )}
                        </span>
                        {match === "changed" ? <GitCompare size={14} className="devops-source-marker" data-match={match} />
                          : match === "unmatched" ? <FileQuestion size={14} className="devops-source-marker" data-match={match} />
                          : !!item.sources.length && <Code2 size={14} className="devops-source-marker" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        <aside className="devops-detail">
          {node ? (
            <>
              <div className="devops-detail-kind">
                {node.resourceKind ?? t.kinds[node.kind]}{" "}
                {preview.planned.has(node.id)
                  ? (ru ? "· Не развёрнут" : "· Not deployed")
                  : node.state && `· ${node.state}`}
                <button type="button" aria-label={ru ? "Закрыть карточку ресурса" : "Close resource details"}
                  onClick={() => setSelected("")}><X size={15}/></button>
              </div>
              <h2>{node.name}</h2>
              {compareNode && (
                <button
                  className="devops-resource-compare"
                  disabled={comparing}
                  onClick={() => void compare(compareNode, origin === "github" ? "github" : "local")}
                >
                  {ru ? "Сравнить с кластером" : "Compare with cluster"} ·{" "}
                  {query.context || t.current}
                </button>
              )}
              {visible &&
                origin === "live" &&
                !preview.planned.has(node.id) && !settings.unrepresented.some(item => item.id === node.id) &&
                applied?.runtime === "kubernetes" && (
                  <PodInspector
                    key={node.id}
                    query={applied}
                    ru={ru}
                    pods={
                      node.kind === "pod"
                        ? [node]
                        : touches
                            .filter((l) => l.kind === "endpoint")
                            .map((l) => byId.get(l.to))
                            .filter((p): p is DevOpsNode => p?.kind === "pod" && !preview.planned.has(p.id))
                            .filter(
                              (p, i, all) =>
                                all.findIndex((v) => v.id === p.id) === i,
                            )
                    }
                  />
                )}
              {(node.scope || node.host) && (
                <p>{[node.scope, node.host].filter(Boolean).join(" · ")}</p>
              )}
              {node.owner && <p>{node.owner}</p>}
              {clusterView && (node.createdAt || node.managedBy || newResources.has(node.id)) && (
                <dl className="devops-resource-metadata">
                  {node.createdAt && Number.isFinite(Date.parse(node.createdAt)) && <>
                    <dt>{ru ? "Создан" : "Created"}</dt>
                    <dd><time dateTime={node.createdAt}>{new Date(node.createdAt).toLocaleString(locale)}</time></dd>
                  </>}
                  {node.managedBy && <>
                    <dt>{ru ? "Управление" : "Managed by"}</dt><dd>{node.managedBy}</dd>
                  </>}
                  {newResources.has(node.id) && <>
                    <dt>{ru ? "Обнаружен" : "Discovered"}</dt>
                    <dd>{ru ? "В этом снимке" : "In this snapshot"}</dd>
                  </>}
                </dl>
              )}
              {!!node.addresses?.length && (
                <code>{node.addresses.join(", ")}</code>
              )}
              {!!node.containers?.length && (
                <div className="devops-detail-block">
                  <h3>{ru ? "Контейнеры" : "Containers"}</h3>
                  {containerList(node.containers)}
                </div>
              )}
              {((selectedContainers?.local.length ?? 0) > 0 || selectedSettings) && (
                <div className="devops-detail-block devops-container-draft">
                  <h3>{origin === "github" ? (ru ? "Изменения на GitHub" : "Changes on GitHub")
                    : (ru ? "Изменения в локальном YAML" : "Changes in local YAML")}</h3>
                  {!!selectedContainers?.local.length && containerChangeList(selectedContainers.local)}
                  {selectedSettings?.change.replicas && <p className="devops-replica-preview">
                    <strong>{replicaLabel} {selectedSettings.change.replicas.before} → {selectedSettings.change.replicas.after}</strong>
                  </p>}
                  {(["port", "environment"] as const).map(category => {
                    const changes = selectedSettings?.change.fields.filter(field => field.kind === category);
                    if (!changes?.length) return null;
                    return <section key={category} className="devops-settings-preview">
                      <h4>{fieldLabel(category)}</h4>
                      <ul className="devops-images">{changes.map((field, i) => {
                        const action = field.before === undefined && field.after !== undefined ? "add"
                          : field.before !== undefined && field.after === undefined ? "remove" : "image";
                        const detail = field.order ? (ru ? "Порядок изменён" : "Order changed")
                          : field.before === "" && field.after === "" ? (ru ? "Значение изменено" : "Value changed")
                          : [field.before, field.after].filter(value => value !== undefined).map(value => value || envValue).join(" → ");
                        return <li key={i} data-change={action}>
                          <strong>{containerSigns[action]} {field.name}</strong>
                          {field.container && <span> · {field.container.name}{field.container.kind === "app" ? "" : ` (${field.container.kind})`}</span>}
                          {detail && <code>{detail}</code>}
                        </li>;
                      })}</ul>
                    </section>;
                  })}
                </div>
              )}
              {selectedContainers && selectedContainers.template.length > 0 && (
                <div className="devops-detail-block">
                  <h3>{ru ? "Изменения шаблона, которых ещё нет в Pod" : "Template changes not yet in the Pod"}</h3>
                  {containerChangeList(selectedContainers.template)}
                </div>
              )}
              {!node.containers?.length && !!node.images?.length && (
                <ul className="devops-images">
                  {node.images.map((image, index) => (
                    <li key={index}>
                      <code>{image}</code>
                    </li>
                  ))}
                </ul>
              )}
              <div className="devops-detail-block" ref={sourcesRef}>
                <h3>{t.original}</h3>
                {clusterView && !preview.planned.has(node.id) && <>
                  <p><strong>{sourceState[sourceStatus(node)]}</strong></p>
                  {(node.sourceMatch || !node.sources.length) && <p>{sourceExplanation(node, locale)}</p>}
                  {node.sourceIssue === "helm-missing" && <button type="button" onClick={onToolSettings}>
                    {ru ? "Настроить Helm" : "Configure Helm"}
                  </button>}
                  {node.sourceIssue === "helm-read" && <button type="button" disabled={busy} onClick={() => applied && void refresh(applied)}>
                    {ru ? "Повторить чтение" : "Retry reading"}
                  </button>}
                  {node.sourceIssue === "helm-limit" && <button type="button" onClick={() => namespaceControl.current?.focus()}>
                    {ru ? "Выбрать namespace" : "Choose namespace"}
                  </button>}
                  {node.sourceIssue && ["no-project", "linked-file-missing", "helm-template", "index-limit", "no-match"].includes(node.sourceIssue) && (
                    <button type="button" onClick={onOpenProject}>{ru ? "Открыть папку проекта" : "Open project folder"}</button>
                  )}
                </>}
                {node.sources.length > 1 && <p>{t.multiple}</p>}
                {node.sources.length ? (
                  node.sources.map((source) => (
                    <button
                      className="devops-source-button"
                      key={`${source.url ?? source.path}:${source.line}`}
                      onClick={() => onOpen(source)}
                      aria-label={`${t.open} ${source.relativePath}:${source.line}`}
                    >
                      <FileCode2 size={16} />
                      <span>
                        <strong>
                          {source.relativePath}:{source.line}
                        </strong>
                        <small>{source.label}</small>
                      </span>
                    </button>
                  ))
                ) : !clusterView && (
                  <p>{t.noSource}</p>
                )}
              </div>
              <div className="devops-detail-block">
                <h3>
                  {t.connections} {touches.length > 0 && touches.length}
                </h3>
                {touches.length ? (
                  touches.map((link, index) => {
                    const other = byId.get(
                      link.from === node.id ? link.to : link.from,
                    );
                    return (
                      <button
                        className="devops-source-button"
                        key={index}
                        disabled={!other}
                        onClick={() => {
                          if (other) setSelected(other.id);
                        }}
                      >
                        <i className={`devops-sample ${link.kind}`} />
                        <span>
                          <strong>{other?.name}</strong>
                          <small>
                            {link.ready === false
                              ? t.unready
                              : t.edges[link.kind]}
                            {link.detail && ` · ${link.detail}`}
                            {link.count && ` · ${link.count}`}
                          </small>
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p>{t.noLinks}</p>
                )}
              </div>
            </>
          ) : (
            <p className="devops-detail-empty">{t.choose}</p>
          )}
        </aside>
      </div>
      {!!linkKinds.length && (
        <div className="devops-legend">
          {linkKinds.map((kind) => (
            <span key={kind}>
              <i className={`devops-sample ${kind}`} />
              {t.edges[kind]}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
