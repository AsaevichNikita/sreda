import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { infrastructureProfile } from "../shared/infrastructure";
import { documentLanguage, type LanguageId } from "../shared/languages";
import { within } from "./workspace";
import type { Schema } from "./schema-diagnostics";
import { yamlCompletionSchemas } from "./config-completion-schemas";

async function helmChartDirectory(root: string, file: string) {
  const outside = (relative: string) => relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (outside(path.relative(root, file))) {
    // Windows can pass a short-name URI while the workspace uses its real path.
    const checked = await within(root, file).catch(() => undefined);
    if (!checked) return;
    file = checked;
    root = await fs.realpath(root);
  }
  let directory = path.dirname(file);
  while (true) {
    const relative = path.relative(root, directory);
    if (outside(relative)) return;
    if (await fs.access(path.join(directory, "Chart.yaml")).then(() => true, () => false)) {
      return { directory, relativeFile: path.relative(directory, file) };
    }
    if (!relative) return;
    directory = path.dirname(directory);
  }
}

export async function identifyLanguage(
  root: string,
  file: string,
  text: string,
): Promise<LanguageId | undefined> {
  if (/\.(yaml|yml|tpl)$/i.test(file)) {
    const chart = await helmChartDirectory(root, file);
    if (chart && chart.relativeFile.split(path.sep)[0] === "templates") return "helm";
  }
  return documentLanguage(file, text);
}
export const schemaFile = (profile: string) =>
  path.join(
    process.env.SREDA_APP_PATH ?? process.cwd(),
    "resources",
    "schemas",
    `${profile}.json`,
  );

const valuesName = /^values(?:[._-][\w.-]+)?\.ya?ml$/i;
async function helmValuesFiles(root: string, file: string) {
  if (!/\.ya?ml$/i.test(file)) return;
  const named = valuesName.test(path.basename(file));
  if (!named && !path.dirname(file).split(path.sep).some(segment => segment.toLowerCase() === "values")) return;
  const chart = await helmChartDirectory(root, file);
  const directories = chart ? path.dirname(chart.relativeFile).split(path.sep).map(segment => segment.toLowerCase()) : [];
  if (["templates", "crds", "charts"].includes(directories[0])) return;
  if (!named && !directories.includes("values")) return;
  const nearby = path.join(path.dirname(file), "values.schema.json");
  const candidates = [...new Set([nearby, ...(chart ? [path.join(chart.directory, "values.schema.json")] : [])])];
  for (const candidate of candidates) {
    const schema = await within(root, candidate).catch(() => undefined);
    if (schema && (await fs.stat(schema).catch(() => undefined))?.isFile()) return { chart: chart?.directory, schema };
  }
  if (chart) return { chart: chart.directory, schema: undefined };
}

const valuesCache = new Map<string, { stamp: string; schema: Schema | undefined }>();
async function cachedValues(root: string, file: string, explicit: boolean) {
  try {
    const checked = await within(root, file);
    const stat = await fs.stat(checked);
    if (!stat.isFile() || stat.size > 512_000) return;
    const stamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
    const previous = valuesCache.get(checked);
    if (previous?.stamp === stamp) return previous.schema;
    const text = await fs.readFile(checked, "utf8");
    const document = explicit ? JSON.parse(text) : parseDocument(text).toJS({ maxAliasCount: 30 });
    const schema = document && typeof document === "object" && !Array.isArray(document)
      ? explicit ? document as Schema : schemaFromValues(document, 0, yamlCompletionSchemas["helm-values"]) : undefined;
    if (valuesCache.size >= 32) valuesCache.delete(valuesCache.keys().next().value!);
    valuesCache.set(checked, { stamp, schema });
    return schema;
  } catch { /* An absent or unfinished schema can still use chart conventions. */ }
}

function schemaFromValues(value: unknown, depth: number, conventional?: Schema): Schema {
  if (depth >= 16) return {};
  if (Array.isArray(value)) return { type: "array", items: { anyOf: value.slice(0, 12).map(item => schemaFromValues(item, depth + 1)) } };
  if (value && typeof value === "object") return { type: "object", properties: Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, schemaFromValues(item, depth + 1,
      conventional?.properties && Object.hasOwn(conventional.properties, key) ? conventional.properties[key] : undefined)]),
  ) };
  return value == null ? conventional ?? {} : { type: typeof value };
}

export async function helmValuesSchema(root: string, file: string): Promise<Schema | undefined> {
  const files = await helmValuesFiles(root, file);
  if (!files) return;
  const explicit = files.schema && await cachedValues(root, files.schema, true);
  if (explicit) return explicit;
  if (!files.chart) return;
  const defaults = await cachedValues(root, path.join(files.chart, "values.yaml"), false);
  return defaults?.properties && Object.keys(defaults.properties).length ? defaults : yamlCompletionSchemas["helm-values"];
}

export async function schemaForDocument(root: string, uri: string, text: string) {
  const file = fileURLToPath(uri),
    profile = infrastructureProfile(file, text);
  const values = await helmValuesFiles(root, file);
  if (values?.schema) return pathToFileURL(values.schema).href;
  if (
    profile &&
    (await fs.access(schemaFile(profile)).then(
      () => true,
      () => false,
    ))
  )
    return pathToFileURL(schemaFile(profile)).href;
  return undefined;
}
