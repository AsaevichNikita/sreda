import path from "node:path";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import type { Diagnostic } from "../shared/types";
import { mavenModelRules } from "../shared/maven-model";

function missingModule(file: string, message: string) {
  const target = /^Child module (.+) of .+ does not exist$/.exec(message)?.[1];
  if (!target || statSync(file).size > 2_000_000) return;
  const doc = new DOMParser().parseFromString(
    readFileSync(file, "utf8"),
    "application/xml",
  );
  const nodes = Array.from(doc.getElementsByTagNameNS("*", "module")).filter(
    (node) => {
      const parent = node.parentElement;
      if (
        parent?.localName !== "modules" ||
        !["project", "profile"].includes(parent.parentElement?.localName ?? "")
      )
        return false;
      const value = node.textContent?.trim();
      return (
        !!value &&
        path.relative(path.resolve(path.dirname(file), value), target) === ""
      );
    },
  );
  if (nodes.length === 1 && nodes[0].lineNumber && nodes[0].columnNumber)
    return { line: nodes[0].lineNumber, column: nodes[0].columnNumber };
}

export function mavenFailure(output: string): Diagnostic {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
  const error = lines.find(
    (line) =>
      /^\[ERROR\] \S.* -> \[Help \d+\]$/.test(line) &&
      !line.includes("The build could not read "),
  );
  return {
    source: "Maven",
    path: "",
    line: 1,
    column: 1,
    severity: "error",
    message: error?.slice(8) ?? output.trim().slice(-2000),
  };
}

// Detailed errors name the owning POM. Warnings use module coordinates;
// Maven prints their paths later, when it starts building the reactor.
export function mavenModelDiagnostics(
  output: string,
  root: string,
  started: number,
): Diagnostic[] {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
  const modules = new Map<string, Set<string>>();
  let building: string | undefined;
  for (const line of lines) {
    const header = /^\[INFO\]\s+-+<\s*([^:\s]+:[^:\s]+)\s*>-*/.exec(line);
    if (header) {
      building = header[1];
      continue;
    }
    const from = building && /^\[INFO\]\s+from (.+\.xml)\s*$/.exec(line);
    if (building && from) {
      const paths = modules.get(building) ?? new Set<string>();
      paths.add(from[1].trim());
      modules.set(building, paths);
      building = undefined;
    }
  }
  const seen = new Set<string>(),
    items: Diagnostic[] = [];
  const base = realpathSync(root);
  let owner: string | undefined, mode: "error" | "warning" | undefined;
  for (const line of lines) {
    const error =
      /^\[ERROR\]\s+The project .* \((.+\.xml)\) has \d+ errors?\s*$/.exec(
        line,
      );
    if (error) {
      mode = "error";
      owner = error[1];
      continue;
    }
    const warning =
      /^\[WARNING\] Some problems were encountered while building the effective model for ([^:\s]+:[^:\s]+):/.exec(
        line,
      );
    if (warning) {
      mode = "warning";
      const paths = modules.get(warning[1]);
      owner = paths?.size === 1 ? [...paths][0] : undefined;
      continue;
    }
    if (!mode) continue;
    const detail = (
      mode === "error" ? /^\[ERROR\] {4,}(\S.*)$/ : /^\[WARNING\] (\S.*)$/
    ).exec(line);
    if (!detail) {
      mode = undefined;
      owner = undefined;
      continue;
    }
    const raw = detail[1].replace(/\s+-> \[Help \d+\]\s*$/, "").trim();
    const rule = mavenModelRules.find((r) => r.pattern.test(raw));
    if (
      !rule &&
      !/^(?:'[^']+' |(?:Malformed|Non-parseable) POM |Non-resolvable parent POM |Child module )/.test(
        raw,
      )
    )
      continue;
    const location = /\s+@ (?:([^\r\n]+), )?line (\d+), column (\d+)\s*$/.exec(
      raw,
    );
    const message = location ? raw.slice(0, location.index) : raw;
    const origin = location?.[1];
    // An inherited setting can originate in a parent outside the checkout.
    const originPath = origin?.replace(/^[^,\s/\\]+:[^,\s/\\]+,\s+/, "");
    const named = origin
      ? /\.(?:pom|xml)$/i.test(originPath!)
        ? originPath
        : undefined
      : owner;
    let file = "",
      stamp: number | undefined;
    let position = {
      line: Number(location?.[2] ?? 1),
      column: Number(location?.[3] ?? 1),
    };
    const local = named && path.relative(root, path.resolve(root, named));
    if (
      named &&
      local &&
      local !== ".." &&
      !local.startsWith(".." + path.sep) &&
      !path.isAbsolute(local)
    ) {
      try {
        const candidate = realpathSync(path.resolve(root, named));
        const relative = path.relative(base, candidate);
        if (
          relative &&
          relative !== ".." &&
          !relative.startsWith(".." + path.sep) &&
          !path.isAbsolute(relative)
        ) {
          file = candidate;
          if (!location && rule?.id === "missing-module")
            position = missingModule(candidate, message) ?? position;
          if (
            (rule?.id === "aggregator-packaging" ||
              rule?.id === "dependency-scope") &&
            location
          ) {
            const mtime = statSync(candidate).mtimeMs;
            if (mtime < started) stamp = mtime;
          }
        }
      } catch {
        /* A referenced POM may no longer exist. */
      }
    }
    const issue: Diagnostic = {
      source: "Maven",
      ...(rule && { code: rule.id }),
      severity: mode,
      path: file,
      ...position,
      message,
      ...(stamp !== undefined && { buildSourceStamp: stamp }),
      ...(!file && (origin || owner) && { relatedNotes: [origin || owner!] }),
    };
    const key = JSON.stringify(issue);
    if (!seen.has(key)) {
      seen.add(key);
      items.push(issue);
    }
  }
  return items;
}
