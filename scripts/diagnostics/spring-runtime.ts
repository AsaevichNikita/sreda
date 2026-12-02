import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createLanguageTemplate } from "../../src/main/templates";
import { mavenCommand } from "../../src/main/managed-project";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";

// Resolve the same Spring Boot distribution used by projects created in Sreda.
export async function springRuntime(propertyModules = false) {
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "en",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  const audit = path.resolve(".sreda/diagnostic-audit");
  await fs.mkdir(audit, { recursive: true });
  const root = await fs.mkdtemp(path.join(audit, "spring-"));
  const project = await createLanguageTemplate(root, "probe", "java-spring");
  if (propertyModules) {
    const modules = [
      "actuator",
      "cache",
      "data-elasticsearch",
      "data-jpa",
      "data-mongodb",
      "data-redis",
      "flyway",
      "kafka",
      "liquibase",
      "restclient",
      "security",
      "validation",
    ];
    const dependencies = modules.map(
      (name) =>
        "<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-" +
        name +
        "</artifactId></dependency>",
    );
    dependencies.push(
      "<dependency><groupId>io.micrometer</groupId><artifactId>micrometer-registry-prometheus</artifactId></dependency>",
    );
    const file = path.join(project, "pom.xml");
    const pom = await fs.readFile(file, "utf8");
    assert(pom.includes("</dependencies>"));
    await fs.writeFile(
      file,
      pom.replace(
        "</dependencies>",
        dependencies.join("\n") + "</dependencies>",
      ),
    );
  }
  const cache = path.resolve(".sreda/diagnostic-sources/spring-m2");
  const output = path.join(project, "classpath.txt");
  const env = await tools.environment();
  const mvn = await mavenCommand(tools, project, [
    "dependency:build-classpath",
    "-Dmdep.outputFile=" + output,
    "-Dmaven.repo.local=" + cache,
  ]);
  const build = await execute(mvn.command, mvn.args, project, { env });
  assert.equal(
    build.code,
    0,
    build.stdout.slice(-4000) + build.stderr.slice(-1000),
  );
  const classpath = (await fs.readFile(output, "utf8")).trim();
  const jars = classpath.split(path.delimiter);
  const boot = jars
    .map((jar) => path.basename(jar))
    .find((jar) => /^spring-boot-\d[\d.]+\.jar$/.test(jar));
  assert(boot, "Maven did not resolve spring-boot");
  return {
    root,
    audit,
    env,
    java: await tools.require("java"),
    javac: await tools.require("javac"),
    classpath,
    jars,
    version: boot.slice("spring-boot-".length, -4),
  };
}
