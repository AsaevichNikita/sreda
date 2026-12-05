export const kubeContainerFields = {
  app: "containers",
  init: "initContainers",
  ephemeral: "ephemeralContainers",
} as const;

export type KubeContainerKind = keyof typeof kubeContainerFields;
export interface KubeContainerRef {
  kind: KubeContainerKind;
  name: string;
}
export interface KubeContainer extends KubeContainerRef {
  image?: string;
}

export const kubeContainerKinds = Object.keys(kubeContainerFields) as KubeContainerKind[];
export const containerKey = ({ kind, name }: KubeContainerRef) => kind + "/" + name;

export function kubePodSpecPath(kind: string) {
  if (kind === "Pod") return ["spec"];
  return kind === "CronJob"
    ? ["spec", "jobTemplate", "spec", "template", "spec"]
    : ["spec", "template", "spec"];
}

export function kubeContainers(spec: unknown): KubeContainer[] {
  if (!spec || typeof spec !== "object") return [];
  return kubeContainerKinds.flatMap(kind => {
    const list = (spec as Record<string, unknown>)[kubeContainerFields[kind]];
    if (!Array.isArray(list)) return [];
    return list.flatMap(value => typeof value?.name === "string" && value.name
      ? [{ kind, name: value.name, image: typeof value.image === "string" ? value.image : undefined }]
      : []);
  });
}
