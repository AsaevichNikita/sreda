import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Boxes,
  CircleAlert,
  Code2,
  FileCode2,
  Network,
  Radio,
  RefreshCw,
  Search,
  Server,
  Workflow,
} from "lucide-react";
import type {
  DeploymentSource,
  DevOpsLink,
  DevOpsNode,
  DevOpsQuery,
  DevOpsSnapshot,
} from "../shared/devops";
import type { Locale } from "../shared/types";
import { errorMessage } from "../shared/error-message";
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
      "worker-access": "Роли нод недоступны для чтения.",
      endpoints: "Service или EndpointSlice недоступны для чтения.",
      sources: "Поиск исходников ограничен размером проекта.",
      owners: "Часть типов ресурсов недоступна.",
      observations: "Данные наблюдения доступны частично.",
      limit: "Загружена часть ресурсов среды.",
      helm: "Часть сохранённых манифестов Helm недоступна.",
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
      "worker-access": "Node roles unavailable.",
      endpoints: "Services or EndpointSlices could not be read.",
      sources: "Source indexing was limited by project size.",
      owners: "Some resource types could not be read.",
      observations: "Observation coverage is partial.",
      limit: "Only part of this runtime was loaded.",
      helm: "Some stored Helm manifests could not be read.",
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
const initial: DevOpsQuery = {
  runtime: "docker",
  context: "",
  namespace: "",
  observations: false,
  relay: "",
};
const isObserved = (link: DevOpsLink) =>
  link.kind === "tcp" || link.kind === "forwarded" || link.kind === "dropped";
const width = 208,
  height = 62,
  rowGap = 86,
  colGap = 268,
  margin = 30;

