import advice from "./kubernetes-workload-help.json";

export type WorkloadRule = keyof typeof advice;
const api = "https://kubernetes.io/docs/reference/kubernetes-api/";
const references: Record<string,string> = {
  deployment: api + "apps/deployment-v1/",
  service: api + "core/service-v1/",
  pod: api + "core/pod-v1/",
  manifest: "https://kubernetes.io/docs/concepts/workloads/management/",
};
const selectorDiscussion = "https://stackoverflow.com/questions/62832078/k8s-deployment-error-selector-does-not-match-template-labels";
export const workloadUrls = [...Object.values(references), selectorDiscussion];
export function workloadHelp(code: unknown, locale: "ru" | "en") {
  if (typeof code !== "string" || !Object.hasOwn(advice, code)) return;
  const item = advice[code as WorkloadRule];
  const [title, explanation] = item[locale];
  return {id: "kube-workload/" + code, title, explanation, action: "", matched: true,
    documentation: references[item.doc], discussion: code === "selector-label" ? selectorDiscussion : undefined};
}
