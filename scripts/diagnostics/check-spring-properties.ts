import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execute } from "../../src/main/process";
import { parseDiagnostics } from "../../src/main/diagnostics";
import {
  diagnosticHelp,
  type DiagnosticReference,
} from "../../src/shared/diagnostic-help";
import { springRuntime } from "./spring-runtime";
import { springPropertyFix } from "../../src/shared/spring-property-fix";
import { pathToFileURL } from "node:url";

const runtime = await springRuntime(true);
const catalogFile = await fs.readFile("resources/diagnostics/spring-boot.json");
const catalog: {
  version: string;
  entries: Record<string, DiagnosticReference>;
  artifacts: Record<string, string>;
  bindingGroups: Record<string, string>;
} = JSON.parse(catalogFile.toString());
assert.equal(runtime.version, catalog.version);
const sha = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");
const jarPaths = new Map(
  runtime.jars.map((file) => [path.basename(file), file]),
);
for (const [name, expected] of Object.entries(catalog.artifacts)) {
  const file = jarPaths.get(name);
  assert(file, "Missing " + name);
  assert.equal(sha(await fs.readFile(file)), expected, name);
}
const dir = runtime.root;
const libraries = runtime.jars
  .map((file) => path.relative(dir, file))
  .join(path.delimiter);
const classpath = "." + path.delimiter + libraries;
// An extended Maven classpath can exceed the Windows process argument limit.
async function javaCommand(binary: string, args: string[]) {
  const file = path.join(dir, "java-arguments.txt");
  await fs.writeFile(
    file,
    args
      .map((s) => '"' + s.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"')
      .join("\n"),
  );
  return execute(binary, ["@" + file], dir, { env: runtime.env });
}
const compile = await javaCommand(runtime.javac, [
  "-d",
  ".",
  "-encoding",
  "UTF-8",
  "-cp",
  libraries,
  path.relative(
    dir,
    path.resolve("scripts/diagnostics/SpringPropertyProbe.java"),
  ),
]);
assert.equal(compile.code, 0, compile.stderr);
const verified: Record<
    string,
    {
      before: string;
      after: string;
      url: string;
      owner: string;
      type: string;
      defaultFix?: string;
    }
  > = {},
  skipped: Record<string, string> = {};
const prefixes = Object.keys(catalog.bindingGroups).sort(
  (a, b) => b.length - a.length,
);
const lines = Object.entries(catalog.entries).flatMap(([key, entry]) => {
  const type = entry.propertyType;
  const prefix = prefixes.find((group) => key.startsWith(group + "."));
  if (!prefix || !type || !/^[\w.$]+$/.test(type)) return [];
  return [
    [
      key,
      prefix,
      catalog.bindingGroups[prefix],
      type,
      entry.propertyDefault ?? "",
    ].join("\t"),
  ];
});
for (let from = 0; from < lines.length; from += 32) {
  const batch = lines.slice(from, from + 32);
  const manifest = path.join(dir, "batch-" + from + ".tsv");
  await fs.writeFile(manifest, batch.join("\n") + "\n");
  const result = await javaCommand(runtime.java, [
    "-Dfile.encoding=UTF-8",
    "-cp",
    classpath,
    "SpringPropertyProbe",
    path.basename(manifest),
    ".",
  ]);
  await fs.writeFile(
    path.join(dir, "batch-" + from + ".log"),
    result.stdout + "\n" + result.stderr,
  );
  assert.equal(result.code, 0, result.stderr.slice(-2000));
  const sections = new Map<
    string,
    { raw: string; value: string; status: string }
  >();
  for (const m of result.stdout.matchAll(
    /^@SREDA_BEGIN\t([^\t\r\n]+)\t(bad|good|default)\t([^\r\n]+)\r?\n([\s\S]*?)^@SREDA_END\t\1\t\2\t(\w+)\r?$/gm,
  )) {
    sections.set(m[1] + "/" + m[2], { raw: m[4], value: m[3], status: m[5] });
  }
  for (const line of batch) {
    const [key, , owner, type] = line.split("\t");
    const before = sections.get(key + "/bad"),
      after = sections.get(key + "/good");
    if (!before || !after) {
      skipped[key] = "Unsupported type or owner";
      continue;
    }
    const issue = parseDiagnostics(before.raw, dir).find(
      (d) =>
        d.reference?.provider === "spring-boot" && d.reference.code === key,
    );
    const help = issue && diagnosticHelp(issue);
    if (
      before.status !== "failed" ||
      after.status !== "bound" ||
      issue?.path !== path.join(dir, key, "application.properties") ||
      issue.line !== 1 ||
      !help?.matched ||
      help.id !== "spring-boot/" + key ||
      help.documentation !== catalog.entries[key].url ||
      parseDiagnostics(after.raw, dir).some((d) => d.severity === "error")
    ) {
      skipped[key] = [
        before.status,
        after.status,
        issue?.reference?.code ?? "missing IDE guidance",
      ].join(" / ");
      continue;
    }
    verified[key] = {
      owner,
      type,
      before: sha(key + "=" + before.value),
      after: sha(key + "=" + after.value),
      url: help.documentation,
    };
    const original = key + "=" + before.value + "\n",
      uri = pathToFileURL(issue.path).href;
    const edit = springPropertyFix(issue, original, uri)?.edit.changes[uri][0];
    if (edit) {
      const applied =
        original.slice(0, edit.range.start.character) +
        edit.newText +
        original.slice(edit.range.end.character);
      const fixed =
        after.value === edit.newText ? after : sections.get(key + "/default");
      if (
        fixed?.status === "bound" &&
        applied === key + "=" + fixed.value + "\n" &&
        !parseDiagnostics(fixed.raw, dir).some((d) => d.severity === "error")
      ) {
        verified[key].defaultFix = sha(applied);
      }
    }
  }
  console.log(
    from + batch.length,
    "of",
    lines.length,
    "properties tested,",
    Object.keys(verified).length,
    "confirmed",
  );
}
await fs.writeFile(
  path.join(runtime.audit, "spring-properties.json"),
  JSON.stringify(
    {
      version: runtime.version,
      catalogSha256: sha(catalogFile),
      verified,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
console.log("Run directory", dir);
