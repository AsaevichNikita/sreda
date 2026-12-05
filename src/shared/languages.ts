import { infrastructureProfile, isHelmfile } from "./infrastructure";
export type ProgrammingLanguage =
  "c" | "cpp" | "python" | "go" | "java" | "csharp" | "lua";
export type ProjectLanguage = ProgrammingLanguage | "devops";
export type LanguageId =
  ProgrammingLanguage | "yaml" | "dockerfile" | "shell" | "helm" | "jenkins" | "logstash" | "alloy";
export const languageNames: Record<LanguageId, string> = {
  c: "C",
  cpp: "C++",
  python: "Python",
  go: "Go",
  java: "Java",
  csharp: "C#",
  lua: "Lua",
  yaml: "YAML",
  dockerfile: "Dockerfile",
  shell: "Bash",
  helm: "Helm",
  jenkins: "Jenkins Pipeline",
  logstash: "Logstash Pipeline",
  alloy: "Grafana Alloy",
};
export const projectTemplates = [
  {
    id: "cpp-cmake",
    language: "cpp",
    label: "C++20 · CMake",
    buildSystem: "cmake",
  },
  {
    id: "cpp-make",
    language: "cpp",
    label: "C++20 · Make",
    buildSystem: "make",
  },
  { id: "c-cmake", language: "c", label: "C17 · CMake", buildSystem: "cmake" },
  { id: "c-make", language: "c", label: "C17 · Make", buildSystem: "make" },
  {
    id: "python-console",
    language: "python",
    label: "Python · Console",
    buildSystem: "python",
  },
  {
    id: "python-fastapi",
    language: "python",
    label: "Python · FastAPI",
    buildSystem: "python",
  },
  {
    id: "go-console",
    language: "go",
    label: "Go · Console",
    buildSystem: "go",
  },
  {
    id: "go-http",
    language: "go",
    label: "Go · HTTP service",
    buildSystem: "go",
  },
  {
    id: "java-maven",
    language: "java",
    label: "Java · Maven",
    buildSystem: "maven",
  },
  { id: "java-gradle", language: "java", label: "Java · Gradle (Groovy)", buildSystem: "gradle" },
  { id: "java-gradle-kotlin", language: "java", label: "Java · Gradle (Kotlin)", buildSystem: "gradle" },
  { id: "java-spring-gradle", language: "java", label: "Spring Boot · Gradle (Groovy)", buildSystem: "gradle" },
  { id: "java-spring-gradle-kotlin", language: "java", label: "Spring Boot · Gradle (Kotlin)", buildSystem: "gradle" },
  {
    id: "java-console",
    language: "java",
    label: "Java 21 · Console",
    buildSystem: "java",
  },
  {
    id: "java-spring",
    language: "java",
    label: "Java 21 · Spring Boot",
    buildSystem: "maven",
  },
  {
    id: "csharp-console",
    language: "csharp",
    label: "C# · .NET Console",
    buildSystem: "dotnet",
  },
  {
    id: "csharp-web",
    language: "csharp",
    label: "C# · ASP.NET Core",
    buildSystem: "dotnet",
  },
  {
    id: "lua-console",
    language: "lua",
    label: "Lua · Console",
    buildSystem: "lua",
  },
  {
    id: "devops-kubernetes",
    language: "devops",
    label: "Kubernetes",
    buildSystem: "none",
  },
  {
    id: "devops-helm",
    language: "devops",
    label: "Helm chart",
    buildSystem: "none",
  },
  {
    id: "devops-compose",
    language: "devops",
    label: "Dockerfile + Compose",
    buildSystem: "none",
  },
  {
    id: "devops-ansible",
    language: "devops",
    label: "Ansible",
    buildSystem: "none",
  },
  {
    id: "devops-observability",
    language: "devops",
    label: "Prometheus + Grafana",
    buildSystem: "none",
  },
  {
    id: "devops-elk",
    language: "devops",
    label: "Elasticsearch + Logstash + Kibana",
    buildSystem: "none",
  },
  {
    id: "devops-github",
    language: "devops",
    label: "GitHub Actions",
    buildSystem: "none",
  },
  {
    id: "devops-gitlab",
    language: "devops",
    label: "GitLab CI",
    buildSystem: "none",
  },
  {
    id: "devops-jenkins",
    language: "devops",
    label: "Jenkins Pipeline",
    buildSystem: "none",
  },
  {
    id: "devops-argocd",
    language: "devops",
    label: "Argo CD",
    buildSystem: "none",
  },
  {
    id: "devops-bash",
    language: "devops",
    label: "Bash",
    buildSystem: "shell",
  },
] as const;
export type TemplateId = (typeof projectTemplates)[number]["id"];
export type BuildSystem =
  (typeof projectTemplates)[number]["buildSystem"] | "native" | "ninja" | "none";
