import path from "node:path";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import type { Diagnostic } from "../shared/types";
import { nugetResolvedVersion } from "../shared/nuget-help";

export interface DotnetBuildContext {
  project?: string;
  started?: number;
}

const propertyNames: Record<string, string[]> = {
  NETSDK1013: ["TargetFramework", "TargetFrameworks"],
  NETSDK1031: ["SelfContained"],
  NETSDK1032: ["PlatformTarget"],
  NETSDK1045: ["TargetFramework", "TargetFrameworks"],
  NETSDK1083: ["RuntimeIdentifier", "RuntimeIdentifiers"],
  NETSDK1135: ["SupportedOSPlatformVersion"],
  NETSDK1136: ["TargetFramework", "TargetFrameworks"],
  NETSDK1139: ["TargetFramework", "TargetFrameworks"],
  NETSDK1147: ["TargetFramework", "TargetFrameworks"],
  NETSDK1189: ["Prefer32Bit"],
  NETSDK1199: ["UseArtifactsOutput", "ArtifactsPath"],
};

function inside(root: string, file: string) {
  const relative = path.relative(root, file);
  return (
    relative &&
    relative !== ".." &&
    !relative.startsWith(".." + path.sep) &&
    !path.isAbsolute(relative)
  );
}

function workspaceFile(root: string, name?: string) {
  if (!name || !/\.(?:\w*proj|props|targets|slnx?|xml)$/i.test(name)) return;
  const candidate = path.resolve(root, name);
  if (!inside(root, candidate)) return;
  try {
    const file = realpathSync(candidate);
    if (inside(realpathSync(root), file) && statSync(file).isFile())
      return file;
  } catch {
    /* A referenced project or import may be missing. */
  }
}

