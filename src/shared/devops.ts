import type { KubeContainer, KubeContainerRef } from "./kubernetes-containers";

export type KubernetesSettingChange = {
  kind: "port" | "environment";
  name: string;
  container?: KubeContainerRef;
  before?: string;
  after?: string;
  order?: true;
};

export interface KubernetesSettingsPreview {
  id: string;
  fields: KubernetesSettingChange[];
  replicas?: { before: number; after: number };
}

export type DevOpsRuntime = "docker" | "kubernetes";

export interface DevOpsQuery {
  runtime: DevOpsRuntime;
  context: string;
  namespace: string;
  observations: boolean;
  relay: string;
  kubeconfig?: string;
  worker?: string;
}

export interface DevOpsPreferences {
  runtime: DevOpsRuntime;
  kubernetes?: KubernetesConnection;
  environments?: DevOpsEnvironment[];
  activeEnvironment?: string;
}

export type KubernetesConnection = Pick<DevOpsQuery, "context" | "namespace" | "kubeconfig">;

export interface DevOpsEnvironment {
  id: string;
  name: string;
  connection: KubernetesConnection;
  workspace?: { root: string; branch: string };
  chart?: string;
  release?: string;
  valuesFiles: string[];
  overlay?: string;
  tunnel?: DevOpsTunnel;
}

export interface DevOpsTunnel {
  destination: string;
  sshPort: number;
  localPort: number;
  remoteHost: string;
  remotePort: number;
}

export type DevOpsTunnelStatus = "stopped" | "starting" | "listening" |
  "host-key" | "authentication" | "port-in-use" | "connection-failed";

export type DevOpsKubeconfig = {
  file: string;
  contexts: string[];
  current: string;
};
export type DevOpsConnection = {
  context: string;
  server: string;
  version: string;
};
export interface PodInspection {
  name: string;
  namespace: string;
  uid: string;
  container: string;
  tab: "logs" | "environment" | "certificates";
  reveal: boolean;
}
export interface PodReport {
  containers: string[];
  container: string;
  text: string;
  hasSecretReferences?: boolean;
  logSections?: {
    current: string;
    previous?: string;
    events?: string;
    status: string;
  };
  certificates?: {
    name: string;
    subject: string;
    issuer: string;
    validTo: string;
    validFrom: string;
  }[];
  findings: { ru: string; en: string; evidence: string }[];
}

export interface DevOpsDraft {
  path: string;
  content: string;
}

export type DevOpsConfigQuery = {
  valuesFile?: string;
  valuesFiles?: string[];
  overlay?: string;
  chart?: string;
  release?: string;
  releaseNamespace?: string;
} & (
  | { kind: "local"; drafts: DevOpsDraft[]; workspace?: DevOpsEnvironment["workspace"] }
  | { kind: "github"; repository: string; ref: string; folder: string }
);

export type DeploymentSource = (
  { path: string; url?: never } | { url: string; path?: never }
) & {
  relativePath: string;
  line: number;
  column: number;
  label: string;
};

export interface DevOpsNode {
  id: string;
  kind: "container" | "network" | "pod" | "service" | "resource";
  name: string;
  scope?: string;
  state?: string;
  addresses?: string[];
  images?: string[];
  containers?: KubeContainer[];
  revisionContainers?: KubeContainer[];
  owner?: string;
  host?: string;
  resourceKind?: string;
  apiGroup?: string;
  ownerApiGroup?: string;
  createdAt?: string;
  managedBy?: string;
  sourceMatch?: "declared-link" | "helm-release" | "workspace" | "profile-render";
  sourceIssue?: "no-project" | "linked-file-missing" | "helm-missing" | "helm-metadata" |
    "helm-read" | "helm-template" | "helm-limit" | "index-limit" | "no-match";
  sources: DeploymentSource[];
}

export interface DevOpsLink {
  from: string;
  to: string;
  kind:
    | "network"
    | "endpoint"
    | "owner"
    | "tcp"
    | "forwarded"
    | "dropped"
    | "route"
    | "dependency"
    | "reference";
  detail?: string;
  ready?: boolean;
  count?: number;
}

export interface DevOpsSnapshot {
  nodes: DevOpsNode[];
  links: DevOpsLink[];
  contexts: string[];
  sampledAt: number;
  configuration?: { files: number; revision?: string };
  workers?: number;
  workerNames?: string[];
  changes?: string[];
  comparison?: {
    baseline: "disk" | "cluster";
    added: string[];
    unverified: string[];
    matched?: string[];
    workloadContainers?: { id: string; containers: KubeContainer[] }[];
    kubernetesSettings?: KubernetesSettingsPreview[];
  };
  notices: {
    code:
      | "endpoints"
      | "sources"
      | "owners"
      | "observations"
      | "limit"
      | "helm"
      | "helm-missing"
      | "inventory-coverage"
      | "config-yaml"
      | "config-helm"
      | "config-compose"
      | "worker-access";
    detail?: string;
  }[];
  observation?: {
    coverage: number;
    total: number;
    unavailableReaders: number;
    deniedReaders: number;
  };
}
