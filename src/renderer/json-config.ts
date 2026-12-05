import { getLocation, parse } from "jsonc-parser";
import { schemasAt, type Schema } from "../shared/config-schema";
import { monaco } from "./monaco";

const str: Schema = { type: "string" };
const bool: Schema = { type: "boolean" };
const choice = (...values: string[]): Schema => ({ enum: values });
const list = (items: Schema): Schema => ({ type: "array", items });
const object = (properties: Record<string, Schema>): Schema => ({ type: "object", properties });
const strings = { type: "object", additionalProperties: str };
const generators = choice("Ninja", "Ninja Multi-Config", "Unix Makefiles", "NMake Makefiles", "MinGW Makefiles", "MSYS Makefiles", "Xcode",
  "Visual Studio 17 2022", "Visual Studio 18 2026");
const presets = object({ configurePresets: list(object({ generator: generators,
  cacheVariables: object({ CMAKE_BUILD_TYPE: choice("Debug", "Release", "RelWithDebInfo", "MinSizeRel") }),
})) });
const npmManifest = object({
  name: str, version: str, description: str, type: choice("module", "commonjs"), private: bool,
  main: str, module: str, types: str, files: list(str), scripts: strings, bin: { anyOf: [str, strings] },
  dependencies: strings, devDependencies: strings, peerDependencies: strings, optionalDependencies: strings,
  bundledDependencies: list(str), overrides: { type: "object" }, engines: strings,
  workspaces: list(str), exports: { anyOf: [str, { type: "object" }] }, imports: strings,
  repository: { anyOf: [str, object({ type: str, url: str, directory: str })] },
  license: str, author: str, contributors: list(str), keywords: list(str), homepage: str, bugs: object({ url: str, email: str }),
});
const tsconfig = object({
  extends: { anyOf: [str, list(str)] }, files: list(str), include: list(str), exclude: list(str), references: list(object({ path: str })),
  compilerOptions: object({
    strict: bool, noImplicitAny: bool, strictNullChecks: bool, strictFunctionTypes: bool, noUncheckedIndexedAccess: bool,
    exactOptionalPropertyTypes: bool, noUnusedLocals: bool, noUnusedParameters: bool, allowJs: bool, checkJs: bool,
    isolatedModules: bool, resolveJsonModule: bool, esModuleInterop: bool, skipLibCheck: bool,
    declaration: bool, declarationMap: bool, sourceMap: bool, noEmit: bool, emitDeclarationOnly: bool, incremental: bool,
    verbatimModuleSyntax: bool, forceConsistentCasingInFileNames: bool, rootDir: str, outDir: str,
    moduleDetection: choice("auto", "legacy", "force"),
    baseUrl: str, paths: { type: "object", additionalProperties: list(str) }, types: list(str), typeRoots: list(str), lib: list(str),
    jsx: choice("preserve", "react", "react-native", "react-jsx", "react-jsxdev"), jsxImportSource: str,
    target: choice("ES5", "ES2015", "ES2016", "ES2017", "ES2018", "ES2019", "ES2020", "ES2021", "ES2022", "ES2023", "ES2024", "ESNext"),
    module: choice("CommonJS", "ESNext", "Node16", "Node18", "Node20", "NodeNext", "Preserve"),
    moduleResolution: choice("node10", "node16", "nodenext", "bundler", "classic"),
  }),
});
const docker = object({
  auths: { type: "object" }, credsStore: str, credHelpers: strings, currentContext: str,
  proxies: { additionalProperties: object({ httpProxy: str, httpsProxy: str, noProxy: str, allProxy: str, ftpProxy: str }) },
  HttpHeaders: strings, detachKeys: str, psFormat: str, imagesFormat: str, plugins: { type: "object" },
});
const integer: Schema = { type: "integer" };
const untyped: Schema = { type: "object" };
const renovate = object({
  extends: list(str), enabled: bool, baseBranchPatterns: list(str), labels: list(str), schedule: list(str), timezone: str,
  automerge: bool, dependencyDashboard: bool, prHourlyLimit: integer, prConcurrentLimit: integer,
  enabledManagers: list(str), ignorePaths: list(str), includePaths: list(str),
  packageRules: list(object({ description: str, enabled: bool, extends: list(str), matchManagers: list(str),
    matchDatasources: list(str), matchPackageNames: list(str), matchUpdateTypes: list(choice("major", "minor", "patch", "pin", "digest", "replacement", "rollback", "bump", "pinDigest", "lockFileMaintenance")),
    groupName: str, automerge: bool, labels: list(str), schedule: list(str), versioning: str,
  })), lockFileMaintenance: object({ enabled: bool, schedule: list(str) }),
});
const dashboardDatasource = object({ type: str, uid: str });
const dashboardGrid = object({ x: integer, y: integer, w: integer, h: integer });
const dashboardPanel = object({ id: integer, title: str, description: str, type: str, datasource: dashboardDatasource,
  gridPos: dashboardGrid, targets: list(untyped), fieldConfig: object({ defaults: untyped, overrides: list(untyped) }),
  options: untyped, links: list(untyped), transparent: bool, pluginVersion: str, repeat: str,
});
const classicDashboard = object({
  title: str, uid: str, description: str, tags: list(str), timezone: str, schemaVersion: integer, version: integer,
  editable: bool, refresh: str, graphTooltip: { enum: [0, 1, 2] }, time: object({ from: str, to: str }),
  panels: list(dashboardPanel), links: list(untyped), timepicker: untyped,
  templating: object({ list: list(object({ name: str, label: str, type: str, datasource: dashboardDatasource, query: str, multi: bool, includeAll: bool })) }),
  annotations: object({ list: list(object({ name: str, datasource: dashboardDatasource, enable: bool, hide: bool, iconColor: str, type: str })) }),
});
const grafanaLayouts = choice("GridLayout", "AutoGridLayout", "RowsLayout", "TabsLayout");
const dashboardV2 = object({ title: str, description: str, tags: list(str), cursorSync: choice("Off", "Crosshair", "Tooltip"),
  layout: object({ kind: grafanaLayouts, spec: untyped }),
  elements: { additionalProperties: object({ kind: choice("Panel", "LibraryPanel"), spec: object({ id: integer,
    title: str, description: str, links: list(untyped), data: untyped,
    vizConfig: object({ kind: choice("VizConfig"), group: str, version: str, spec: untyped }),
  }) }) },
  variables: list(untyped), annotations: list(untyped), links: list(untyped),
  timeSettings: object({ timezone: str, from: str, to: str, autoRefresh: str, autoRefreshIntervals: list(str), hideTimepicker: bool }),
});

