import fs from "node:fs/promises";
import { normalizeKubernetesSchema } from "./schema-conversion.mjs";
for (const name of ["kubernetes", "argocd-application", "argocd-project", "argocd-applicationset"]) {
  const file = new URL(`../resources/schemas/${name}.json`, import.meta.url);
  await fs.writeFile(file, JSON.stringify(normalizeKubernetesSchema(JSON.parse(await fs.readFile(file, "utf8")))));
}
