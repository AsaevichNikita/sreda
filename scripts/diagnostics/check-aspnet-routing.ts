import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { execute } from "../../src/main/process";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import type { Diagnostic } from "../../src/shared/types";

const output = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(output, { recursive: true });
const root = await fs.mkdtemp(path.join(output, "aspnet-routing-"));
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const inputs = async () => {
  const files = [
    "src/main/project.ts",
    "src/main/diagnostics.ts",
    "src/shared/diagnostic-help.ts",
    "scripts/diagnostics/check-aspnet-routing.ts",
  ];
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file, sha(await fs.readFile(file))]),
    ),
  );
};
const startInputs = await inputs();
await fs.writeFile(
  path.join(root, "web.csproj"),
  '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>\n',
);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const runtimes = await execute(
  await tools.require("dotnet"),
  ["--list-runtimes"],
  root,
);
const runtime = /^Microsoft\.AspNetCore\.App (10\.0\.\d+) /gm;
const installed = Array.from(
  runtimes.stdout.matchAll(runtime),
  (match) => match[1],
);
assert.ok(installed.length);
const source = (fixed: boolean) =>
  [
    "var app = WebApplication.CreateBuilder(args).Build();",
    'app.MapGet("/lookup/{id' +
      (fixed ? ":int" : "") +
      '}", (string id) => "id-" + id);',
    'app.MapGet("/lookup/{name' +
      (fixed ? ":alpha" : "") +
      '}", (string name) => "name-" + name);',
    "app.Run();",
    "",
  ].join("\n");
async function run(fixed: boolean) {
  const text = source(fixed);
  await fs.writeFile(path.join(root, "Program.cs"), text);
  let log = "",
    diagnostics: Diagnostic[] = [];
  let ready!: (url: string) => void,
    failed!: (e: Error) => void,
    closed!: () => void;
  const address = new Promise<string>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  // A build may fail before anyone awaits the listening address.
  void address.catch(() => {});
  const exit = new Promise<void>((resolve) => {
    closed = resolve;
  });
  const service = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (event) => {
      if (event.type === "diagnostics") diagnostics = event.items;
      if (event.type === "output") {
        log += event.text;
        const url = /Now listening on: (http:\/\/127\.0\.0\.1:\d+)/.exec(
          log,
        )?.[1];
        if (url) ready(url);
      }
      if (event.type === "runExit") {
        failed(new Error("Kestrel exited: " + event.code));
        closed();
      }
    },
  );
  const timer = setTimeout(
    () => failed(new Error("Kestrel startup timed out")),
    45000,
  );
  try {
    await service.run("web", ["--urls", "http://127.0.0.1:0"]);
    const host = await address;
    const paths = fixed ? ["/lookup/7", "/lookup/cat"] : ["/lookup/7"];
    for (const endpoint of paths) {
      const response = await fetch(host + endpoint, {
        signal: AbortSignal.timeout(5000),
      });
      const body = await response.text();
      assert.equal(response.status, fixed ? 200 : 500);
      if (fixed)
        assert.equal(body, endpoint.endsWith("7") ? "id-7" : "name-cat");
    }
    if (!fixed) {
      // Logging and the HTTP response travel on separate streams.
      for (
        let i = 0;
        i < 100 && !diagnostics.some((item) => item.source === "ASP.NET Core");
        i++
      )
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
  } finally {
    clearTimeout(timer);
    if (service.child) {
      await service.stop();
      await exit;
    }
    await fs.writeFile(
      path.join(root, fixed ? "after.log" : "before.log"),
      log,
    );
  }
  return { diagnostics, hash: sha(text) };
}
const bad = await run(false),
  good = await run(true);
const issue = bad.diagnostics.find(
  (item) =>
    item.source === "ASP.NET Core" &&
    /AmbiguousMatchException/.test(item.message),
);
assert.ok(issue);
assert.ok(good.diagnostics.every((item) => item.severity !== "error"));
const help = diagnosticHelp(issue);
assert.ok(
  help?.matched && help.explanation && diagnosticHelp(issue, "en")?.matched,
);
assert.equal(help.id, "aspnet-route-ambiguous");
assert.equal(
  help.documentation,
  "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing",
);
assert.equal(help.discussion, "https://stackoverflow.com/questions/59283210");
assert.deepEqual(startInputs, await inputs());
await fs.writeFile(
  path.join(output, "aspnet-routing.json"),
  JSON.stringify(
    {
      inputs: startInputs,
      installed,
      verified: {
        [help.id]: {
          before: bad.hash,
          after: good.hash,
          url: help.documentation,
          status: [500, 200, 200],
        },
      },
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "ASP.NET Core routing: ambiguous request reproduced, corrected endpoints returned id-7 and name-cat",
);