export const buildSystemNames: Record<BuildSystem, string> = {
  cmake: "CMake",
  make: "Make",
  ninja: "Ninja",
  python: "Python",
  go: "Go",
  java: "Java",
  maven: "Maven",
  gradle: "Gradle",
  dotnet: ".NET",
  lua: "Lua",
  none: "—",
  native: "C/C++",
  shell: "Bash",
};
export function fileLanguage(file: string): LanguageId | undefined {
  const normalized = file.replaceAll("\\", "/"),
    name = normalized.split("/").at(-1)!;
  if (/^[._]clang-format$/i.test(name) || /^\.(?:clang-tidy|clangd)$/i.test(name) || name==="kustomization" || name.toLowerCase() === "kubeconfig") return "yaml";
  if (name.endsWith(".gotmpl") && isHelmfile(file)) return "yaml";
  if (/^jenkinsfile(?:\.|$)/i.test(name)) return "jenkins";
  if (/\.alloy$/i.test(name)) return "alloy";
  if (
    /^(?:Dockerfile|Containerfile)(?:\..*)?$/i.test(name) ||
    /\.(?:dockerfile|containerfile)$/i.test(name)
  )
    return "dockerfile";
  if (
    /\.(?:sh|bash)$/.test(name) ||
    /^\.?bash(?:rc|_profile|_aliases)$/.test(name)
  )
    return "shell";
  const extension = file.split(".").pop()?.toLowerCase();
  if (extension === "c") return "c";
  if (["cc", "cpp", "cxx", "h", "hh", "hpp", "hxx"].includes(extension ?? ""))
    return "cpp";
  return (
    {
      py: "python",
      pyi: "python",
      go: "go",
      java: "java",
      cs: "csharp",
      lua: "lua",
      yaml: "yaml",
      yml: "yaml",
    } as Record<string, LanguageId>
  )[extension ?? ""];
}
export function documentLanguage(file: string, text: string): LanguageId | undefined {
  const named = fileLanguage(file);
  if (named) return named;
  const name = file.split(/[\\/]/).at(-1) ?? "";
  if (/\.groovy$/i.test(name) && infrastructureProfile(file, text) === "jenkins") return "jenkins";
  if (/\.conf$/i.test(name) && infrastructureProfile(file,text)==="logstash") return "logstash";
  if (name.endsWith(".tpl") && /{{-?\s*(?:define\b|include\b|\.Values\b|\.Release\b)/.test(text)) return "helm";
  if (name.includes(".")) return undefined;
  const interpreter = /^#![^\r\n]*?(?:\/|\s)(bash|sh|python(?:\d+(?:\.\d+)*)?|lua(?:\d+(?:\.\d+)*)?)(?=[ \t\r\n]|$)/.exec(text)?.[1];
  if (interpreter) return interpreter.startsWith("python") ? "python" : interpreter.startsWith("lua") ? "lua" : "shell";
  const profile = infrastructureProfile(file, text);
  if (profile && !["bash","dockerfile","jenkins","logstash"].includes(profile)) return "yaml";
}
