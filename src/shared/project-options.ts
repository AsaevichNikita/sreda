import type { TemplateId } from "./languages";
export interface JavaProjectOptions {
  groupId?: string;
  packageName?: string;
  javaVersion?: 17 | 21;
}
export function javaTemplate(
  framework: "console" | "spring",
  build: "maven" | "gradle",
  dsl: "groovy" | "kotlin" = "groovy",
): TemplateId {
  if (build === "maven")
    return framework === "spring" ? "java-spring" : "java-maven";
  return `java-${framework === "spring" ? "spring-" : ""}gradle${dsl === "kotlin" ? "-kotlin" : ""}` as TemplateId;
}
