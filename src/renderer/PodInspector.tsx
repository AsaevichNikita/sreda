import { actionError } from "../shared/action-error";
import { useEffect, useRef, useState } from "react";
import type {
  DevOpsNode,
  DevOpsQuery,
  PodInspection,
  PodReport,
} from "../shared/devops";
export function PodInspector({
  pods,
  query,
  ru,
}: {
  pods: DevOpsNode[];
  query: DevOpsQuery;
  ru: boolean;
}) {
  const [id, setId] = useState(pods[0]?.id),
    [container, setContainer] = useState(""),
    [report, setReport] = useState<PodReport>(),
    [tab, setTab] = useState<PodInspection["tab"]>("logs"),
    [status, setStatus] = useState("");
  const [revealed, setRevealed] = useState(false);
  const masked = useRef<PodReport | undefined>(undefined);
  const revision = useRef(0),
    pod = pods.find((p) => p.id === id) ?? pods[0];
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );
  async function load(
    next: PodInspection["tab"],
    selected = container,
    reveal = false,
  ) {
    if (!pod?.scope) return;
    const version = ++revision.current;
    setTab(next);
    setStatus("…");
    setRevealed(reveal);
    if (!reveal) {
      masked.current = undefined;
      setReport(undefined);
    }
    try {
      const result = await window.sreda.inspectDevOpsPod(query, {
        uid: pod.id,
        name: pod.name,
        namespace: pod.scope,
        container: selected,
        tab: next,
        reveal,
      });
      if (version === revision.current) {
        if (next === "environment" && !reveal) masked.current = result;
        setReport(result);
        setContainer(result.container);
        setStatus("");
      }
    } catch (e) {
      if (version === revision.current) {
        setRevealed(false);
        setStatus(actionError(e, ru ? "ru" : "en"));
      }
    }
  }
  useEffect(() => {
    revision.current++;
    setRevealed(false);
    masked.current = undefined;
    setReport(undefined);
    setStatus("");
    setContainer("");
  }, [pod?.id]);
  useEffect(() => {
    if (
      pod?.state &&
      /Failed|BackOff|Error|Killed|Crash|Invalid|Evicted/i.test(pod.state)
    )
      void load("logs", "");
  }, [pod?.id, pod?.state]);
  if (!pod) return null;
  return (
    <section className="devops-detail-block">
      {pods.length > 1 && (
        <label>
          Pod{" "}
          <select
            value={pod.id}
            onChange={(e) => {
              revision.current++;
              setId(e.target.value);
              setRevealed(false);
              masked.current = undefined;
              setContainer("");
              setReport(undefined);
              setStatus("");
            }}
          >
            {pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div>
        {(["logs", "environment", "certificates"] as const).map(
          (value, index) => (
            <button
              key={value}
              aria-pressed={tab === value && !!report}
              onClick={() => void load(value)}
            >
              {
                (ru
                  ? ["Логи и причины", "Окружение", "Сертификаты"]
                  : ["Logs and findings", "Environment", "Certificates"])[index]
              }
            </button>
          ),
        )}
      </div>
      {report && (
        <>
          <select
            aria-label="Container"
            value={container}
            onChange={(e) => void load(tab, e.target.value)}
          >
            {report.containers.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          {tab === "environment" && report.hasSecretReferences && (
            <button
              aria-pressed={revealed}
              onClick={() => {
                if (!revealed) return void load(tab, container, true);
                revision.current++;
                setRevealed(false);
                setStatus("");
                setReport(masked.current);
              }}
            >
              {revealed
                ? ru
                  ? "Скрыть значения Secret"
                  : "Hide Secret values"
                : ru
                  ? "Раскрыть значения Secret"
                  : "Reveal Secret values"}
            </button>
          )}
          {report.findings.map((f) => (
            <p key={f.en}>
              {ru ? f.ru : f.en}
              <br />
              <code>{f.evidence}</code>
            </p>
          ))}
          {!!report.findings.length && (
            <small>
              <button
                onClick={() =>
                  void window.sreda.openDocumentation(
                    "https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/",
                  )
                }
              >
                Kubernetes · Debug Running Pods
              </button>
              <button
                onClick={() =>
                  void window.sreda.openDocumentation(
                    "https://stackoverflow.com/questions/63540035/check-failed-pods-logs-in-a-kubernetes-cluster",
                  )
                }
              >
                Stack Overflow · Previous logs
              </button>
            </small>
          )}
          {tab === "logs" && report.logSections ? (
            <PodLogs
              key={pod.id + container}
              data={report.logSections}
              container={container}
              ru={ru}
            />
          ) : (
            <>
              {tab === "certificates" &&
                report.certificates?.map((cert, i) => (
                  <Certificate key={cert.name + i} cert={cert} ru={ru} />
                ))}
              {(report.text || !report.certificates?.length) && (
                <pre className="pod-report-text">
                  {report.text ||
                    (tab === "environment"
                      ? ru
                        ? "У контейнера нет переменных, заданных через env или envFrom."
                        : "This container has no env or envFrom declarations."
                      : ru
                        ? "В связанных TLS Secret не найдены сертификаты tls.crt."
                        : "No tls.crt certificates found in linked TLS Secrets.")}
                </pre>
              )}
            </>
          )}
        </>
      )}
      <output>{status}</output>
    </section>
  );
}

function Certificate({
  cert,
  ru,
}: {
  cert: NonNullable<PodReport["certificates"]>[number];
  ru: boolean;
}) {
  const now = Date.now(),
    end = new Date(cert.validTo),
    delta = end.getTime() - now;
  const locale = ru ? "ru-RU" : "en-US";
  const format = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const hours = Math.ceil(Math.abs(delta) / 3600000);
  const remaining =
    hours <= 24
      ? hours + " " + (ru ? "ч" : "h")
      : Math.ceil(Math.abs(delta) / 86400000) + " " + (ru ? "дн." : "days");
  const state =
    delta <= 0 ? "expired" : delta <= 30 * 86400000 ? "soon" : "valid";
  const label =
    delta <= 0
      ? (ru ? "Истёк " : "Expired ") + remaining + (ru ? " назад" : " ago")
      : (ru ? "Истекает через " : "Expires in ") + remaining;
  return (
    <article className="pod-cert" data-validity={state}>
      <strong>{cert.name}</strong>
      <b>{label}</b>
      <time dateTime={cert.validTo}>{format.format(end)}</time>
      <details>
        <summary>{ru ? "Сведения X.509" : "X.509 details"}</summary>
        <p>{cert.subject}</p>
        <p>
          {ru ? "Издатель" : "Issuer"} · {cert.issuer}
        </p>
        <p>
          {ru ? "Действует с" : "Valid from"}{" "}
          {format.format(new Date(cert.validFrom))}
        </p>
      </details>
    </article>
  );
}

function PodLogs({
  data,
  container,
  ru,
}: {
  data: NonNullable<PodReport["logSections"]>;
  container: string;
  ru: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [part, setPart] = useState<keyof typeof data>("current"),
    [wrap, setWrap] = useState(false);
  const labels = ru
    ? {
        current: "Текущий лог",
        previous: "Предыдущий лог",
        events: "События",
        status: "Состояние",
      }
    : {
        current: "Current log",
        previous: "Previous log",
        events: "Events",
        status: "Status",
      };
  function panel(expanded: boolean) {
    return (
      <section className="pod-log-console">
        <header>
          <strong>{container}</strong>
          <button
            onClick={() =>
              expanded ? dialog.current?.close() : dialog.current?.showModal()
            }
          >
            {expanded
              ? ru
                ? "Свернуть"
                : "Collapse"
              : ru
                ? "Развернуть"
                : "Expand"}
          </button>
        </header>
        <div className="pod-log-tools">
          <select
            value={part}
            aria-label={ru ? "Раздел журнала" : "Log section"}
            onChange={(e) => setPart(e.target.value as typeof part)}
          >
            {(Object.keys(labels) as (keyof typeof data)[])
              .filter((k) => k === "current" || data[k])
              .map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={wrap}
              onChange={(e) => setWrap(e.target.checked)}
            />
            {ru ? "Перенос" : "Wrap"}
          </label>
        </div>
        <pre tabIndex={0} className={wrap ? "wrap" : ""}>
          {data[part]?.trimEnd() || (ru ? "Записей нет" : "No entries")}
        </pre>
      </section>
    );
  }
  return (
    <>
      {panel(false)}
      <dialog
        aria-label={ru ? "Журнал контейнера" : "Container log"}
        className="pod-log-dialog"
        ref={dialog}
      >
        {panel(true)}
      </dialog>
    </>
  );
}
