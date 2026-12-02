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
import { fastapiRules } from "../../src/shared/fastapi-diagnostics";
import { fastapiPrefixFix } from "../../src/shared/fastapi-prefix-fix";
import type { Diagnostic } from "../../src/shared/types";

const prefix = `from typing import Annotated
import fastapi,pydantic,uvicorn
from fastapi import APIRouter,Depends,FastAPI,Path,Query,Request,Response
assert (fastapi.__version__,pydantic.__version__,uvicorn.__version__)==('0.165.0','2.14.4','0.54.0')
app = FastAPI()
def source(): return 7
`;
const route = (arg: string, url = "/check", options = "", annotation = "") =>
  '@app.get("' +
  url +
  '"' +
  options +
  ")\ndef check(" +
  arg +
  ")" +
  annotation +
  ": return 7";
const pathArg = (arg: string) => route(arg, "/check/{item}");
const router = (prefix: string) =>
  "router=APIRouter(prefix='" +
  prefix +
  "')\n@router.get('/check')\ndef check(): return 7\napp.include_router(router)";
const empty = (url: string) =>
  "router=APIRouter()\n@router.get('" +
  url +
  "')\ndef check(): return 7\napp.include_router(router)";
const include =
  "parent=APIRouter()\nchild=APIRouter()\n@child.get('/check')\ndef check(): return 7\nparent.include_router(child)\n";
const scenarios: [string, string, string, string?][] = [
  [
    "path-default",
    pathArg("item:int=Path(1)"),
    pathArg("item:int"),
    "/check/7",
  ],
  [
    "path-source",
    pathArg("item:int=Query()"),
    pathArg("item:int=Path()"),
    "/check/7",
  ],
  ["path-type", pathArg("item:list[int]"), pathArg("item:int"), "/check/7"],
  [
    "annotated-default",
    route("q:Annotated[int,Query(default=7)]"),
    route("q:Annotated[int,Query()] = 7"),
  ],
  [
    "depends-twice",
    route("q:Annotated[int,Depends(source)]=Depends(source)"),
    route("q:Annotated[int,Depends(source)]"),
  ],
  [
    "depends-field",
    route("q:Annotated[int,Query()]=Depends(source)"),
    route("q:int=Depends(source)"),
  ],
  [
    "field-twice",
    route("q:Annotated[int,Query()]=Query(7)"),
    route("q:Annotated[int,Query()]=7"),
  ],
  [
    "injected-type",
    route("request:Annotated[Request,Query()]"),
    route("request:Request"),
  ],
  [
    "dependency-callable",
    route("", "/check", ",dependencies=[Depends()]"),
    route("", "/check", ",dependencies=[Depends(source)]"),
  ],
  [
    "response-type",
    "class Local: pass\n" + route("", "/check", "", " -> Local"),
    "class Local: pass\n" + route("", "/check", "", " -> int"),
  ],
  [
    "status-body",
    route("", "/check", ",status_code=204,response_model=int"),
    route("", "/check", ",status_code=200,response_model=int"),
  ],
  [
    "additional-response",
    route("", "/check", ",responses={404:'missing'}"),
    route("", "/check", ",responses={404:{'description':'missing'}}"),
  ],
  ["prefix-start", router("api"), router("/api"), "/api/check"],
  ["prefix-end", router("/api/"), router("/api"), "/api/check"],
  ["empty-route", empty(""), empty("/"), "/"],
  [
    "router-self",
    include + "parent.include_router(parent)",
    include + "app.include_router(parent)",
  ],
  [
    "router-cycle",
    include + "child.include_router(parent)",
    include + "app.include_router(parent)",
  ],
];
const base = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(base, { recursive: true });
const folder = await fs.mkdtemp(path.join(base, "fastapi-"));
const root = path.join(folder, "project");
await fs.mkdir(root);
const file = path.join(root, "main.py");
await fs.writeFile(file, prefix);
process.env.PYTHONPATH = path.resolve(
  ".sreda/diagnostic-sources/fastapi-distribution",
);
const python = path.resolve(
  ".tools/python-tools",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: { python },
  recent: [],
}));
let output = "",
  issues: Diagnostic[] = [],
  result: (value: number | string | null) => void,
  finish: () => void;