function projectLocation(
  file: string,
  code: string,
  message: string,
  started?: number,
): Partial<Diagnostic> {
  const properties = propertyNames[code];
  const resolved =
    code === "NU1603" ? nugetResolvedVersion(message) : undefined;
  const packageName =
    resolved?.name ??
    (code === "NU1101"
      ? /^Unable to find package ([\w.-]+)\. No packages/i.exec(message)?.[1]
      : /^NU110[23]$/.test(code)
        ? /^Unable to find (?:a stable )?package ([\w.-]+) with version/i.exec(
            message,
          )?.[1]
        : code === "NU1015"
          ? /do not have a version specified: ([\w.-]+)$/i.exec(message)?.[1]
          : code === "NU1202"
            ? /^Package ([\w.-]+) [^ ]+ is not compatible/i.exec(message)?.[1]
            : undefined);
  const duplicate =
    code === "NETSDK1022" &&
    /^Duplicate '(Compile|Content|EmbeddedResource)' items .*?The duplicate items were: '([^';*?$@%]+)'\.?$/i.exec(
      message,
    );
  const reference =
    /^(?:NETSDK1073|NETSDK1080)$/.test(code) &&
    /(?:FrameworkReference|PackageReference)(?: to)? ['‘]?([\w.-]+)/i.exec(
      message,
    );
  if (
    !properties &&
    !duplicate &&
    !reference &&
    !packageName &&
    code !== "NETSDK1137"
  )
    return {};
  try {
    const stat = statSync(file);
    if (
      stat.size > 2_000_000 ||
      (started !== undefined && stat.mtimeMs > started)
    )
      return {};
    const text = readFileSync(file, "utf8");
    const doc = new DOMParser({
      onError: () => {
        throw new Error("Invalid project XML");
      },
    }).parseFromString(text, "application/xml");
    const project = doc.documentElement;
    if (project?.localName !== "Project") return {};
    const sourceLines = text.split(/\r\n|\r|\n/);
    function span(
      line: number,
      start: number,
      length: number,
    ): Partial<Diagnostic> {
      return {
        line,
        column: start + 1,
        endLine: line,
        endColumn: start + 1 + length,
        reportedSourceLine: sourceLines[line - 1],
        ...(started !== undefined &&
          stat.mtimeMs < started && { buildSourceStamp: stat.mtimeMs }),
      };
    }
    if (
      code === "NETSDK1137" &&
      project.getAttribute("Sdk") === "Microsoft.NET.Sdk.WindowsDesktop"
    ) {
      const sdk = project.getAttributeNode("Sdk");
      if (
        sdk?.lineNumber &&
        sdk.columnNumber &&
        /^(["'])Microsoft\.NET\.Sdk\.WindowsDesktop\1/.test(
          sourceLines[sdk.lineNumber - 1].slice(sdk.columnNumber - 1),
        )
      )
        return span(sdk.lineNumber, sdk.columnNumber, sdk.value.length);
      return { line: project.lineNumber, column: project.columnNumber };
    }
    const candidates = Array.from(project.getElementsByTagName("*")).filter(
      (node) => {
        const group = node.parentElement;
        if (!group || group.parentElement !== project) return false;
        if (properties)
          return (
            group.localName === "PropertyGroup" &&
            properties.includes(node.localName ?? "")
          );
        if (group.localName !== "ItemGroup") return false;
        if (packageName)
          return (
            node.localName === "PackageReference" &&
            node.getAttribute("Include")?.toLowerCase() ===
              packageName.toLowerCase()
          );
        if (reference)
          return (
            node.localName ===
              (code === "NETSDK1073"
                ? "FrameworkReference"
                : "PackageReference") &&
            node.getAttribute("Include") === reference[1]
          );
        const included = node.getAttribute("Include");
        return (
          duplicate &&
          included &&
          node.localName === duplicate[1] &&
          !node.hasAttribute("Exclude") &&
          included.replaceAll("\\", "/") === duplicate[2].replaceAll("\\", "/")
        );
      },
    );
    if (candidates.length !== 1) return {};
    const node = candidates[0];
    if (
      node.hasAttribute("Condition") ||
      node.parentElement?.hasAttribute("Condition")
    )
      return {};
    if (
      resolved &&
      resolved.parent.toLowerCase() ===
        path.basename(file, path.extname(file)).toLowerCase()
    ) {
      const version = node.getAttributeNode("Version");
      if (
        version?.lineNumber &&
        version.columnNumber &&
        version.value === resolved.requested &&
        !node.children.length &&
        !node.hasAttribute("VersionOverride")
      ) {
        const raw = sourceLines[version.lineNumber - 1].slice(
          version.columnNumber - 1,
        );
        if (
          raw.startsWith('"' + version.value + '"') ||
          raw.startsWith("'" + version.value + "'")
        )
          return span(
            version.lineNumber,
            version.columnNumber,
            version.value.length,
          );
      }
    }
    if (
      code === "NETSDK1136" &&
      node.localName === "TargetFramework" &&
      node.lineNumber &&
      node.columnNumber
    ) {
      const match =
        /^(<TargetFramework>\s*)(net\d+\.\d+)(\s*<\/TargetFramework>)/.exec(
          sourceLines[node.lineNumber - 1].slice(node.columnNumber - 1),
        );
      if (match)
        return span(
          node.lineNumber,
          node.columnNumber - 1 + match[1].length,
          match[2].length,
        );
    }
    if (duplicate) {
      const attr = node.getAttributeNode("Include");
      if (attr?.lineNumber && attr.columnNumber) {
        const line = sourceLines[attr.lineNumber - 1];
        const match = /\bInclude\s*=\s*$/.exec(
          line.slice(0, attr.columnNumber - 1),
        );
        if (match && /^["']/.test(line.slice(attr.columnNumber - 1)))
          return span(attr.lineNumber, match.index, "Include".length);
      }
    }
    return { line: node.lineNumber ?? 1, column: node.columnNumber ?? 1 };
  } catch {
    return {};
  }
}

export function dotnetProjectProblem(
  line: string,
  root: string,
  context: DotnetBuildContext = {},
): Diagnostic | undefined {
  const diagnostic =
    /^(?:\d+>)?(?:(.*?)\s*:\s*)?(error|warning) ((?:NETSDK|MSB|NU)\d{4,5}):\s*(.+)$/i.exec(
      line,
    );
  if (!diagnostic) return;
  const [, origin = "", severity, rawCode, detail] = diagnostic;
  const code = rawCode.toUpperCase();
  const suffix =
    /\s+\[((?:[^\[\]\r\n]|\[[^\[\]\r\n]*\])+?\.\w*proj)(?:::([^\]\n]+))?\]\s*$/i.exec(
      detail,
    );
  const message = suffix ? detail.slice(0, suffix.index) : detail;
  const location = /^(.*?)\((\d+)(?:,(\d+))?\)$/.exec(origin);
  const reported = workspaceFile(root, location?.[1] ?? origin);
  const file =
    reported ?? workspaceFile(root, suffix?.[1] ?? context.project) ?? "";
  const position =
    reported && location
      ? { line: +location[2], column: +(location[3] ?? 1) }
      : file
        ? projectLocation(file, code, message, context.started)
        : {};
  const notes = [
    ...(!reported && location ? [origin] : []),
    ...(suffix?.[2] ? [suffix[2]] : []),
  ];
  return {
    source: code.startsWith("NU")
      ? "NuGet"
      : code.startsWith("MSB")
        ? "MSBuild"
        : ".NET SDK",
    code,
    path: file,
    line: 1,
    column: 1,
    ...position,
    severity: severity.toLowerCase() === "error" ? "error" : "warning",
    message: code + ": " + message,
    ...(notes.length && { relatedNotes: notes }),
  };
}
