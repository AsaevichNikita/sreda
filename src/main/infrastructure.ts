import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { infrastructureProfile } from "../shared/infrastructure";
import { documentLanguage, type LanguageId } from "../shared/languages";
import { within } from "./workspace";
import type { Schema } from "./schema-diagnostics";
import { yamlCompletionSchemas } from "./config-completion-schemas";

export async function identifyLanguage(
  root: string,
  file: string,
  text: string,
): Promise<LanguageId | undefined> {
  if (/\.(yaml|yml|tpl)$/.test(file)) {
    let directory = path.dirname(file);
    while (directory.length >= root.length) {
      if (
        await fs.access(path.join(directory, "Chart.yaml")).then(
          () => true,
          () => false,
        )
      ) {
        if (
          path
            .relative(directory, file)
            .replaceAll("\\", "/")
            .startsWith("templates/")
        )
          return "helm";
        break;
      }
      if (directory === root || path.dirname(directory) === directory) break;
      directory = path.dirname(directory);
    }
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

export async function helmValuesSchema(root: string, file: string): Promise<Schema | undefined> {
  if (!/^values(?:[.-][\w.-]+)?\.ya?ml$/i.test(path.basename(file))) return;
  const directory = path.dirname(file);
  const supplied = path.join(directory, "values.schema.json");
  try {
    const schema = await within(root, supplied);
    if ((await fs.stat(schema)).size <= 512_000) {
      const document = JSON.parse(await fs.readFile(schema, "utf8"));
      if (document && typeof document === "object" && !Array.isArray(document)) return document as Schema;
    }
  } catch { /* An absent or unfinished schema can still use chart conventions. */ }
  if (await fs.access(path.join(directory, "Chart.yaml")).then(() => true, () => false))
    return yamlCompletionSchemas["helm-values"];
}
export async function schemaForDocument(uri: string, text: string) {
  const file = fileURLToPath(uri),
    profile = infrastructureProfile(file, text);
  if (
    profile &&
    (await fs.access(schemaFile(profile)).then(
      () => true,
      () => false,
    ))
  )
    return pathToFileURL(schemaFile(profile)).href;
  // Helm values may have a user-supplied JSON schema next to them.
  if (/^values.*\.ya?ml$/.test(path.basename(file))) {
    const schema = path.join(path.dirname(file), "values.schema.json");
    if (
      await fs.access(schema).then(
        () => true,
        () => false,
      )
    )
      return pathToFileURL(schema).href;
  }
  return undefined;
}