function builtIn(file: string, prefix: string, path: (string | number)[], config: unknown): [string, Schema] | undefined {
  const name = file.replaceAll("\\", "/").toLowerCase();
  const document = config && typeof config === "object" && !Array.isArray(config) ? config as Record<string, unknown> : undefined;
  if (typeof document?.apiVersion === "string" && document.apiVersion.startsWith("dashboard.grafana.app/") && document.kind === "Dashboard") {
    return ["Grafana dashboard", object({ apiVersion: str, kind: choice("Dashboard"), metadata: object({ name: str, namespace: str,
      labels: strings, annotations: strings }), spec: /\/v2/.test(document.apiVersion) ? dashboardV2 : classicDashboard })];
  }
  if (/\/grafana\/(?:[^/]+\/)*dashboards\/.+\.json$/.test(name) || /(?:\/dashboard|\.dashboard)\.json$/.test(name) ||
      Array.isArray(document?.panels) && typeof document.schemaVersion === "number") return ["Grafana dashboard", classicDashboard];
  if (/\/(?:\.renovaterc|renovate)\.json$/.test(name)) return ["Renovate", renovate];
  if (/\/package\.json$/.test(name)) return ["npm package.json", npmManifest];
  if (/\/(?:tsconfig|jsconfig)(?:\.[\w.-]+)?\.json$/.test(name)) return ["TypeScript configuration", tsconfig];
  if (/\/cmake(?:user)?presets\.json$/.test(name)) return ["CMake Presets", presets];
  if (/\/\.docker\/config\.json$/.test(name) ||
      path.length === 0 && name.endsWith("/config.json") && prefix.length >= 4 &&
      ["credsstore", "credhelpers"].some(key => key.startsWith(prefix.toLowerCase())))
    return ["Docker CLI", docker];
}