function layout(nodes: DevOpsNode[], links: DevOpsLink[]) {
  const counts = new Map<string, number>();
  for (const link of links)
    for (const id of [link.from, link.to])
      counts.set(id, (counts.get(id) ?? 0) + 1);
  const positions = new Map<string, { x: number; y: number }>();
  const groups = [
    nodes.filter((n) => ["service", "network"].includes(n.kind)),
    nodes.filter((n) => n.kind === "resource"),
    nodes.filter((n) => n.kind === "container" || n.kind === "pod"),
  ].filter((group) => group.length);
  groups.forEach((group, column) =>
    group
      .sort(
        (a, b) =>
          (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .forEach((node, row) =>
        positions.set(node.id, {
          x: margin + column * colGap,
          y: margin + row * rowGap,
        }),
      ),
  );
  return {
    positions,
    width: Math.max(
      500,
      margin * 2 + Math.max(0, groups.length - 1) * colGap + width + 28,
    ),
    height: Math.max(
      350,
      margin * 2 + Math.max(1, ...groups.map((g) => g.length)) * rowGap,
    ),
  };
}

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
  drafts,
  onCompare,
}: {
  onCompare: (
    file: string,
    diff: { original: string; modified: string },
  ) => void;
  drafts: import("../shared/devops").DevOpsDraft[];
  visible: boolean;
  locale: Locale;
  onOpen: (source: DeploymentSource) => void;
}) {
  const t = text[locale],
    ru = locale === "ru";
  const [origin, setOrigin] = useState<"live" | "local" | "github">("live"),
    [repo, setRepo] = useState(""),
    [ref, setRef] = useState(""),
    [folder, setFolder] = useState("");
  const [page, setPage] = useState(0);
  const [valuesFile, setValuesFile] = useState(""),
    [overlay, setOverlay] = useState("");
  const configInput = (kind: "local" | "github") =>
    kind === "local"
      ? ({ kind, drafts, valuesFile, overlay } as const)
      : ({ kind, repository: repo, ref, folder, valuesFile, overlay } as const);
  const [owner, setOwner] = useState(""),
    [connection, setConnection] = useState("");
  const connectionRevision = useRef(0);
  function invalidate() {
    request.current++;
    connectionRevision.current++;
    setConnection("");
    setSnapshot(null);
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
      contextList.current = config.contexts;
      setQuery({
        ...query,
        kubeconfig: config.file,
        context: config.current || config.contexts[0],
      });
    } catch (err) {
      setFailure(errorMessage(err));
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
      if (id === connectionRevision.current) setConnection(errorMessage(err));
    }
  }
  async function scan(source: "local" | "github") {
    const id = ++request.current;
    setBusy(true);
    setFailure("");
    try {
      const result = await window.sreda.devopsConfiguration(
        configInput(source),
      );
      if (id === request.current) {
        setSnapshot(result);
        setSelected("");
      }
    } catch (err) {
      if (id === request.current) setFailure(errorMessage(err));
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  const [query, setQuery] = useState(initial),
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
  const contextList = useRef<string[]>([]);
  async function refresh(next: DevOpsQuery) {
    const revision = ++request.current;
    running.current = true;
    setBusy(true);
    setFailure("");
    try {
      const result = await window.sreda.devopsTopology(next);
      if (request.current !== revision) return;
      contextList.current = result.contexts;
      if (next.runtime === "kubernetes")
        setOwner((current) =>
          result.nodes.some((n) => n.scope + "/" + n.owner === current)
            ? current
            : "",
        );
      setSnapshot(result);
      setApplied(next);
      if (!next.observations) setOnlyObserved(false);
      setSelected((id) =>
        result.nodes.some((node) => node.id === id) ? id : "",
      );
    } catch (error) {
      if (request.current === revision) setFailure(errorMessage(error));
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
      void refresh(initial);
    }
  }, [visible]);
  useEffect(() => {
    if (!visible || !auto || !applied) return;
    const interval = setInterval(() => {
      if (!running.current) void refresh(applied);
    }, 15000);
    return () => clearInterval(interval);
  }, [visible, auto, applied]);
  function apply(event: React.FormEvent) {
    event.preventDefault();
    const next = {
      ...query,
      context: query.context.trim(),
      namespace: query.namespace.trim(),
      relay: observations === "hubble" ? query.relay.trim() : "",
      observations: observations !== "off",
    };
    void refresh(next);
  }
  const allLinks = snapshot?.links ?? [],
    nodes = snapshot?.nodes ?? [];
  const byId = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const node = byId.get(selected),
    liveLinks = onlyObserved ? allLinks.filter(isObserved) : allLinks;
  const found = search.trim().toLowerCase(),
    seenByTraffic = onlyObserved
      ? new Set(liveLinks.flatMap((link) => [link.from, link.to]))
      : undefined;
  const workloadOptions = useMemo(
    () =>
      [
        ...new Set(
          nodes.filter((n) => n.owner).map((n) => n.scope + "/" + n.owner),
        ),
      ].sort(),
    [nodes],
  );
  const relatedServices = useMemo(
    () =>
      new Set(
        owner
          ? allLinks
              .filter((l) => {
                const target = byId.get(l.to);
                return target && target.scope + "/" + target.owner === owner;
              })
              .map((l) => l.from)
          : [],
      ),
    [owner, allLinks, byId],
  );
  const filtered = nodes.filter(
    (item) =>
      (!owner ||
        item.scope + "/" + item.owner === owner ||
        relatedServices.has(item.id)) &&
      (!seenByTraffic || seenByTraffic.has(item.id)) &&
      (!found ||
        [
          item.name,
          item.scope,
          item.host,
          item.resourceKind,
          ...(item.images ?? []),
        ].some((value) => value?.toLowerCase().includes(found))),
  );
  useEffect(() => {
    setPage(0);
  }, [search, owner, origin]);
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 140) - 1),
  );
  const shown = filtered.slice(currentPage * 140, (currentPage + 1) * 140),
    shownIds = new Set(shown.map((item) => item.id));
  const links = liveLinks.filter(
    (link) => shownIds.has(link.from) && shownIds.has(link.to),
  );
  const graph = layout(shown, links);
  const touches = node
    ? allLinks.filter((link) => link.from === node.id || link.to === node.id)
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
  return (
    <section className="devops-view" hidden={!visible} aria-label={t.title}>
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
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              />
            </label>
          </>
        )}
        {origin !== "live" && (
          <details>
            <summary>Helm / Kustomize</summary>
            <label>
              Values YAML
              <input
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
          <button
            disabled={busy || (origin === "github" && !repo)}
            onClick={() => void scan(origin)}
          >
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
                  next = { ...initial, runtime };
                setQuery(next);
                setObservations("off");
                setOnlyObserved(false);
                setSearch("");
                setSnapshot(null);
                setApplied(null);
                setSelected("");
                contextList.current = [];
                void refresh(next);
              }}
            >
              <option value="docker">Docker</option>
              <option value="kubernetes">Kubernetes</option>
            </select>
          </label>
          <label>
            {t.context}
            <input
              list="devops-contexts"
              value={query.context}
              placeholder={t.current}
              onChange={(event) => (
                invalidate(),
                setQuery({ ...query, context: event.target.value })
              )}
            />
            <datalist id="devops-contexts">
              {contextList.current.map((value) => (
                <option value={value} key={value} />
              ))}
            </datalist>
          </label>
          {query.runtime === "kubernetes" && (
            <label>
              {t.scope}
              <input
                list="devops-namespaces"
                value={query.namespace}
                placeholder={t.namespace}
                onChange={(event) => (
                  invalidate(),
                  setQuery({ ...query, namespace: event.target.value })
                )}
              />
              <datalist id="devops-namespaces">
                {[...new Set(nodes.map((item) => item.scope).filter(Boolean))]
                  .sort()
                  .map((value) => (
                    <option value={value} key={value} />
                  ))}
              </datalist>
            </label>
          )}
          <label>
            {t.source}
            <select
              aria-label={t.source}
              value={observations}
              onChange={(event) => setObservations(event.target.value)}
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
                required
                value={query.relay}
                placeholder="localhost:4245"
                onChange={(event) =>
                  setQuery({ ...query, relay: event.target.value })
                }
              />
            </label>
          )}
          <button className="primary devops-refresh" disabled={busy}>
            <RefreshCw size={15} />
            {t.refresh}
          </button>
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
              <button type="button" onClick={() => void configureCluster()}>
                {query.kubeconfig?.split(/[\\/]/).at(-1) ??
                  (ru ? "Выбрать kubeconfig" : "Choose kubeconfig")}
              </button>
              <button type="button" onClick={() => void checkCluster()}>
                {ru ? "Проверить подключение" : "Test connection"}
              </button>
              <output>{connection}</output>
            </>
          )}
        </form>
      )}
      <div className="devops-tools">
        {origin === "live" && query.runtime === "kubernetes" && (
          <label>
            Workload{" "}
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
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
        {origin === "live" && (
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
        <span className="devops-total">
          {t.inventory} {filtered.length}/{nodes.length}
        </span>
      </div>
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
      {!!snapshot?.notices.length && (
        <div className="devops-feedback">
          {snapshot.notices.map((notice, index) => (
            <span key={index}>
              {t.notices[notice.code]} {notice.detail}
            </span>
          ))}
        </div>
      )}
      {filtered.length > shown.length && (
        <div className="devops-feedback">
          {t.graphLimit}
          <button
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            ←
          </button>
          {currentPage + 1} / {Math.ceil(filtered.length / 140)}
          <button
            disabled={(currentPage + 1) * 140 >= filtered.length}
            onClick={() => setPage(currentPage + 1)}
          >
            →
          </button>
        </div>
      )}
      <div className="devops-body">
        <div className="devops-map" role="region" aria-label={t.layout}>
          {workloadOptions.length > 12 &&
          !owner &&
          !found &&
          origin === "live" ? (
            <div className="devops-empty">
              <p>{ru ? "Выберите приложение" : "Select a workload"}</p>
              {workloadOptions.map((key) => (
                <button
                  key={key}
                  className="devops-source-button"
                  onClick={() => setOwner(key)}
                >
                  {key}
                </button>
              ))}
            </div>
          ) : shown.length === 0 ? (
            !busy &&
            !failure && (
              <p className="devops-empty">
                {onlyObserved ? t.noObserved : t.noNodes}
              </p>
            )
          ) : (
            <div
              className="devops-stage"
              style={{ width: graph.width, height: graph.height }}
            >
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
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`devops-node ${selected === item.id ? "selected" : ""}`}
                    style={{ left: x, top: y, width, height }}
                    aria-label={`${item.resourceKind ?? t.kinds[item.kind]} ${item.name}`}
                    aria-pressed={selected === item.id}
                    title={item.name}
                    onClick={(event) => {
                      setSelected(item.id);
                      if (event.detail === 0) open(item);
                    }}
                    onDoubleClick={() => open(item)}
                  >
                    <Icon size={20} />
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.scope ?? item.resourceKind ?? t.kinds[item.kind]}
                        {item.state && ` · ${item.state}`}
                      </small>
                    </span>
                    {!!item.sources.length && (
                      <Code2 size={14} className="devops-source-marker" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <aside className="devops-detail">
          {node ? (
            <>
              <div className="devops-detail-kind">
                {node.resourceKind ?? t.kinds[node.kind]}{" "}
                {node.state && `· ${node.state}`}
              </div>
              <h2>{node.name}</h2>
              {origin !== "live" && node.id.startsWith('["k8s"') && (
                <button
                  onClick={async () => {
                    try {
                      const d = await window.sreda.compareDevOpsConfig(
                        configInput(origin),
                        { ...query, runtime: "kubernetes" },
                        node.id,
                      );
                      onCompare(node.name + ".yaml", d);
                    } catch (e) {
                      setFailure(errorMessage(e));
                    }
                  }}
                >
                  {ru ? "Сравнить с кластером" : "Compare with cluster"} ·{" "}
                  {query.context || t.current}
                </button>
              )}
              {origin === "live" && applied?.runtime === "kubernetes" && (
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
                          .filter((p): p is DevOpsNode => p?.kind === "pod")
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
              {!!node.addresses?.length && (
                <code>{node.addresses.join(", ")}</code>
              )}
              {!!node.images?.length && (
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
                ) : (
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
