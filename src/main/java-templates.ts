import fs from "node:fs/promises";
import path from "node:path";
import type { JavaProjectOptions } from "../shared/project-options";

export function javaSettings(options: JavaProjectOptions = {}) {
  const group = options.groupId ?? "local.sreda";
  const pkg = options.packageName ?? "local.sreda";
  const release = options.javaVersion ?? 21;
  const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const reserved =
    /^(?:_|abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|goto|if|implements|import|instanceof|int|interface|long|native|new|package|private|protected|public|return|short|static|strictfp|super|switch|synchronized|this|throw|throws|transient|try|void|volatile|while|true|false|null)$/;
  if (
    !/^[A-Za-z0-9_]+(?:[.-][A-Za-z0-9_]+)*$/.test(group) ||
    !pkg
      .split(".")
      .every((part) => identifier.test(part) && !reserved.test(part)) ||
    ![17, 21].includes(release)
  )
    throw new Error("Invalid Java group, package or release");
  return { group, pkg, release };
}

const junit = "5.11.4";
export function javaBuildFiles(
  name: string,
  template: string,
  settings: ReturnType<typeof javaSettings>,
  files: Record<string, string>,
) {
  if (template === "java-console") return;
  const spring = template.includes("spring");
  const gradle = template.includes("gradle");
  const kotlin = template.endsWith("-kotlin");
  const { group, pkg, release } = settings;
  const main = spring ? "Application" : "Main";
  const source = spring
    ? "src/main/java/local/sreda/Application.java"
    : "src/Main.java";
  const body = files[source].replace(/^package local\.sreda;\n\n/, "");
  delete files[source];
  const folder = pkg.replaceAll(".", "/");
  files[`src/main/java/${folder}/${main}.java`] = `package ${pkg};\n\n${body}`;
  files[`src/test/java/${folder}/${main}Test.java`] = `package ${pkg};

import static org.junit.jupiter.api.Assertions.${spring ? "assertEquals" : "assertNotNull"};
import org.junit.jupiter.api.Test;

class ${main}Test {
    @Test
    void ${spring ? 'healthReportsOk() {\n        assertEquals("ok", new Application().health().get("status"));' : 'hasEntryPoint() throws ReflectiveOperationException {\n        assertNotNull(Main.class.getMethod("main", String[].class));'}
    }
}
`;
  if (!gradle) {
    if (spring)
      files["pom.xml"] = files["pom.xml"]
        .replace(
          "<groupId>local.sreda</groupId>",
          `<groupId>${group}</groupId>`,
        )
        .replace("<java.version>21", `<java.version>${release}`);
    else
      files["pom.xml"] =
        `<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>${group}</groupId>
  <artifactId>${name}</artifactId>
  <version>0.0.1-SNAPSHOT</version>
  <properties>
    <maven.compiler.release>${release}</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencies>
    <dependency>
      <groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId>
      <version>${junit}</version><scope>test</scope>
    </dependency>
  </dependencies>
  <build><plugins>
    <plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId><version>3.13.0</version></plugin>
    <plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-surefire-plugin</artifactId><version>3.5.2</version></plugin>
  </plugins></build>
</project>
`;
    return;
  }
  delete files["pom.xml"];
  const ext = kotlin ? "gradle.kts" : "gradle";
  files[`settings.${ext}`] = `rootProject.name = "${name}"\n`;
  const applicationPlugin = kotlin ? "application" : 'id "application"';
  const springPlugin = kotlin
    ? 'id("org.springframework.boot") version "4.2.0"'
    : 'id "org.springframework.boot" version "4.2.0"';
  files[`build.${ext}`] = `plugins {
    ${applicationPlugin}${spring ? "\n    " + springPlugin : ""}
}

group = "${group}"
version = "0.0.1-SNAPSHOT"

repositories { mavenCentral() }

java {
    toolchain { languageVersion.set(JavaLanguageVersion.of(${release})) }
}

application { mainClass.set("${pkg}.${main}") }

dependencies {
    ${spring ? 'implementation(platform("org.springframework.boot:spring-boot-dependencies:4.2.0"))\n    implementation("org.springframework.boot:spring-boot-starter-webmvc")\n    testImplementation("org.springframework.boot:spring-boot-starter-test")' : `testImplementation(platform("org.junit:junit-bom:${junit}"))\n    testImplementation("org.junit.jupiter:junit-jupiter")`}
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

${kotlin ? "tasks.test" : "test"} { useJUnitPlatform() }
`;
  files[".gitignore"] += ".gradle/\nbuild/\n";
}

export async function copyGradleWrapper(root: string) {
  const resource = path.join(
    process.env.SREDA_APP_PATH ?? process.cwd(),
    "resources",
    "gradle-wrapper",
  );
  for (const relative of [
    "gradlew",
    "gradlew.bat",
    "gradle/wrapper/gradle-wrapper.jar",
    "gradle/wrapper/gradle-wrapper.properties",
  ]) {
    const destination = path.join(root, relative);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(
      destination,
      await fs.readFile(path.join(resource, relative)),
      { mode: relative === "gradlew" ? 0o755 : 0o644 },
    );
  }
}
