import path from "node:path";
import fs from "node:fs/promises";
import { ToolRegistry } from "../../src/main/tools";
import { execute } from "../../src/main/process";
import { gradleCommand } from "../../src/main/gradle";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";

const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const dir = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(dir, { recursive: true });
const root = await fs.mkdtemp(path.join(dir, "builds-"));
const env = await tools.environment();
const verified: Record<string, string[]> = {},
  skipped: Record<string, string[]> = {};
async function pair(
  scope: string,
  id: string,
  file: string,
  before: string,
  after: string,
  command: string,
  args: string[],
  options: { warning?: boolean; directory?: string } = {},
) {
  const cwd = options.directory ?? (await fs.mkdtemp(path.join(root, "case-")));
  async function check(text: string) {
    await fs.writeFile(path.join(cwd, file), text);
    const result = await execute(command, args, cwd, { env });
    const items = parseDiagnostics(result.stdout + "\n" + result.stderr, cwd);
    return {
      status: result.code,
      helps: items.map((item) => diagnosticHelp(item)).filter(Boolean),
    };
  }
  const invalid = await check(before),
    corrected = await check(after);
  const has = invalid.helps.some((help) => help?.id === id && help.matched);
  const persists = corrected.helps.some((help) => help?.id === id);
  const passed =
    has &&
    (options.warning ? invalid.status === 0 : invalid.status !== 0) &&
    corrected.status === 0 &&
    !persists;
  const group = passed ? verified : skipped;
  (group[scope] ??= []).push(id);
  if (!passed)
    console.log(
      "Unverified:",
      scope,
      id,
      invalid.status,
      corrected.status,
      invalid.helps.map((x) => x?.id),
    );
}
const cmake = await tools.require("cmake"),
  make = await tools.require("make");
const header = "cmake_minimum_required(VERSION 3.20)\n";
const python = path.join(
  await tools.localDirectory(),
  "python-tools",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const pythonCases = [
  ["python-import", "import matth\n", "import math\n"],
  ["python-name", "print(total)\n", "total = 0\nprint(total)\n"],
  ["python-value", 'int("four")\n', 'int("4")\n'],
  [
    "python-index",
    'values = ["one"]\nprint(values[1])\n',
    'values = ["one"]\nprint(values[0])\n',
  ],
  ["python-indent", "if True:\nprint(1)\n", "if True:\n    print(1)\n"],
  ["python-colon", "if True\n    print(1)\n", "if True:\n    print(1)\n"],
];
for (const [id, before, after] of pythonCases) {
  await pair("Python", id, "sample.py", before, after, python, ["sample.py"]);
}
await pair(
  "CMake",
  "cmake-command",
  "check.cmake",
  header + 'mesage("ready")\n',
  header + 'message("ready")\n',
  cmake,
  ["-P", "check.cmake"],
);
await pair(
  "CMake",
  "cmake-package-config",
  "CMakeLists.txt",
  header +
    "project(check NONE)\nfind_package(SredaAuditMissing CONFIG REQUIRED)\n",
  header +
    'project(check NONE)\nfile(WRITE "${CMAKE_CURRENT_BINARY_DIR}/SredaAuditMissingConfig.cmake" "set(SredaAuditMissing_FOUND TRUE)")\nfind_package(SredaAuditMissing CONFIG REQUIRED PATHS "${CMAKE_CURRENT_BINARY_DIR}" NO_DEFAULT_PATH)\n',
  cmake,
  ["-S", ".", "-B", "build", "-G", "Ninja"],
);
await pair(
  "CMake",
  "cmake-link-target",
  "CMakeLists.txt",
  header + "project(check NONE)\ntarget_link_libraries(app INTERFACE lib)\n",
  header +
    "project(check NONE)\nadd_library(app INTERFACE)\ntarget_link_libraries(app INTERFACE lib)\n",
  cmake,
  ["-S", ".", "-B", "build", "-G", "Ninja"],
);
await pair(
  "CMake",
  "cmake-sources",
  "CMakeLists.txt",
  header + "project(check LANGUAGES C)\nadd_executable(check missing.c)\n",
  header +
    'project(check LANGUAGES C)\nfile(WRITE "${CMAKE_CURRENT_BINARY_DIR}/main.c" "int main(void){return 0;}")\nadd_executable(check "${CMAKE_CURRENT_BINARY_DIR}/main.c")\n',
  cmake,
  [
    "-S",
    ".",
    "-B",
    "build",
    "-G",
    "Ninja",
    "-DCMAKE_C_COMPILER=" + (await tools.require("cc")),
  ],
);
await pair(
  "Make",
  "make-missing-separator",
  "Makefile",
  "all:\n    echo ready\n",
  "all:\n\techo ready\n",
  make,
  ["-n"],
);
await pair(
  "Go",
  "go-nil-map",
  "main.go",
  'package main\nfunc main(){ var m map[string]int; m["x"]=1 }\n',
  'package main\nfunc main(){ m:=make(map[string]int); m["x"]=1 }\n',
  await tools.require("go"),
  ["run", "main.go"],
);
const httpFixture = (handler: string) =>
  [
    "package main",
    'import ("net/http"; "net/http/httptest")',
    "func main(){",
    "server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request){",
    handler,
    "}))",
    "defer server.Close()",
    "response, err := server.Client().Get(server.URL); if err != nil { panic(err) }; response.Body.Close()",
    "}",
  ].join("\n");
await pair(
  "Go net/http",
  "go-http-header",
  "main.go",
  httpFixture('w.Write([]byte("ready")); w.WriteHeader(http.StatusCreated)'),
  httpFixture('w.WriteHeader(http.StatusCreated); w.Write([]byte("ready"))'),
  await tools.require("go"),
  ["run", "main.go"],
  { warning: true },
);
const gradleRoot = await fs.mkdtemp(path.join(root, "gradle-"));
await fs.writeFile(
  path.join(gradleRoot, "settings.gradle"),
  "rootProject.name = 'diagnostic-test'\n",
);
const gradle = await gradleCommand(
  tools,
  gradleRoot,
  ["--offline", "printStatus"],
  false,
);
await pair(
  "Gradle",
  "Gradle/report",
  "build.gradle",
  "tasks.register('printState') {}\n",
  "tasks.register('printStatus') {}\n",
  gradle.command,
  gradle.args,
  { directory: gradleRoot },
);
await fs.writeFile(
  path.join(dir, "builds.json"),
  JSON.stringify({ verified, skipped }, null, 2) + "\n",
);
console.log(JSON.stringify(verified));
