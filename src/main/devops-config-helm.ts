import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseDocument } from "yaml";
import type { DevOpsConfigQuery, DevOpsSnapshot } from "../shared/devops";
import type { ToolRegistry } from "./tools";
import { devopsCommand } from "./devops";
import type { ConfigFile, ConfigInventory } from "./devops-config-files";

export type RenderedChart = {
  directory: string;
  namespace: string;
  manifests: { source: ConfigFile; text: string }[];
};

const descriptor = /(?:^|\/)Chart\.ya?ml$/i;
export const portableFile = (file: string) =>
  file
    .split("/")
    .every(
      (segment) =>
        /^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*$/u.test(segment) &&
        !/[. ]$/.test(segment) &&
        !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment),
    );

export async function renderConfigurationCharts(
  inventory: ConfigInventory,
  tools: ToolRegistry,
  options: Pick<DevOpsConfigQuery, "valuesFiles" | "chart" | "release" | "releaseNamespace"> = {},
) {
  const rendered: RenderedChart[] = [],
    notices: DevOpsSnapshot["notices"] = [];
  const charts = inventory.files.filter(
    (file) =>
      descriptor.test(file.relativePath) &&
      !/(?:^|\/)charts\//.test(file.relativePath) &&
      (!options.chart || path.posix.dirname(file.relativePath) === options.chart),
  );
  if (!charts.length && options.chart) throw new Error("DEVOPS_PROFILE_CHART");
  if (!charts.length) return { rendered, notices };
  const helm = await tools.find("helm");
  if (!helm)
    return {
      rendered,
      notices: [
        { code: "config-helm", detail: "TOOL_MISSING:helm" },
      ] as DevOpsSnapshot["notices"],
    };
  if (charts.length > 6) notices.push({ code: "sources" });
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-devops-helm-"));
  try {
    for (const [index, chart] of charts.slice(0, 6).entries()) {
      const directory = path.posix.dirname(chart.relativePath),
        base = directory === "." ? "" : directory + "/";
      const selected = inventory.files.filter((file) =>
        file.relativePath.startsWith(base),
      );
      const fileMap = new Map(
        selected.map((file) => [file.relativePath.slice(base.length), file]),
      );
      const directoryPath = path.join(temp, "chart-" + index);
      const metadata = parseDocument(chart.text, { logLevel: "silent" });
      const name = metadata.get("name");
      if (
        metadata.errors.length ||
        typeof name !== "string" ||
        !/^[a-z0-9][a-z0-9.-]*$/.test(name)
      ) {
        notices.push({ code: "config-helm", detail: chart.relativePath });
        continue;
      }
      for (const [relative, file] of fileMap) {
        if (!portableFile(relative)) continue;
        const destination = path.join(directoryPath, relative);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.writeFile(destination, file.text);
      }
      const namespace = options.releaseNamespace || "default";
      try {
        const command = devopsCommand(helm, temp, process.env);
        const valuesArgs: string[] = [];
        for (const [layer, file] of (options.valuesFiles ?? []).entries()) {
          const values = inventory.files.find(f => f.relativePath === file);
          if (!values) throw new Error("Missing values file");
          const valuesPath = path.join(temp, `values-${index}-${layer}.yaml`);
          await fs.writeFile(valuesPath, values.text);
          valuesArgs.push("--values", valuesPath);
        }
        const output = await command([
          "template",
          options.release || name,
          directoryPath,
          ...valuesArgs,
          "--namespace=" + namespace,
          "--dry-run=client",
          "--include-crds",
        ]);
        const manifests: RenderedChart["manifests"] = [];
        for (const text of output.split(/^---[ \t]*\r?$/m)) {
          const anchor = /^# Source: ([^\r\n]+)$/m.exec(text)?.[1];
          const source = anchor?.startsWith(name + "/")
            ? fileMap.get(anchor.slice(name.length + 1))
            : undefined;
          if (source) manifests.push({ source, text });
        }
        rendered.push({ directory: "helm/" + directory, namespace, manifests });
      } catch {
        notices.push({ code: "config-helm", detail: chart.relativePath });
      }
    }
    return { rendered, notices };
  } finally {
    await fs.rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}
