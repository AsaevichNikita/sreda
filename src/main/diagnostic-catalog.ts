import fs from "node:fs";
import path from "node:path";
import type { DiagnosticReference } from "../shared/diagnostic-help";

type Entry = Omit<DiagnosticReference, "provider" | "code">;
type Catalog = {
  version: string;
  entries: Record<string, Entry>;
  aliases?: Record<string, string>;
};
const cache = new Map<string, Catalog>();
const publishedUrls = new Set<string>();

function entryFor(
  provider: string,
  code: string,
): DiagnosticReference | undefined {
  let index = cache.get(provider);
  if (!index) {
    const directory = path.join(
      process.env.SREDA_APP_PATH ?? process.cwd(),
      "resources",
      "diagnostics",
    );
    index = JSON.parse(
      fs.readFileSync(path.join(directory, provider + ".json"), "utf8"),
    ) as Catalog;
    cache.set(provider, index);
  }
  if (index.aliases && Object.hasOwn(index.aliases, code))
    code = index.aliases[code];
  if (!Object.hasOwn(index.entries, code)) return undefined;
  const entry = index.entries[code];
  publishedUrls.add(entry.url);
  return {
    ...entry,
    provider,
    code,
    ...(provider === "spring-boot" && { providerVersion: index.version }),
  };
}

export function isCatalogUrl(url: string) {
  return publishedUrls.has(url);
}

// LSP codeDescription is server-provided. Only open known diagnostic references.
export function nativeDiagnosticUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > 1600) return;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search
  )
    return;
  const prefixes: Record<string, RegExp> = {
    "clang.llvm.org": /^\/docs\/DiagnosticsReference\.html$/,
    "clangd.llvm.org": /^\/guides\//,
    "docs.astral.sh": /^\/ruff\/rules\/[a-z0-9-]+\/?$/,
    "www.shellcheck.net": /^\/wiki\/SC\d{4}$/,
    "luals.github.io": /^\/wiki\/diagnostics\/?$/,
    "go.dev": /^\/gopls\/(?:analyzers|features\/diagnostics)\/?$/,
    "pkg.go.dev":
      /^\/(?:golang\.org\/x\/tools\/(?:internal\/typesinternal|gopls\/internal\/analysis)|internal\/types\/errors)(?:\/[a-z0-9]+)*\/?$/,
    "microsoft.github.io":
      /^\/pyright\/(?:en\/(?:latest|stable)\/)?(?:configuration|configuration\.md)\/?$/,
    "github.com":
      /^\/(?:microsoft\/pyright\/blob\/(?:main|[\w.-]+)\/docs\/configuration\.md|LuaLS\/lua-language-server\/wiki\/Diagnostics)$/,
    "learn.microsoft.com":
      /^\/(?:en-us|ru-ru)\/dotnet\/(?:csharp\/language-reference\/compiler-messages|fundamentals\/code-analysis\/(?:style|quality)-rules)\/[\w-]+\/?$/,
  };
  if (
    !Object.hasOwn(prefixes, url.hostname) ||
    !prefixes[url.hostname].test(url.pathname)
  )
    return;
  publishedUrls.add(url.href);
  return url.href;
}

export function diagnosticReference(
  source: string,
  code: unknown,
  message: string,
  file: string,
): DiagnosticReference | undefined {
  const key =
    typeof code === "string" || typeof code === "number" ? String(code) : "";
  if (source === "NuGet" && /^NU\d{4}$/.test(key)) return entryFor("nuget", key);
  if (source === "MSBuild" && /^MSB\d{4}$/.test(key)) return entryFor("msbuild", key);
  if (source === ".NET SDK" && /^NETSDK\d{4,5}$/.test(key)) return entryFor("dotnet-sdk", key);
  if (/^(?:clang|clangd)$/i.test(source)) return entryFor("clang", key);
  if (source === "clang-format") return entryFor("clang-format", key);
  if (/^clang-tidy$/i.test(source)) return entryFor("clang-tidy", key);
  if (/^(?:Java|JDTLS)$/i.test(source)) return entryFor("jdt", key);
  if (/^(?:Lua|LuaLS|Lua Diagnostics\.)$/i.test(source))
    return entryFor("luals", key);
  if (/^pyright$/i.test(source)) return entryFor("pyright", key);
  if (source === "Pydantic") return entryFor("pydantic", key);
  if (source === "Spring Boot" && key === "property-binding") {
    const bind =
      /^Failed to bind properties under '([a-z0-9.-]+)' to ([^:\n]+):?$/i.exec(
        message,
      );
    if (!bind) return;
    const entry = entryFor("spring-boot", bind[1]);
    const aliases: Record<string, string> = {
      boolean: "java.lang.Boolean",
      int: "java.lang.Integer",
      long: "java.lang.Long",
      short: "java.lang.Short",
      byte: "java.lang.Byte",
      double: "java.lang.Double",
      float: "java.lang.Float",
    };
    const expected = Object.hasOwn(aliases, bind[2])
      ? aliases[bind[2]]
      : bind[2];
    if (
      entry?.propertyType?.replaceAll("$", ".") ===
      expected.replaceAll("$", ".")
    )
      return entry;
    return;
  }
  if (/^shellcheck$/i.test(source)) return entryFor("shellcheck", key);
  if (
    /^(?:C#|Roslyn|csharp-ls|dotnet|MSBuild)$/i.test(source) ||
    /\.(?:cs|csproj|slnx?)$/i.test(file) ||
    (/\.(?:razor|cshtml)$/i.test(file) && /^(?:ASP|BL|MVC)\d{4}$/.test(key))
  ) {
    const id =
      key ||
      /^(?:error |warning )?((?:CS|CA|IDE|IL|NETSDK)\d{4,5})\s*:/i.exec(
        message,
      )?.[1];
    if (id && /^(?:ASP|BL|MVC)\d{4}$/.test(id)) return entryFor("aspnet-analyzers", id);
    if (id?.startsWith("CS")) return entryFor("roslyn", id);
    if (id?.startsWith("NETSDK")) return entryFor("dotnet-sdk", id);
    if (id?.startsWith("IL")) return entryFor("dotnet-trim", id);
    if (id && /^(?:CA|IDE)\d{4,5}$/.test(id))
      return entryFor("dotnet-analyzers", id);
  }
  if (/^ruff$/i.test(source)) return entryFor("ruff", key);
  if (/^(?:compiler|gopls)$/i.test(source) && /\.go$/i.test(file))
    return entryFor("go-types", key);
  if (/^cmake$/i.test(source) || /(?:CMakeLists\.txt|\.cmake)$/i.test(file)) {
    const id = key || /\bPolicy (CMP\d{4})\b/i.exec(message)?.[1];
    if (id) return entryFor("cmake", id);
  }
}
