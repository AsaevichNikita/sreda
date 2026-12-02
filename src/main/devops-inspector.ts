import { X509Certificate } from "node:crypto";
import { checkDevOpsQuery, devopsCommand } from "./devops";
import type { ToolRegistry } from "./tools";
import type { DevOpsQuery, PodInspection, PodReport } from "../shared/devops";

const dns = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;
const rules = [
  [
    /OOMKilled/i,
    "Контейнер завершён из-за нехватки памяти. Проверьте requests и limits.memory.",
    "The container ran out of memory. Check requests and limits.memory.",
  ],
  [
    /ImagePullBackOff|ErrImagePull/i,
    "Не удалось загрузить образ. Проверьте image, тег и imagePullSecrets.",
    "Image pull failed. Check image, tag and imagePullSecrets.",
  ],
  [
    /couldn't find key|configmap .+ not found|secret .+ not found/i,
    "Проверьте имя и ключ ссылки в env, envFrom или volumes и namespace объекта.",
    "Check the name, key and namespace used in env, envFrom or volumes.",
  ],
  [
    /Liveness probe failed|Readiness probe failed|Startup probe failed/i,
    "Проверьте порт, путь и таймаут соответствующей пробы в шаблоне Pod.",
    "Check the probe port, path and timeout in the Pod template.",
  ],
  [
    /FailedMount|FailedAttachVolume/i,
    "Проверьте volumes, имя PVC и доступность хранилища.",
    "Check volumes, PVC name and storage availability.",
  ],
  [
    /connection refused|ECONNREFUSED/i,
    "Адрес отклонил соединение. Сверьте адрес приложения, targetPort Service и порт прослушивания.",
    "Connection refused. Compare the configured host, Service targetPort and listening port.",
  ],
  [
    /x509:|certificate has expired/i,
    "Проверьте срок действия сертификата, имя сервера и доверенный CA.",
    "Check certificate validity, hostname and trusted CA.",
  ],
  [
    /CrashLoopBackOff/i,
    "Контейнер повторно завершается. Причину ищите в предыдущем логе и коде выхода.",
    "The container repeatedly exits. Check its previous log and exit code.",
  ],
] as const;
export function explainPod(text: string) {
  const lines = text.split(/\r?\n/);
  return rules.flatMap(([pattern, ru, en]) => {
    const evidence = lines.find((line) => pattern.test(line));
    return evidence ? [{ ru, en, evidence: evidence.slice(0, 480) }] : [];
  });
}
export async function inspectPod(
  query: DevOpsQuery,
  request: PodInspection,
  cwd: string,
  tools: ToolRegistry,
) {
  checkDevOpsQuery(query);
  if (
    query.runtime !== "kubernetes" ||
    ![request.name, request.namespace].every(
      (s) => typeof s === "string" && dns.test(s),
    ) ||
    !request.uid ||
    !["logs", "environment", "certificates"].includes(request.tab)
  )
    throw new Error("Invalid Pod");
  const flags = ["--request-timeout=8s", "--namespace=" + request.namespace];
  if (query.kubeconfig) flags.push("--kubeconfig=" + query.kubeconfig);
  if (query.context) flags.push("--context=" + query.context);
  const cli = devopsCommand(
    await tools.require("kubectl"),
    cwd,
    await tools.environment(),
    flags,
  );
  return inspectPodWithCommand(cli, request);
}
export async function inspectPodWithCommand(
  cli: (args: string[]) => Promise<string>,
  request: PodInspection,
) {
  const read = async (kind: string, name: string) =>
    JSON.parse(await cli(["get", kind, name, "-o", "json"]));
  const pod = await read("pod", request.name);
  if (pod.metadata.uid !== request.uid)
    throw new Error("Pod UID changed. Refresh the map.");
  const containers = [
    ...(pod.spec.initContainers ?? []),
    ...(pod.spec.containers ?? []),
    ...(pod.spec.ephemeralContainers ?? []),
  ];
  const container =
    containers.find((c) => c.name === request.container) ?? containers[0];
  const logs: string[] = [],
    env: string[] = [],
    certificates: string[] = [];
  let logSections: PodReport["logSections"];
  const certificateDetails: NonNullable<PodReport["certificates"]> = [];
  if (!container) throw new Error("No container");
  if (request.tab === "logs") {
    const statuses = [
      ...(pod.status?.initContainerStatuses ?? []),
      ...(pod.status?.containerStatuses ?? []),
      ...(pod.status?.ephemeralContainerStatuses ?? []),
    ];
    const status = statuses.find((s) => s.name === container.name);
    logs.push(
      JSON.stringify(
        {
          phase: pod.status?.phase,
          restarts: status?.restartCount,
          state: status?.state,
          lastState: status?.lastState,
        },
        null,
        2,
      ),
    );
    const args = [
      "logs",
      request.name,
      "-c",
      container.name,
      "--tail=100",
      "--limit-bytes=32768",
      "--timestamps",
    ];
    const logged = (flags: string[]) =>
      cli(flags).catch((e) => String(e.message));
    const [current, previous, events] = await Promise.all([
      logged(args),
      status?.restartCount ? logged([...args, "--previous"]) : "",
      logged([
        "get",
        "events",
        "--field-selector=involvedObject.uid=" + pod.metadata.uid,
        "-o",
        "custom-columns=REASON:.reason,MESSAGE:.message",
        "--no-headers",
      ]),
    ]);
    logSections = { current, previous, events, status: logs[0] };
    logs.push("Current\n" + current);
    if (previous) logs.push("Previous\n" + previous);
    if (events) logs.push("Events\n" + events);
  } else {
    const cache = new Map<string, Promise<any>>();
    const resource = (kind: string, name: string) => {
      if (!dns.test(name)) throw new Error("Invalid resource reference");
      const id = kind + "/" + name;
      if (!cache.has(id))
        cache.set(
          id,
          read(kind, name).catch((e) => ({ lookupError: e.message })),
        );
      return cache.get(id)!;
    };
    async function reference(
      kind: "configmap" | "secret",
      name: string,
      key: string | undefined,
      prefix: string,
      variable?: string,
    ) {
      const origin = kind + "/" + name;
      if (kind === "secret" && !request.reveal) {
        env.push(
          (variable ?? prefix + "*") +
            " ← " +
            origin +
            (key ? " / " + key : "") +
            " · ••••",
        );
        return;
      }
      const ref = await resource(kind, name);
      if (ref.lookupError) {
        env.push(origin + " · " + ref.lookupError);
        return;
      }
      for (const field of key ? [key] : Object.keys(ref.data ?? {})) {
        const value = ref.data?.[field];
        env.push(
          (variable ?? prefix + field) +
            " ← " +
            origin +
            "/" +
            field +
            " = " +
            (value === undefined
              ? "(missing)"
              : kind === "secret"
                ? Buffer.from(value, "base64").toString("utf8")
                : value),
        );
      }
    }
    if (request.tab === "environment") {
      for (const from of container.envFrom ?? []) {
        if (from.configMapRef)
          await reference(
            "configmap",
            from.configMapRef.name,
            undefined,
            from.prefix ?? "",
          );
        if (from.secretRef)
          await reference(
            "secret",
            from.secretRef.name,
            undefined,
            from.prefix ?? "",
          );
      }
      for (const item of container.env ?? []) {
        const ref = item.valueFrom;
        if (ref?.secretKeyRef)
          await reference(
            "secret",
            ref.secretKeyRef.name,
            ref.secretKeyRef.key,
            "",
            item.name,
          );
        else if (ref?.configMapKeyRef)
          await reference(
            "configmap",
            ref.configMapKeyRef.name,
            ref.configMapKeyRef.key,
            "",
            item.name,
          );
        else
          env.push(
            item.name +
              " = " +
              (ref?.fieldRef?.fieldPath ??
                ref?.resourceFieldRef?.resource ??
                item.value ??
                ""),
          );
      }
    } else {
      const mounted = new Set(
        (container.volumeMounts ?? []).map((m: any) => m.name),
      );
      const names = new Set<string>();
      for (const volume of pod.spec.volumes ?? [])
        if (mounted.has(volume.name)) {
          if (volume.secret?.secretName) names.add(volume.secret.secretName);
          for (const projection of volume.projected?.sources ?? [])
            if (projection.secret?.name) names.add(projection.secret.name);
        }
      // Ingress TLS often terminates before the Pod and is not mounted into its container.
      const slices = await cli([
        "get",
        "endpointslices.discovery.k8s.io",
        "-o",
        "json",
      ]).then(
        (s) => JSON.parse(s).items,
        () => null,
      );
      if (slices) {
        const services = new Set(
          slices
            .filter((s: any) =>
              s.endpoints?.some(
                (e: any) => e.targetRef?.uid === pod.metadata.uid,
              ),
            )
            .map((s: any) => s.metadata.labels?.["kubernetes.io/service-name"]),
        );
        if (services.size) {
          const ingresses = await cli([
            "get",
            "ingresses.networking.k8s.io",
            "-o",
            "json",
          ]).then(
            (s) => JSON.parse(s).items,
            () => null,
          );
          if (!ingresses) certificates.push("Ingress TLS · unavailable");
          for (const ing of ingresses ?? []) {
            const matches = (ing.spec?.rules ?? []).filter((r: any) =>
              r.http?.paths?.some((p: any) =>
                services.has(p.backend?.service?.name),
              ),
            );
            for (const tls of ing.spec?.tls ?? [])
              if (
                tls.secretName &&
                (services.has(ing.spec.defaultBackend?.service?.name) ||
                  matches.some(
                    (r: any) =>
                      !tls.hosts?.length || tls.hosts.includes(r.host),
                  ))
              )
                names.add(tls.secretName);
          }
        }
      } else certificates.push("EndpointSlice · unavailable");
      for (const name of names) {
        const secret = await resource("secret", name);
        if (secret.lookupError) {
          certificates.push(name + " · " + secret.lookupError);
          continue;
        }
        if (secret.data?.["tls.crt"])
          try {
            const data = Buffer.from(secret.data["tls.crt"], "base64");
            const chain = data
              .toString("utf8")
              .match(
                /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
              ) ?? [data];
            for (const pem of chain) {
              const cert = new X509Certificate(pem);
              certificateDetails.push({
                name,
                subject: cert.subject,
                issuer: cert.issuer,
                validFrom: new Date(cert.validFrom).toISOString(),
                validTo: new Date(cert.validTo).toISOString(),
              });
            }
          } catch {
            certificates.push(name + " · invalid X.509");
          }
      }
    }
  }
  return {
    containers: containers.map((c) => String(c.name)),
    container: String(container.name),
    text: [...logs, ...env, ...certificates].join("\n"),
    logSections,
    certificates: certificateDetails.sort((a, b) =>
      a.validTo.localeCompare(b.validTo),
    ),
    hasSecretReferences:
      (container.env ?? []).some((v: any) => v.valueFrom?.secretKeyRef) ||
      (container.envFrom ?? []).some((v: any) => v.secretRef),
    findings: explainPod(logs.join("\n")),
  };
}
