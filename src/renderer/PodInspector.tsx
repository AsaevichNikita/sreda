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
    setReport(undefined);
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
        setReport(result);
        setContainer(result.container);
        setStatus("");
      }
    } catch (e) {
      if (version === revision.current) setStatus(String(e));
    }
  }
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
            <button key={value} onClick={() => void load(value)}>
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
          {tab === "environment" && (
            <button onClick={() => void load(tab, container, true)}>
              {ru ? "Раскрыть значения Secret" : "Reveal Secret values"}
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
          <pre
            style={{
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              userSelect: "text",
            }}
          >
            {report.text || (ru ? "Записей нет" : "No entries")}
          </pre>
        </>
      )}
      <output>{status}</output>
    </section>
  );
}
