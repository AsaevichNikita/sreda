import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Diagnostic } from "../shared/types";
import { diagnosticReference } from "./diagnostic-catalog";
import { isLinkSummary, linkerDiagnostic } from "./linker-diagnostics";
import { cmakeConfigureCode } from "../shared/cmake-configure";
import { findModuleIssue } from "./cmake-find-diagnostics";
import { clangBuildCode } from "./clang-build-diagnostics";
import { dotnetProjectProblem, type DotnetBuildContext } from "./dotnet-project-diagnostics";
import { javaWarningCode } from "./javac-diagnostics";
import { springBootCode, springMvcIssue } from "../shared/spring-diagnostics";
import { uvicornIssue } from "../shared/uvicorn-diagnostics";
import { fastapiStartupIssue } from "../shared/fastapi-diagnostics";

import { diagnosticHint } from "../shared/diagnostic-hints";
export { diagnosticHint } from "../shared/diagnostic-hints";
function springOrigin(report: string, root: string) {
  const match =
    /(?:\bOrigin:\s*|\bat )(class path resource|file|URL) \[([^\]\r\n]+)\] - (\d+):(\d+)/i.exec(
      report,
    );
  if (!match) return;
  const [, kind, resource, line, column] = match;
  let candidates: string[];
  if (kind.toLowerCase() === "class path resource") {
    candidates = [
      path.resolve(root, "src/main/resources", resource),
      path.resolve(root, resource),
    ];
  } else {
    let file = resource;
    if (kind.toLowerCase() === "url") {
      if (!file.startsWith("file:")) return;
      try {
        file = /^file:\//i.test(file)
          ? fileURLToPath(file)
          : decodeURIComponent(file.slice(5));
      } catch {
        return;
      }
    }
    candidates = [path.resolve(root, file)];
  }
  const local = candidates.filter((file) => {
    const relative = path.relative(root, file);
    return (
      !!relative &&
      relative !== ".." &&
      !relative.startsWith(".." + path.sep) &&
      !path.isAbsolute(relative) &&
      existsSync(file)
    );
  });
  if (local.length === 1)
    return {
      path: local[0],
      line: Math.max(1, +line),
      column: Math.max(1, +column),
    };
}
function nativeFailureReport(
  lines: string[],
  start: number,
  root: string,
): Diagnostic | undefined {
  const line = lines[start].trim();
  const spring = line === "APPLICATION FAILED TO START";
  if (
    !spring &&
    !/^FAILURE: Build (?:failed with an exception\.|completed with \d+ failures\.)$/.test(
      line,
    )
  )
    return;
  const description = spring ? "Description:" : "* What went wrong:";
  const correction = spring ? "Action:" : "* Try:";
  const why: string[] = [],
    how: string[] = [];
  let section: string[] | undefined;
  for (const raw of lines.slice(start + 1, start + 100)) {
    const part = raw.trim();
    if (part === description) section = why;
    else if (part === correction) section = how;
    else if (
      section &&
      /^\* (?:Exception is|Get more help|Where):|^BUILD FAILED\b|^\[INFO\]|^\d{4}-\d\d-\d\d[T ]|^={4,}|^at [\w.]+\(/.test(
        part,
      )
    )
      break;
    else if (section && part) section.push(part);
  }
  if (!why.length || !how.length) return;
  const explanation = why.join("\n").slice(0, 4000);
  const action = how.join("\n").slice(0, 4000);
  return {
    path: "",
    line: 1,
    column: 1,
    severity: "error",
    source: spring ? "Spring Boot" : "Gradle",
    message: why[0],
    ...(spring && {
      code: springBootCode(explanation),
      ...springOrigin(explanation + "\n" + action, root),
    }),
    nativeAdvice: { explanation, action },
  };
}
export function frameworkDiagnostic(line: string): Diagnostic | undefined {
  line = line.replace(/\x1b\[[0-9;]*m/g, "");
  const mvc = springMvcIssue(line);
  if (mvc)
    return {
      path: "",
      line: 1,
      column: 1,
      source: "Spring MVC",
      severity:
        mvc.code === "missing-path-variable" ||
        mvc.code === "unwritable-response"
          ? "error"
          : "warning",
      ...mvc,
    };
  const uvicorn = uvicornIssue(line);
  if (uvicorn) return {
    path: "", line: 1, column: 1, source: "Uvicorn",
    code: uvicorn.code, severity: uvicorn.severity, message: line.trim(),
  };
  let source: string;
  if (
    /\bhttp: (?:superfluous response\.WriteHeader call|multiple response\.WriteHeader calls)/.test(
      line,
    )
  )
    source = "net/http";
  else if (
    /(?:^|\s)org\.springframework\.beans\.factory\.NoUniqueBeanDefinitionException:/.test(
      line,
    )
  )
    source = "Spring";
  else if (
    /(?:^|\s)Microsoft\.AspNetCore\.Routing\.Matching\.AmbiguousMatchException:/.test(
      line,
    )
  )
    source = "ASP.NET Core";
  else return;
  return {
    path: "",
    line: 1,
    column: 1,
    source,
    severity: source === "net/http" ? "warning" : "error",
    message: line.trim(),
  };
}
export function parseDiagnostics(output: string, root: string, dotnetContext?: DotnetBuildContext): Diagnostic[] {
  const items: Diagnostic[] = [];
  let nativeParent: Diagnostic | undefined;
  let pythonLocation: { path: string; line: number } | undefined;
  let projectFrame: typeof pythonLocation;
  let projectSourceLine: string | undefined;
  const plain = output.replace(/\x1b\[[0-9;]*m/g, "");
  const lines = plain.split(/\r?\n/);
  const bootVersion = /:: Spring Boot ::\s*\(v([^()\s]+)\)/.exec(plain)?.[1];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim().replace(/^\[ERROR\]\s*/, "");
    // CMake prints trace calls alongside stderr diagnostics. Arguments to a
    // traced command can contain compiler names or diagnostic text.
    if ((line.includes("):  ") && /^.+\(\d+\): {2}[A-Za-z_]\w*\(/.test(line)) ||
        (line.startsWith('{"args":[') && /,"cmd":"[^"]+","file":".+","frame":\d+,/.test(line))) {
      nativeParent = undefined;
      continue;
    }
    const link = linkerDiagnostic(lines, index, root);
    if (link) {
      const previous = items.at(-1);
      if (previous && index > 0 && lines[index-1].trim() === previous.message && isLinkSummary(previous,link.diagnostic))
        (previous.relatedNotes ??= []).push(link.diagnostic.message);
      else items.push(link.diagnostic);
      nativeParent = undefined;
      index = link.end;
      continue;
    }
    if (/\b(?:NETSDK|MSB|NU)\d{4,5}:/i.test(line)) {
      const projectProblem = dotnetProjectProblem(line, root, dotnetContext);
      if (projectProblem) {
        if (projectProblem.source === "NuGet") {
          const previous = items.at(-1);
          const detail = /\b(?:error|warning) NU\d{4}:[ \t]{2,}(\S.*)$/i.exec(line)?.[1];
          if (detail && previous && previous.code === projectProblem.code &&
              previous.severity === projectProblem.severity && previous.path === projectProblem.path &&
              lines[index - 1]?.includes(projectProblem.code + ":")) {
            (previous.relatedNotes ??= []).push(detail);
            continue;
          }
        }
        items.push(projectProblem);
        nativeParent = undefined;
        continue;
      }
    }
    const report = nativeFailureReport(lines, index, root);
    if (report) items.push(report);
    if (
      /java\.lang\.IllegalStateException: Ambiguous mapping\. Cannot map '.+' method/.test(
        line,
      )
    ) {
      const next = lines.slice(index + 1, index + 12);
      if (
        next.some((value) =>
          /^\s*at org\.springframework\.web\.servlet\.handler\.AbstractHandlerMethodMapping\b/.test(
            value,
          ),
        )
      ) {
        items.push({
          path: "",
          line: 1,
          column: 1,
          source: "Spring MVC",
          severity: "error",
          code: "ambiguous-mapping",
          message: line.slice(line.indexOf("Ambiguous mapping.")),
          relatedNotes: next
            .slice(0, 3)
            .map((value) => value.trim())
            .filter((value) => value && !value.startsWith("at ")),
        });
      }
    }
    const python = /^\s*File "([^"]+)", line (\d+)/.exec(line);
    if (/^Traceback \(most recent call last\):/.test(line)) {
      pythonLocation = undefined;
      projectFrame = undefined;
      projectSourceLine = undefined;
    }
    if (python && !/^<[^>]+>$/.test(python[1])) {
      pythonLocation = {
        path: path.resolve(root, python[1]),
        line: +python[2],
      };
      const relative = path.relative(root, pythonLocation.path);
      if (
        !relative.startsWith(".." + path.sep) &&
        !path.isAbsolute(relative) &&
        !/(?:^|[\\/])(?:site-packages|\.venv)(?:[\\/]|$)/i.test(relative)
      ) {
        projectFrame = pythonLocation;
        const excerpt = lines[index + 1];
        projectSourceLine = /^\s{4}\S/.test(excerpt ?? "") ? excerpt.trim() : undefined;
      }
    }
    const gcc = line.match(
      /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning|note):\s*(.+)$/,
    );
    const msvc = line.match(
      /^(.+?)\((\d+)(?:,(\d+))?\)\s*:\s*(fatal error|error|warning|note)\b\s*(?:([a-z]+\d+)\b\s*)?:?\s*(.+)$/i,
    );
    const cmake = line.match(
      /^CMake (Error|Warning|Deprecation (?:Warning|Error))(?: \((?:dev|author|policy)\))?(?: at (.+?):(\d+)(?:\s+\([^)]*\))?:| in (.+):$|:)/,
    );
    const dotnet = line.match(
      /^(?:(.+?)\s+:\s*)?(error|warning) ((?:CS|CA|IDE|IL|NETSDK)\d{4,5}):\s*(.+)$/i,
    );
    const go = line.match(/^(.+\.go):(\d+):(\d+):\s*(.+)$/);
    const maven = lines[index]
      .trim()
      .match(/^(?:\[(ERROR|WARNING)\]\s*)?(.+\.java):\[(\d+),(\d+)\]\s*(.+)$/);
    const make = /^(.+?):(\d+):\s*(\*\*\* missing separator\b.*)$/i.exec(line);
    // Source excerpts and carets belong to the current compiler diagnostic. A
    // build step, summary, or an unrelated message terminates the note chain.
    if (
      !gcc &&
      !msvc &&
      !/^(?:[ \t]+[^\r\n]*|\d+\s*\|.*|[\^~]+)$/.test(lines[index])
    )
      nativeParent = undefined;
    if ((gcc && /\.java$/i.test(gcc[1])) || maven) {
      let file = maven ? maven[2] : gcc![1];
      // Maven Compiler Plugin reports the path component of a file URI on Windows.
      if (maven && process.platform === "win32" && /^\/[A-Za-z]:\//.test(file))
        file = file.slice(1);
      const message = maven ? maven[5] : gcc![5];
      const severity = maven ? (maven[1] ?? "error").toLowerCase() : gcc![4];
      const caret =
        !maven && /^[\t ]*\^[\t ]*$/.test(lines[index + 2] ?? "")
          ? lines[index + 2].indexOf("^") + 1
          : undefined;
      const details: string[] = [];
      let next = index + (caret ? 3 : 1);
      while (next < lines.length && details.length < 8) {
        const detail =
          /^\s*(?:\[(?:ERROR|WARNING)\]\s*)?((?:symbol|location|required|found|reason):\s*\S.*)$/.exec(
            lines[next],
          );
        if (!detail) break;
        details.push(detail[1]);
        next++;
      }
      const code =
        severity === "warning" ? javaWarningCode(message, !!maven) : undefined;
      items.push({
        path: path.resolve(root, file),
        line: Number(maven ? maven[3] : gcc![2]),
        column: maven ? Number(maven[4]) : Number(gcc![3] ?? caret ?? 1),
        severity:
          severity === "warning"
            ? "warning"
            : severity === "note"
              ? "info"
              : "error",
        source: maven && !code ? "Java" : "javac",
        code,
        message,
        hint: diagnosticHint(message),
        ...(details.length && { relatedNotes: details }),
      });
      if (next > index + 1) index = next - 1;
      nativeParent = undefined;
    } else if (gcc || msvc) {
      const match = (gcc ?? msvc)!;
      const kind = match[4].toLowerCase();
      const message = gcc
        ? match[5]
        : [match[5], match[6]].filter(Boolean).join(": ");
      const isNative =
        /\.(?:[cChH]|cc|cpp|cxx|c\+\+|hh|hpp|hxx|inl|ipp|inc)$/i.test(match[1]) ||
        /[\\/]include[\\/]c\+\+[\\/](?:v\d+|\d+(?:\.\d+)*)[\\/](?:\w+[\\/])*\w+$/.test(match[1]);
      const warning =
        gcc &&
        isNative &&
        /\[(?:-Werror,)?-W(?:error=)?([A-Za-z0-9_+#=-]+)\]\s*$/.exec(message);
      const tidy =
        gcc &&
        isNative &&
        /\[([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\]\s*$/.exec(message);
      const rule =
        tidy && diagnosticReference("clang-tidy", tidy[1], message, match[1]);
      let sourceIndex = index + 1;
      // For an ambiguous base Clang prints each inheritance path before the source line.
      while (isNative && /^\s+(?:struct|class) .+ -> .+/.test(lines[sourceIndex] ?? "")) sourceIndex++;
      const excerpt = isNative && /^\s*(\d+)\s*\| ?(.*)$/.exec(lines[sourceIndex] ?? "");
      const semanticCode = gcc && isNative && !rule && kind !== "note" ?
        clangBuildCode(message,warning ? "-W"+warning[1] : undefined,excerpt ? excerpt[2] : undefined) : undefined;
      const item: Diagnostic = {
        path: path.resolve(root, match[1]),
        line: +match[2],
        column: +(match[3] || 1),
        severity: kind.includes("error")
          ? "error"
          : kind === "warning"
            ? "warning"
            : "info",
        message,
        ...(warning && { source: "C/C++", code: "-W" + warning[1] }),
        ...(rule && { source: "clang-tidy", code: rule.code, reference: rule }),
        ...(semanticCode && {source:"C/C++",code:semanticCode,reference:diagnosticReference("clang",semanticCode,message,match[1])}),
        ...(excerpt && Number(excerpt[1]) === Number(match[2]) && {reportedSourceLine:excerpt[2]}),
        ...(msvc?.[5] && { code: msvc[5] }),
        hint: diagnosticHint(message),
      };
      if (kind === "note") {
        if (nativeParent) {
          const note = match[1] +
              ":" +
              match[2] +
              (match[3] ? ":" + match[3] : "") +
              " — " +
              message;
          (nativeParent.relatedNotes ??= []).push(note);
          const relative = path.relative(root,item.path);
          if (relative && relative !== ".." && !relative.startsWith(".."+path.sep) && !path.isAbsolute(relative)) {
            (nativeParent.relatedLocations ??= []).push({path:item.path,relativePath:relative.split(path.sep).join("/"),
              line:item.line,column:item.column,message:note});
            if (gcc && nativeParent.severity === "error" && (/^in instantiation of .+ requested here$/.test(message) ||
                /^while substituting (?:deduced|explicitly-specified) template arguments into (?:function|class|alias) template '/.test(message))) {
              const origin = path.relative(root,nativeParent.path);
              if (origin === ".." || origin.startsWith(".."+path.sep) || path.isAbsolute(origin)) {
                // Keep the library location for investigation. The actionable location is the first
                // project frame where Clang instantiated the failing template.
                nativeParent.relatedNotes.unshift(nativeParent.path+":"+nativeParent.line+":"+nativeParent.column+" — "+nativeParent.message);
                nativeParent.path = item.path;
                nativeParent.line = item.line;
                nativeParent.column = item.column;
                nativeParent.instantiationByteColumn = item.column;
                nativeParent.reportedSourceLine = item.reportedSourceLine;
              }
            }
          }
        }
      } else nativeParent = isNative ? item : undefined;
      items.push(item);
    } else if (make) {
      items.push({
        path: path.resolve(root, make[1]),
        line: Number(make[2]),
        column: 1,
        severity: "error",
        source: "Make",
        message: make[3],
      });
    } else if (/^panic: assignment to entry in nil map\b/.test(line)) {
      const frame = lines
        .slice(index + 1, index + 12)
        .map((s) => /^\s*(.+\.go):(\d+)(?:\s|$)/.exec(s))
        .find(Boolean);
      items.push({
        path: frame ? path.resolve(root, frame[1]) : "",
        line: frame ? Number(frame[2]) : 1,
        column: 1,
        severity: "error",
        source: "Go",
        message: line,
      });
    } else if (dotnet) {
      items.push({
        path:
          dotnet[1] && /\.(csproj|cs|slnx?)$/i.test(dotnet[1])
            ? path.resolve(root, dotnet[1])
            : "",
        line: 1,
        column: 1,
        severity: dotnet[2].toLowerCase() === "error" ? "error" : "warning",
        source: "dotnet",
        code: dotnet[3],
        message: dotnet[4],
      });
    } else if (go) {
      const match = go;
      items.push({
        path: path.resolve(root, match[1]),
        line: +match[2],
        column: +match[3],
        severity: "error",
        message: match[4],
        hint: diagnosticHint(match[4]),
      });
    } else if (/^(?:pydantic(?:_core)?\.[\w.]*\.)ValidationError:/.test(line)) {
      let details = 0;
      for (let i = index + 1; i < lines.length; i++) {
        if (
          !lines[i].trim() ||
          /^Traceback |^\S.*(?:Error|Exception):/.test(lines[i])
        )
          break;
        const fieldError = /^\s+(.+?)\s+\[type=([a-z0-9_]+)(?:,|\])/.exec(
          lines[i],
        );
        if (!fieldError) continue;
        const field = i > index + 1 ? lines[i - 1].trim() : "";
        items.push({
          path: "",
          line: 1,
          ...(projectFrame ?? pythonLocation),
          column: 1,
          source: "Pydantic",
          code: fieldError[2],
          severity: "error",
          message: (field ? field + " — " : "") + fieldError[1],
        });
        details++;
      }
      if (!details)
        items.push({
          path: "",
          line: 1,
          ...(projectFrame ?? pythonLocation),
          column: 1,
          severity: "error",
          source: "Pydantic",
          message: line,
        });
    } else if (/^pydantic\.errors\.Pydantic\w+:/.test(line)) {
      const link = lines
        .slice(index + 1, index + 9)
        .map((s) =>
          /^For further information visit https:\/\/errors\.pydantic\.dev\/\d+\.\d+\/u\/([a-z0-9-]+)(?=$|\.\s|\.$)/.exec(
            s.trim(),
          ),
        )
        .find(Boolean);
      items.push({
        path: "",
        line: 1,
        ...(projectFrame ?? pythonLocation),
        column: 1,
        source: "Pydantic",
        code: link?.[1],
        severity: "error",
        message: line,
      });
    } else if (
      /^(?:[\w.]*\.)?\w*(?:Error|Exception):/.test(line) &&
      pythonLocation
    ) {
      const fastapi = fastapiStartupIssue(line, pythonLocation.path);
      items.push({
        ...(projectFrame ?? pythonLocation),
        column: 1,
        severity: "error",
        message: line,
        ...(fastapi && { source: "FastAPI", code: fastapi.code, reportedSourceLine: projectSourceLine }),
        hint: diagnosticHint(line),
      });
    } else if (cmake) {
      const details = [line];
      while (index + 1 < lines.length && details.length < 80) {
        const next = lines[index + 1];
        if (/^\s+\S/.test(next)) details.push(lines[++index].trim());
        else if (!next.trim() && /^\s+\S/.test(lines[index + 2] ?? "")) {
          details.push("");
          index++;
        } else break;
      }
      const message = details.join("\n");
      const policy = /\bPolicy (CMP\d{4})\b/i.exec(message)?.[1] ??
        (/\(list\):\nlist index: [^\n]+ is not a valid index\b/.test(message) ? "CMP0121" : undefined);
      const configureCode = cmakeConfigureCode(line, details.slice(1).join(" "));
      const stack: string[] = [];
      if (/^Call Stack \(most recent call first\):\s*$/.test(lines[index+1] ?? "")) {
        index++;
        while (index + 1 < lines.length && /^\s+.+:\d+ \([\w]+\)\s*$/.test(lines[index+1])) {
          stack.push(lines[++index]);
        }
      }
      const helper = cmake[2] && findModuleIssue(cmake[2],message,stack,root);
      items.push({
        path: cmake[2] || cmake[4] ? path.resolve(root, cmake[2] || cmake[4]) : "",
        line: Number(cmake[3] ?? 1),
        column: 1,
        severity: cmake[1].endsWith("Error") ? "error" : "warning",
        source: "CMake",
        code: configureCode ?? policy,
        ...helper,
        ...(configureCode && policy && {reference:diagnosticReference("CMake",policy,message,"")}),
        message: stack.length ? [message,"Call Stack (most recent call first):",...stack].join("\n") : message,
      });
    } else if (/^Unhandled exception\. System\.\w+Exception\b/.test(line)) {
      items.push({
        path: "",
        line: 1,
        column: 1,
        severity: "error",
        source: "dotnet",
        message: line,
      });
    } else if (
      /undefined reference|undefined symbol|LNK\d+|multiple definition|duplicate symbol|CMAKE_.*COMPILER/.test(
        line,
      )
    ) {
      items.push({
        path: "",
        line: 1,
        column: 1,
        severity: "error",
        message: line,
        hint: diagnosticHint(line),
      });
    } else {
      const framework = frameworkDiagnostic(line);
      if (framework) items.push(framework);
    }
  }
  const seen = new Set<string>();
  return items
    .filter((item) => {
      const key = JSON.stringify(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => {
      const reference =
        item.reference ??
        diagnosticReference(
          item.source ?? "",
          item.code,
          item.message,
          item.path,
        );
      if (
        reference?.provider === "spring-boot" &&
        bootVersion &&
        bootVersion !== reference.providerVersion
      )
        return item;
      return reference ? { ...item, reference } : item;
    });
}