const service = new ProjectService(await inspectWorkspace(root), tools, (e) => {
  if (e.type === "diagnostics") issues = e.items;
  if (e.type === "output") {
    output += e.text;
    const address = /Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/.exec(
      output,
    )?.[1];
    if (address) result(address);
  }
  if (e.type === "runExit") {
    result(e.code);
    finish();
  }
});
let editTime = Math.floor(Date.now() / 1000);
const sha = (v: Buffer | string) =>
  createHash("sha256").update(v).digest("hex");
async function attempt(label: string, body: string, endpoint: string) {
  const src = prefix + body + "\n";
  await fs.writeFile(file, src);
  await fs.utimes(file, ++editTime, editTime);
  output = "";
  issues = [];
  const exit = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let timer: NodeJS.Timeout | undefined,
    status: number | string | null = null,
    http: number | undefined,
    payload: string | undefined,
    started = false;
  const ready = new Promise<number | string | null>((resolve) => {
    result = resolve;
  });
  try {
    await service.run("FastAPI", ["--port", "0", "--no-access-log"]);
    started = true;
    status = await Promise.race([
      ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("FastAPI startup timed out: " + label)),
          30000,
        );
      }),
    ]);
    if (typeof status === "string") {
      const response = await fetch(status + endpoint, {
        signal: AbortSignal.timeout(5000),
      });
      http = response.status;
      payload = await response.text();
    }
  } finally {
    clearTimeout(timer);
    if (started) {
      await service.stop();
      await exit;
    }
  }
  await fs.writeFile(path.join(folder, label + ".log"), output);
  await fs.writeFile(
    path.join(folder, label + ".json"),
    JSON.stringify(issues, null, 2),
  );
  return { src, hash: sha(src), issues, status, http, payload };
}
const verified: Record<string, { before: string; after: string; url: string }> =
  {};
const skipped: string[] = [];
for (const [key, bad, good, endpoint = "/check"] of scenarios) {
  const before = await attempt(key + "-before", bad, endpoint);
  const rule = fastapiRules.find((r) => r.code === key)!;
  const issue = before.issues.find(
    (d) =>
      d.source === "FastAPI" &&
      d.code === key &&
      d.path === file &&
      d.line >= prefix.split("\n").length &&
      d.line < before.src.split("\n").length,
  );
  let corrected = good;
  if (key === "prefix-start" || key === "prefix-end") {
    assert(issue);
    const lines = before.src.split("\n");
    const row = issue.line - 1;
    const edit = fastapiPrefixFix(issue, lines[row], "file:///main.py")?.edit
      .changes["file:///main.py"][0];
    assert(edit);
    assert.equal(edit.range.start.line, row);
    assert.equal(edit.range.end.line, row);
    assert.equal(
      fastapiPrefixFix(
        issue,
        lines[row].replace("APIRouter", "another"),
        "file:///main.py",
      ),
      undefined,
    );
    lines[row] =
      lines[row].slice(0, edit.range.start.character) +
      edit.newText +
      lines[row].slice(edit.range.end.character);
    corrected = lines.join("\n").slice(prefix.length, -1);
    assert.equal(corrected, good);
  }
  const after = await attempt(key + "-after", corrected, endpoint);
  const ru = issue && diagnosticHelp(issue),
    en = issue && diagnosticHelp(issue, "en");
  if (
    typeof before.status !== "number" ||
    before.status === 0 ||
    !ru?.matched ||
    !en?.matched ||
    ru.explanation !== rule.ru ||
    en.explanation !== rule.en ||
    ru.documentation !== rule.url ||
    !documentationUrls.has(rule.url) ||
    after.issues.some((d) => d.severity === "error") ||
    after.http !== 200 ||
    after.payload !== "7" ||
    before.hash === after.hash
  ) {
    skipped.push(key);
    console.log("Unverified", key, before.status, after.http, issue?.message);
    continue;
  }
  verified[key] = { before: before.hash, after: after.hash, url: rule.url };
}
const inputs: Record<string, string> = {};
for (const file of [
  "src/shared/fastapi-diagnostics.ts",
  "src/shared/fastapi-prefix-fix.ts",
  "src/main/diagnostics.ts",
  "scripts/diagnostics/check-fastapi.ts",
])
  inputs[file] = sha(await fs.readFile(file));
await fs.writeFile(
  path.join(base, "fastapi.json"),
  JSON.stringify({ version: "0.165.0", inputs, verified, skipped }, null, 2) +
    "\n",
);
console.log(folder, Object.keys(verified).length, skipped);
assert.deepEqual(skipped, []);
