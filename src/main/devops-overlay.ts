import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parse, parseAllDocuments, stringify } from "yaml";
import type { ConfigInventory } from "./devops-config-files";
import { portableFile, type RenderedChart } from "./devops-config-helm";
import { devopsCommand } from "./devops";
import type { ToolRegistry } from "./tools";
export async function renderOverlay(
  input: ConfigInventory,
  selected: string,
  tools: ToolRegistry,
): Promise<RenderedChart> {
  const manifest = input.files.find(
    (f) =>
      f.relativePath === selected &&
      /(?:^|\/)kustomization\.ya?ml$/i.test(selected),
  );
  if (!manifest) throw new Error("Kustomization file not found");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-overlay-"));
  try {
    for (const f of input.files) {
      if (!portableFile(f.relativePath)) continue;
      const destination = path.join(root, f.relativePath);
      let text = f.text;
      if (/(?:^|\/)kustomization\.ya?ml$/i.test(f.relativePath)) {
        const doc = parse(text);
        for (const ref of [
          ...(doc.resources ?? []),
          ...(doc.bases ?? []),
          ...(doc.components ?? []),
        ]) {
          const rel = path.posix.normalize(
            path.posix.join(path.posix.dirname(f.relativePath), String(ref)),
          );
          if (
            !/^[\w. /-]+$/.test(ref) ||
            ref.startsWith("/") ||
            rel.startsWith("../") ||
            !input.files.some(
              (x) =>
                x.relativePath === rel || x.relativePath.startsWith(rel + "/"),
            )
          )
            throw new Error("Overlay requires a local base: " + ref);
        }
        if (f === manifest) {
          doc.buildMetadata = [
            ...new Set([...(doc.buildMetadata ?? []), "originAnnotations"]),
          ];
          text = stringify(doc);
        }
      }
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, text);
    }
    const dir = path.posix.dirname(selected),
      cmd = devopsCommand(await tools.require("kubectl"), root, process.env);
    const output = await cmd(["kustomize", path.join(root, dir)]);
    const manifests = parseAllDocuments(output).flatMap((d) => {
      if (d.errors.length) return [];
      const pointer = d.getIn([
        "metadata",
        "annotations",
        "config.kubernetes.io/origin",
      ]);
      const origin =
        typeof pointer === "string" ? parse(pointer)?.path : undefined;
      const source =
        typeof origin === "string"
          ? input.files.find(
              (f) =>
                f.relativePath ===
                path.posix.normalize(
                  path.posix.join(dir, origin.replaceAll("\\", "/")),
                ),
            )
          : undefined;
      return [{ source: source ?? manifest, text: d.toString() }];
    });
    return {
      directory: "overlay/" + selected,
      namespace: "default",
      manifests,
    };
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
