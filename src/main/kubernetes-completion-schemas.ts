import { isMap, isSeq, parseAllDocuments } from "yaml";
import type { Schema } from "../shared/config-schema";
import { readProjectConfigs } from "./devops-config-files";

export type KubernetesSchemas = Map<string, Map<string, Schema>>;

export class KubernetesCompletionSchemas {
  private cached?: { expires: number; schemas: Promise<KubernetesSchemas> };

  constructor(private readonly root: string) {}

  invalidate() {
    this.cached = undefined;
  }

  get() {
    if (!this.cached || this.cached.expires < Date.now()) {
      this.cached = { expires: Date.now() + 30_000, schemas: this.scan() };
    }
    return this.cached.schemas;
  }

  private async scan(): Promise<KubernetesSchemas> {
    const result: KubernetesSchemas = new Map();
    const { files } = await readProjectConfigs(this.root, [], 4_000_000);
    for (const { text } of files) {
      if (!text.includes("CustomResourceDefinition") || !text.includes("openAPIV3Schema")) continue;
      for (const doc of parseAllDocuments(text, { logLevel: "silent" })) {
        if (doc.errors.length || !isMap(doc.contents) || doc.get("apiVersion") !== "apiextensions.k8s.io/v1" ||
            doc.get("kind") !== "CustomResourceDefinition") continue;
        const group = doc.getIn(["spec", "group"]), kind = doc.getIn(["spec", "names", "kind"]);
        const versions = doc.getIn(["spec", "versions"], true);
        if (typeof group !== "string" || typeof kind !== "string") continue;
        if (!isSeq(versions)) continue;
        for (const version of versions.items) {
          if (!isMap(version) || version.get("served") !== true) continue;
          const name = version.get("name"), schema = version.getIn(["schema", "openAPIV3Schema"], true);
          if (typeof name !== "string" || !isMap(schema)) continue;
          try {
            const api = `${group}/${name}`;
            const value = schema.toJS(doc, { maxAliasCount: 30 }) as Schema;
            let kinds = result.get(api);
            if (!kinds) result.set(api, kinds = new Map());
            if (!kinds.has(kind)) kinds.set(kind, value);
          } catch { /* An incomplete schema should not block other CRDs. */ }
        }
      }
    }
    return result;
  }
}