async function localSchema(uri: monaco.Uri, declaration: unknown): Promise<Schema | undefined> {
  if (typeof declaration !== "string" || !/\.json$/i.test(declaration) ||
      /^[\\/]|[:?#%\u0000-\u001f]/.test(declaration)) return;
  const normalized = declaration.replaceAll("\\", "/");
  const target = monaco.Uri.joinPath(uri.with({ path: uri.path.slice(0, uri.path.lastIndexOf("/")) }), normalized);
  const open = monaco.editor.getModel(target);
  const text = open?.getValue() ?? (await window.sreda.readFile(target.fsPath)).content;
  if (text.length > 512_000) return;
  const schema = parse(text);
  if (schema && typeof schema === "object" && !Array.isArray(schema)) return schema;
}

export async function jsonConfigItems(model: monaco.editor.ITextModel, cursor: monaco.Position) {
  const text = model.getValue(), offset = model.getOffsetAt(cursor);
  const position = getLocation(text, offset), { previousNode, isAtPropertyKey: key } = position;
  const path = key ? position.path.slice(0, -1) : position.path;
  const token = previousNode && previousNode.offset <= offset && offset <= previousNode.offset + previousNode.length &&
    (previousNode.type === "property" || previousNode.type === "string") ? previousNode : undefined;
  if (!token && !/[{[:,]\s*$/.test(text.slice(Math.max(0, offset - 512), offset))) return [];
  const start = token?.offset ?? offset, end = token ? token.offset + token.length : offset;
  const prefix = token ? text.slice(start + 1, offset) : "";
  if (!/^[\w.\/-]*$/.test(prefix)) return [];
  const config = parse(text);
  const declaration = config && Object.hasOwn(config, "$schema") && config.$schema;
  const supplied = declaration ? await localSchema(model.uri, declaration).catch(() => undefined) : undefined;
  const chosen = supplied ? ["Local JSON schema", supplied] as const : builtIn(model.uri.fsPath, prefix, path, config);
  if (!chosen) return [];
  const [detail, schema] = chosen;
  // Monaco already supplies keys from the bundled CMake Presets schema.
  if (key && detail === "CMake Presets") return [];
  const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end));
  const fields = schemasAt(schema, schema, path);
  const create = (label: string, insertText: string, kind: monaco.languages.CompletionItemKind) => ({
    label, detail, insertText, range, kind, filterText: token ? '"' + label : label,
    sortText: "!" + label, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
  });
  if (key) {
    const existing = path.reduce<any>((node, part) => node && Object.hasOwn(node, part) ? node[part] : undefined, config);
    const colon = /^\s*:/.test(text.slice(end));
    const properties = new Map(fields.flatMap(field => Object.entries(field.properties ?? {})));
    return [...properties].filter(([name]) => name.toLowerCase().startsWith(prefix.toLowerCase()) &&
      (!existing || !Object.hasOwn(existing, name) || token?.value === name)).map(([label, property]) => {
        const value = property.type === "object" ? "{$0}" : property.type === "array" ? "[$0]"
          : property.type === "string" ? '"$0"' : property.type === "integer" || property.type === "number" ? "${1:0}"
          : property.type === "boolean" ? "${1|true,false|}" : "$0";
        const literal = JSON.stringify(label).replaceAll("$", "\\$");
        return create(label, literal + (colon ? "" : ": " + value), monaco.languages.CompletionItemKind.Property);
      });
  }
  const values = new Map(fields.flatMap(field =>
    [field.const, ...(field.enum ?? []), ...(field.type === "boolean" ? [true, false] : [])]
      .filter(value => value === null || ["string", "boolean", "number"].includes(typeof value))
      .map(value => [String(value), JSON.stringify(value)] as const),
  ));
  return [...values].filter(([label]) => label.toLowerCase().startsWith(prefix.toLowerCase())).map(([label, value]) =>
    create(label, value.replaceAll("$", "\\$"), monaco.languages.CompletionItemKind.EnumMember));
}
