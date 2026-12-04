import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import type { LanguageId } from "../shared/languages";
import type { Workspace } from "../shared/types";
import type { ToolRegistry } from "./tools";
import { projectPython } from "./managed-project";
import { prepareAnalysisDatabase } from "./analysis-database";
import { exists } from "./workspace";
import { schemaFile } from "./infrastructure";
import { pathToFileURL } from "node:url";
import { gradleHome } from "./gradle";

export interface LanguageSpec {
  name: string;
  command: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
  settings?: any;
  initializationOptions?: any;
}
export async function languageSpec(
  language: LanguageId,
  workspace: Workspace,
  tools: ToolRegistry,
): Promise<LanguageSpec> {
  const root = workspace.root,
    local = await tools.localDirectory();
  const require = createRequire(
    path.join(process.env.SREDA_APP_PATH ?? process.cwd(), "package.json"),
  );
  const nodeServer = (
    name: string,
    entry: string,
    settings: any,
  ): LanguageSpec => ({
    name,
    command: process.execPath,
    args: [require.resolve(entry), "--stdio"],
    env: { ELECTRON_RUN_AS_NODE: "1" },
    settings,
  });
  if (language === "c" || language === "cpp") {
    const compiler = await tools.find("cxx");
    return {
      name: "clangd",
      command: await tools.require("clangd"),
      args: [
        "--background-index",
        "--clang-tidy",
        "--header-insertion=iwyu",
        "--completion-style=detailed",
        "--function-arg-placeholders=0",
        `--compile-commands-dir=${await prepareAnalysisDatabase(workspace)}`,
        ...(compiler
          ? [
              `--query-driver=${compiler},${(await tools.find("cc")) ?? compiler}`,
            ]
          : []),
      ],
      initializationOptions: { fallbackFlags: ["-Wall", "-Wextra"] },
    };
  }
  if (language === "python") {
    const server = nodeServer("Pyright", "pyright/langserver.index.js", {
      python: {
        pythonPath: await projectPython(root, tools),
        analysis: {
          autoImportCompletions: true,
          autoSearchPaths: true,
          diagnosticMode: "openFilesOnly",
          typeCheckingMode: "basic",
        },
      },
    });
    // Pyright uses worker threads and real filesystem traversal. Start it from
    // unpacked resources so those paths remain ordinary files in a packaged app.
    server.args[0] = server.args[0].replace(
      /app\.asar([\\/])/,
      "app.asar.unpacked$1",
    );
    return server;
  }
  if (language === "yaml")
    return nodeServer("YAML", "yaml-language-server/bin/yaml-language-server", {
      http: { proxyStrictSSL: true },
      yaml: {
        validate: true,
        completion: true,
        hover: true,
        format: { enable: true },
        schemaStore: { enable: false },
        schemas: {
          "https://raw.githubusercontent.com/compose-spec/compose-spec/main/schema/compose-spec.json":
            [
              "docker-compose*.yml",
              "docker-compose*.yaml",
              "compose.yml",
              "compose.yaml",
            ],
          kubernetes: [
            "**/k8s/**/*.yaml",
            "**/k8s/**/*.yml",
            "**/kubernetes/**/*.yaml",
          ],
          "https://raw.githubusercontent.com/ansible/ansible-lint/main/src/ansiblelint/schemas/playbook.json":
            ["**/playbooks/*.yml", "**/playbooks/*.yaml"],
        },
      },
    });
  if (language === "dockerfile")
    return nodeServer(
      "Dockerfile",
      "dockerfile-language-server-nodejs/bin/docker-langserver",
      {},
    );
  if (language === "shell") {
    const server = nodeServer("Bash", "bash-language-server/out/cli.js", {
      bashIde: {
        globPattern: "**/*@(.sh|.bash)",
        enableSourceErrorDiagnostics: true,
        shellcheckPath: (await tools.find("shellcheck")) ?? "shellcheck",
        shfmt: { path: (await tools.find("shfmt")) ?? "shfmt", indent: 2 },
      },
    });
    server.args = [require.resolve("bash-language-server/out/cli.js"), "start"];
    return server;
  }
  if (language === "helm")
    return {
      name: "Helm",
      command: await tools.require("helm_ls"),
      args: ["serve"],
      env: { ELECTRON_RUN_AS_NODE: "1" },
      settings: {
        "helm-ls": {
          helmLint: { enabled: false },
          yamlls: {
            enabled: true,
            path: [
              process.execPath,
              require.resolve("yaml-language-server/bin/yaml-language-server"),
              "--stdio",
            ],
            initTimeoutSeconds: 20,
            config: {
              schemaStore: { enable: false },
              schemas: {
                [pathToFileURL(schemaFile("kubernetes")).href]: "templates/**",
              },
              completion: true,
              hover: true,
            },
          },
        },
      },
    };
  if (language === "go")
    return {
      name: "gopls",
      command: await tools.require("gopls"),
      args: [],
      settings: {
        gopls: { completeUnimported: true, staticcheck: true, gofumpt: true, codelenses: {test:true} },
      },
    };
  if (language === "csharp")
    return {
      name: "C#",
      command: await tools.require("csharp-ls"),
      args: [],
      settings: { csharp: { applyFormattingOptions: true } },
    };
  if (language === "lua")
    return {
      name: "LuaLS",
      command: await tools.require("lua-language-server"),
      args: [],
      settings: {
        Lua: {
          runtime: { version: "Lua 5.4" },
          workspace: { checkThirdParty: false },
          telemetry: { enable: false },
        },
      },
    };
  const home = path.join(local, "jdtls");
  const bundledRuntime = path.join(
    local,
    "jdk-ls",
    "bin",
    process.platform === "win32" ? "java.exe" : "java",
  );
  const javaRuntime = (await exists(bundledRuntime))
    ? bundledRuntime
    : await tools.require("java");
  const state = path.join(
    process.env.SREDA_STATE_PATH ?? path.join(local, "workspaces"),
    "jdtls",
    createHash("sha256").update(root).digest("hex").slice(0, 24),
  );
  const launcher = (await fs.readdir(path.join(home, "plugins"))).find((name) =>
    /^org\.eclipse\.equinox\.launcher_.*\.jar$/.test(name),
  );
  if (!launcher) throw new Error("TOOL_MISSING:JDTLS");
  const gradle = await gradleHome(tools);
  const settings = {
    java: {
      configuration: {
        runtimes: [
          {
            name: "JavaSE-21",
            path: path.dirname(path.dirname(await tools.require("java"))),
            default: true,
          },
        ],
      },
      // JDT infers source roots from open files and their package declarations in unmanaged folders.
      project: { outputPath: ".sreda/java-ls" },
      import: { maven: { enabled: true }, gradle: { enabled: true, ...(await exists(gradle) ? {home: gradle} : {}), java: { home: path.dirname(path.dirname(await tools.require("java"))) }, user: { home: path.join(local, "gradle-user-home") }, wrapper: { enabled: true } } },
      maven: { downloadSources: true },
      completion: { importOrder: ["java", "javax", "org", "com"] },
    },
  };
  return {
    name: "JDTLS",
    command: javaRuntime,
    args: [
      "-Declipse.application=org.eclipse.jdt.ls.core.id1",
      "-Dosgi.bundles.defaultStartLevel=4",
      "-Declipse.product=org.eclipse.jdt.ls.core.product",
      "-Xmx1g",
      "--add-modules=ALL-SYSTEM",
      "--add-opens",
      "java.base/java.util=ALL-UNNAMED",
      "--add-opens",
      "java.base/java.lang=ALL-UNNAMED",
      "-jar",
      path.join(home, "plugins", launcher),
      "-configuration",
      path.join(
        home,
        "config_" +
          (process.platform === "win32"
            ? "win"
            : process.platform === "darwin"
              ? "mac"
              : "linux"),
      ),
      "-data",
      state,
    ],
    settings,
    initializationOptions: {
      bundles: [path.join(home, "java-debug.jar")],
      settings,
      extendedClientCapabilities: {
        progressReportProvider: false,
        classFileContentsSupport: false,
      },
    },
  };
}
