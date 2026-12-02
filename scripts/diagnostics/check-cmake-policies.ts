import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execute } from "../../src/main/process";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { cmakeIndexFix } from "../../src/shared/cmake-policies";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import type { Diagnostic } from "../../src/shared/types";

const hash = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");
const files = [
  "scripts/diagnostics/check-cmake-policies.ts",
  "src/main/diagnostics.ts",
  "src/main/project.ts",
  "src/main/diagnostic-catalog.ts",
  "src/shared/diagnostic-help.ts",
  "src/shared/cmake-policies.ts",
  "resources/diagnostics/cmake.json",
];
const fingerprints = async () =>
  Object.fromEntries(
    await Promise.all(
      files.map(async (name) => [name, hash(await fs.readFile(name))]),
    ),
  );
const inputs = await fingerprints();
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const output = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(output, { recursive: true });
const base = await fs.mkdtemp(path.join(output, "cmake-policies-"));
const version = (
  await execute(await tools.require("cmake"), ["--version"], base)
).stdout.split(/\r?\n/)[0];
assert.equal(version, "cmake version 4.5.1");
const cases: Record<string, [string, string]> = {
  CMP0081: [
    'add_executable(app main.c)\nset_target_properties(app PROPERTIES LINK_DIRECTORIES "./lib")',
    'add_executable(app main.c)\nset_target_properties(app PROPERTIES LINK_DIRECTORIES "${CMAKE_CURRENT_SOURCE_DIR}/lib")',
  ],
  CMP0111: [
    'add_executable(helper IMPORTED)\nfile(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/helper.txt" CONTENT "$<TARGET_FILE:helper>")',
    'add_executable(helper IMPORTED)\nset_target_properties(helper PROPERTIES IMPORTED_LOCATION "${CMAKE_COMMAND}")\nfile(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/helper.txt" CONTENT "$<TARGET_FILE:helper>")',
  ],
  CMP0115: ["add_executable(app main)", "add_executable(app main.c)"],
  CMP0121: [
    'set(items zero one two)\nlist(GET items "2typo" selected) # выбор\nif(NOT selected STREQUAL "two")\n message(FATAL_ERROR "wrong item")\nendif()',
    'set(items zero one two)\nlist(GET items "2" selected) # выбор\nif(NOT selected STREQUAL "two")\n message(FATAL_ERROR "wrong item")\nendif()',
  ],
  CMP0153: [
    'exec_program("${CMAKE_COMMAND}" ARGS "-E echo ready" OUTPUT_VARIABLE result)',
    'execute_process(COMMAND "${CMAKE_COMMAND}" -E echo ready OUTPUT_VARIABLE result OUTPUT_STRIP_TRAILING_WHITESPACE)\nif(NOT result STREQUAL "ready")\n message(FATAL_ERROR "missing output")\nendif()',
  ],
  CMP0160: [
    'add_executable(app main.c)\nset_property(TARGET app PROPERTY BINARY_DIR "bin")',
    'add_executable(app main.c)\nget_target_property(dir app BINARY_DIR)\nif(NOT dir STREQUAL CMAKE_CURRENT_BINARY_DIR)\n message(FATAL_ERROR "wrong build directory")\nendif()',
  ],
  CMP0171: [
    "add_custom_target(codegen)",
    "add_custom_target(generate_sources)",
  ],
  CMP0177: [
    'install(FILES main.c DESTINATION "tmp/../src")',
    'install(FILES main.c DESTINATION "src")',
  ],
};
const verified: Record<
  string,
  { before: string; after: string; url: string; severity: string }
> = {};
async function check(code: string, pair: [string, string], minimum: string) {
  const root = await fs.mkdtemp(path.join(base, code + "-"));
  const file = path.join(root, "CMakeLists.txt");
  const text = pair.map(
    (body) =>
      "cmake_minimum_required(VERSION " +
      minimum +
      ")\nproject(example LANGUAGES C)\n" +
      body +
      "\n",
  );
  await fs.writeFile(
    path.join(root, "main.c"),
    "int main(void) { return 0; }\n",
  );
  await fs.writeFile(file, text[0]);
  let diagnostics: Diagnostic[] = [];
  const project = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (event) => {
      if (event.type === "diagnostics") diagnostics = event.items;
    },
  );
  const failure = await project.configure().then(
    () => false,
    () => true,
  );
  const issue = diagnostics.find(
    (item) =>
      item.source === "CMake" && item.path === file && item.code === code,
  );
  assert.ok(
    issue,
    code + " missing from Problems: " + JSON.stringify(diagnostics),
  );
  const severity = minimum === "4.5" ? "error" : "warning";
  assert.equal(issue.severity, severity);
  assert.equal(failure, severity === "error");
  const help = diagnosticHelp(issue);
  assert.ok(
    help?.matched &&
      help.explanation &&
      diagnosticHelp(issue, "en")?.explanation,
  );
  assert.equal(
    help.documentation,
    "https://cmake.org/cmake/help/v4.5/policy/" + code + ".html",
  );
  if (code === "CMP0121") {
    if (severity === "warning") {
      const build = await project.build();
      assert.equal(build.code, 0);
      assert.equal(build.diagnostics.filter(item => item.code === code).length, 1);
    }
    const lines = text[0].split("\n");
    const row = issue.line - 1;
    const action = cmakeIndexFix(issue, lines[row], "file:///CMakeLists.txt");
    assert.ok(action);
    const edit = action.edit.changes["file:///CMakeLists.txt"][0];
    lines[row] =
      lines[row].slice(0, edit.range.start.character) +
      edit.newText +
      lines[row].slice(edit.range.end.character);
    assert.equal(lines.join("\n"), text[1]);
  }
  await fs.writeFile(file, text[1]);
  await project.configure();
  assert.ok(
    diagnostics.every(
      (item) => item.code !== code && item.severity !== "error",
    ),
  );
  assert.equal((await project.build()).code, 0);
  assert.ok(
    diagnostics.every(
      (item) => item.code !== code && item.severity !== "error",
    ),
  );
  console.log(code, severity, "configure and corrected build OK");
  return {
    before: hash(text[0]),
    after: hash(text[1]),
    url: help.documentation,
    severity,
  };
}
for (const [code, pair] of Object.entries(cases))
  verified[code] = await check(code, pair, "3.10");
const currentIndex = await check("CMP0121", cases.CMP0121, "4.5");
assert.deepEqual(await fingerprints(), inputs);
await fs.writeFile(
  path.join(output, "cmake-policies.json"),
  JSON.stringify({ version, inputs, verified, currentIndex }, null, 2) + "\n",
);
