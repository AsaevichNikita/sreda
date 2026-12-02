import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import {
  diagnosticHelp,
  documentationUrls,
} from "../../src/shared/diagnostic-help";
import { uvicornRules } from "../../src/shared/uvicorn-diagnostics";
import type { Diagnostic } from "../../src/shared/types";

const start =
  "await send({'type':'http.response.start','status':200,'headers':[]})";
const end = "await send({'type':'http.response.body','body':b'uvicorn-ready'})";
const healthy = start + "\n" + end;
const serviceApp = (body: string) =>
  "async def app(scope,receive,send):\n" +
  body
    .split("\n")
    .map((s) => "    " + s)
    .join("\n") +
  "\ndef create(): return app\ndef needs_arg(name): return app\n";
const defaultConfig = "'service:app'";
const cases: [string, string, string, string?, string?][] = [
  ["module", "'sreda_absent:app'", defaultConfig],
  ["import-format", "'service'", defaultConfig],
  ["attribute", "'service:missing'", defaultConfig],
  [
    "factory-call",
    "'service:needs_arg',factory=True",
    "'service:create',factory=True",
  ],
  ["factory-implicit", "'service:create'", "'service:create',factory=True"],
  ["reload-import", "", defaultConfig],
  [
    "workers-reload",
    "'service:app',reload=True,workers=2",
    "'service:app',reload=True,workers=1",
  ],
  [
    "reload-disabled",
    "'service:app',reload_dirs=['.']",
    "'service:app',reload=True,reload_dirs=['.']",
  ],
  [
    "reload-directory",
    "'service:app',reload=True,reload_dirs=['sreda-missing-directory']",
    "'service:app',reload=True,reload_dirs=['.']",
  ],
  [
    "loop-import",
    "'service:app',loop='missing_factory:create'",
    "'service:app',loop='asyncio'",
  ],
  ["response-start", defaultConfig, defaultConfig, "return", healthy],
  ["response-body", defaultConfig, defaultConfig, start, healthy],
  [
    "return-value",
    defaultConfig,
    defaultConfig,
    healthy + "\nreturn 42",
    healthy,
  ],
];
const prefix =
  "import asyncio,socket,uvicorn\nfrom service import app\nassert uvicorn.__version__=='0.54.0'\n";
// Each corrected project serves a real HTTP request on a kernel-selected loopback port.
// Use balanced Server.serve startup/shutdown so a warning during a successful run is observable.
function driver(config: string) {
  if (!config) return prefix + "uvicorn.run(app,workers=2)\n";
  return (
    prefix +
    "config=uvicorn.Config(" +
    config +
    ",lifespan='off',http='h11',use_colors=True)\n" +
    `config.load()
server=uvicorn.Server(config)
async def serve_one():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        sock.setblocking(False)
        task=asyncio.create_task(server.serve(sockets=[sock]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    await asyncio.sleep(0.01)
                rd,wr=await asyncio.open_connection('127.0.0.1',sock.getsockname()[1])
                try:
                    wr.write(b'GET / HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n')
                    await wr.drain()
                    payload=await rd.read()
                    if payload.startswith(b'HTTP/1.1 200') and b'uvicorn-ready' in payload:
                        print('HTTP response validated')
                finally:
                    wr.close()
                    await wr.wait_closed()
        finally:
            server.should_exit=True
            await task
with asyncio.Runner(loop_factory=config.get_loop_factory()) as runner:
    runner.run(serve_one())
`
  );
}
const base = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(base, { recursive: true });
const folder = await fs.mkdtemp(path.join(base, "uvicorn-"));
const root = path.join(folder, "sample");
await fs.mkdir(root);
const file = path.join(root, "main.py");
await fs.writeFile(file, "");
const python = path.resolve(
  ".tools/python-tools",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
process.env.PYTHONPATH = path.resolve(
  ".sreda/diagnostic-sources/uvicorn-distribution",
);
process.env.PYTHONUTF8 = "1";
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: { python },
  recent: [],
}));
const workspace = await inspectWorkspace(root);
let issues: Diagnostic[] = [],
  output = "",
  exited: (status: number | null) => void;
const service = new ProjectService(workspace, tools, (e) => {
  if (e.type === "diagnostics") issues = e.items;
  if (e.type === "output") output += e.text;
  if (e.type === "runExit") exited(e.code);
});
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
let editTime = Math.floor(Date.now() / 1000);
async function attempt(name: string, config: string, body: string) {
  const main = driver(config),
    application = serviceApp(body);
  await fs.writeFile(file, main);
  const handler = path.join(root, "service.py");
  await fs.writeFile(handler, application);
  // Each process must import the edited handler, including same-length edits within one second.
  editTime++;
  await fs.utimes(handler, editTime, editTime);
  issues = [];
  output = "";
  const done = new Promise<number | null>((r) => {
    exited = r;
  });
  await service.run("main.py", []);
  const status = await done;
  await fs.writeFile(path.join(folder, name + ".log"), output);
  await fs.writeFile(
    path.join(folder, name + ".json"),
    JSON.stringify(issues, null, 2),
  );
  return { status, issues, output, hash: sha(main + "\0" + application) };
}
const verified: Record<string, { before: string; after: string; url: string }> =
  {};
const skipped: string[] = [];
for (const [code, bad, good, badBody = healthy, goodBody = healthy] of cases) {
  const before = await attempt(code + "-before", bad, badBody);
  const after = await attempt(code + "-after", good, goodBody);
  const rule = uvicornRules.find((r) => r.code === code)!;
  const beforeShouldExit = [
    "module",
    "import-format",
    "attribute",
    "factory-call",
    "reload-import",
    "loop-import",
  ].includes(code);
  const issue = before.issues.find(
    (d) =>
      d.source === "Uvicorn" && d.code === code && d.severity === rule.severity,
  );
  const ru = issue && diagnosticHelp(issue, "ru"),
    en = issue && diagnosticHelp(issue, "en");
  if (
    !ru?.matched ||
    !en?.matched ||
    ru.explanation !== rule.ru ||
    en.explanation !== rule.en ||
    ru.documentation !== rule.url ||
    !documentationUrls.has(rule.url) ||
    before.hash === after.hash ||
    before.status === null ||
    (before.status !== 0) !== beforeShouldExit ||
    after.status !== 0 ||
    !after.output.includes("HTTP response validated") ||
    after.issues.some((d) => d.source === "Uvicorn" || d.severity === "error")
  ) {
    skipped.push(code);
    console.log(
      "Unverified",
      code,
      before.status,
      after.status,
      issue?.message,
    );
    continue;
  }
  verified[code] = { before: before.hash, after: after.hash, url: rule.url };
}
const inputs: Record<string, string> = {};
for (const file of [
  "src/shared/uvicorn-diagnostics.ts",
  "src/main/diagnostics.ts",
  "scripts/diagnostics/check-uvicorn.ts",
])
  inputs[file] = sha(await fs.readFile(file));
await fs.writeFile(
  path.join(base, "uvicorn.json"),
  JSON.stringify({ version: "0.54.0", inputs, verified, skipped }, null, 2) +
    "\n",
);
console.log(folder, Object.keys(verified).length, skipped);
assert.deepEqual(skipped, []);
