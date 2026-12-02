import fs from "node:fs/promises";
import path from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import type { Diagnostic } from "../shared/types";
import {
  junitAssertion,
  junitEngineFailure,
} from "../shared/junit-diagnostics";
import { JavaTestSources } from "./java-test-source";
import { discoverSources } from "./source-project";
import { within } from "./workspace";

type Builder = "gradle" | "maven";
type Report = { module: string; stamp: string };

async function reportFiles(
  root: string,
  modules: Set<string>,
  builder: Builder,
) {
  const reports = new Map<string, Report>();
  for (const module of modules) {
    const parent = path.join(
      module,
      builder === "maven" ? "target/surefire-reports" : "build/test-results",
    );
    const base = await within(root, parent).catch(() => undefined);
    if (!base) continue;
    const dirs =
      builder === "maven"
        ? [base]
        : (await fs.readdir(base, { withFileTypes: true }).catch(() => []))
            .filter((e) => e.isDirectory())
            .map((e) => path.join(base, e.name));
    for (const dir of dirs) {
      for (const entry of await fs
        .readdir(dir, { withFileTypes: true })
        .catch(() => [])) {
        if (!entry.isFile() || !/^TEST-.+\.xml$/i.test(entry.name)) continue;
        const file = path.join(dir, entry.name);
        const stat = await fs
          .stat(file, { bigint: true })
          .catch(() => undefined);
        if (stat && stat.size <= 32n * 1024n * 1024n)
          reports.set(file, {
            module,
            stamp: [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/"),
          });
      }
    }
  }
  return reports;
}

async function discoveryIssues(
  log: string,
  sources: JavaTestSources,
  module: string,
) {
  const result: Diagnostic[] = [];
  const header =
    /TestEngine with ID 'junit-jupiter' encountered (?:a critical issue|\d+ critical issues?) during test discovery:/;
  let active = false;
  let pending = "";
  for (const original of log.split(/\r?\n/)) {
    const line = original.replace(/^\s*\[ERROR\]\s?/, "").trim();
    if (header.test(line)) {
      active = true;
      pending = "";
      continue;
    }
    if (!active || !line) continue;
    const entry = /^\(\d+\)\s+\[ERROR\]\s+(.+)$/.exec(line);
    if (entry) {
      pending = entry[1];
      continue;
    }
    const owner =
      /^Source: MethodSource \[className = '([^']+)', methodName = '([^']+)'/.exec(
        line,
      );
    if (owner && pending) {
      const code = junitEngineFailure(
        "org.junit.platform.commons.JUnitException",
        pending,
        "",
        { jupiter: true },
      );
      if (code) {
        const location = await sources.locate(module, owner[1], owner[2], "");
        result.push({
          path: location.path,
          line: location.line,
          column: location.column,
          source: "JUnit Jupiter",
          code,
          severity: "error",
          message: owner[1] + "." + owner[2] + " — " + pending,
        });
      }
      pending = "";
    } else if (!line.startsWith("at ")) {
      active = false;
      pending = "";
    }
  }
  return result;
}

export async function parseJavaTestReport(
  xml: string,
  sources: JavaTestSources,
  module: string,
): Promise<Diagnostic[]> {
  if (/<!DOCTYPE/i.test(xml)) return [];
  const document = new DOMParser({
    onError: (level, message) => {
      if (level !== "warning") throw new Error(message);
    },
  }).parseFromString(xml, "application/xml");
  if (
    !["testsuite", "testsuites"].includes(
      document.documentElement?.tagName ?? "",
    )
  )
    return [];
  const result: Diagnostic[] = [];
  for (const testcase of Array.from(
    document.getElementsByTagName("testcase"),
  )) {
    if (testcase.parentNode?.nodeName !== "testsuite") continue;
    const owner = testcase.getAttribute("classname") ?? "";
    const test = testcase.getAttribute("name") ?? "";
    const name = [owner, test].filter(Boolean).join(".");
    for (const node of Array.from(testcase.childNodes)) {
      if (node.nodeType !== 1 || !["failure", "error"].includes(node.nodeName))
        continue;
      const failure = node as import("@xmldom/xmldom").Element;
      const trace = failure.textContent ?? "";
      const type = failure.getAttribute("type") ?? "";
      const raw =
        failure.getAttribute("message") || trace.split(/\r?\n/, 1)[0] || type;
      const body =
        type && raw.startsWith(type + ": ") ? raw.slice(type.length + 2) : raw;
      const discovery = await discoveryIssues(trace, sources, module);
      if (discovery.length) {
        result.push(...discovery);
        continue;
      }
      const primary = trace.split(/^\s*(?:Suppressed|Caused by):/m, 1)[0];
      const method =
        /^org\.opentest4j\.(?:AssertionFailedError|MultipleFailuresError)$/.test(
          type,
        )
          ? /^\s*at (?:[^/\s]+\/)?org\.junit\.jupiter\.api\.Assertions\.(\w+)\(/m.exec(
              primary,
            )?.[1]
          : undefined;
      const lifecycle =
        /^@(?:BeforeAll|AfterAll) method '[^']+\.([\w$]+)\(/.exec(body)?.[1];
      const classFailure =
        /^Class \[.+\] must declare a single constructor/.test(body);
      const location = await sources.locate(
        module,
        owner,
        lifecycle ?? test,
        primary,
        !classFailure && /^org\.junit\./.test(type),
      );
      const evidence = await sources.evidence(location, method);
      const code =
        (method && junitAssertion(method, body)) ||
        junitEngineFailure(type, body, primary, evidence);
      const range =
        code === "repetition-count"
          ? await sources.repetitionRange(location)
          : evidence.testSourceLine !== undefined
            ? {
                testSourceLine: evidence.testSourceLine,
                column: evidence.column!,
                endColumn: evidence.endColumn,
              }
            : {};
      result.push({
        path: location.path,
        line: location.line,
        column: location.column,
        ...range,
        source: code ? "JUnit Jupiter" : "Java test",
        code,
        severity: "error",
        message: [name, body.slice(0, 4000)].filter(Boolean).join(" — "),
        relatedNotes: type ? [type] : undefined,
      });
    }
  }
  return result;
}

export async function watchJavaTestReports(root: string, builder: Builder) {
  const manifests = /^(?:pom\.xml|(?:settings|build)\.gradle(?:\.kts)?)$/i;
  const inputs = await discoverSources(
    root,
    /^(?:pom\.xml|(?:settings|build)\.gradle(?:\.kts)?|.+\.(?:java|kt|groovy))$/i,
  ).catch(() => []);
  const modules = new Set([
    root,
    ...inputs
      .filter((file) => manifests.test(path.basename(file)))
      .map((file) => path.dirname(file)),
  ]);
  const sources = inputs.filter((file) => !manifests.test(path.basename(file)));
  for (const source of sources) {
    const relative = path.relative(root, source).split(path.sep);
    const src = relative.lastIndexOf("src");
    if (src >= 0 && relative[src + 1] === "test")
      modules.add(path.join(root, ...relative.slice(0, src)));
  }
  const before = await reportFiles(root, modules, builder);
  const lookup = await JavaTestSources.capture(root, sources);
  return async (log: string) => {
    const issues = await discoveryIssues(log, lookup, root);
    for (const [file, report] of await reportFiles(root, modules, builder)) {
      if (before.get(file)?.stamp === report.stamp) continue;
      // Reports may disappear or be truncated on an interrupted build. Other
      // suites can still have complete diagnostics.
      try {
        const safe = await within(root, file);
        issues.push(
          ...(await parseJavaTestReport(
            await fs.readFile(safe, "utf8"),
            lookup,
            report.module,
          )),
        );
      } catch {
        continue;
      }
    }
    return [
      ...new Map(
        issues.map((issue) => [
          JSON.stringify([issue.path, issue.line, issue.code, issue.message]),
          issue,
        ]),
      ).values(),
    ];
  };
}
