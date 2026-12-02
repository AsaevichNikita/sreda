import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { LanguageManager } from "../../src/main/language";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { jenkinsRules } from "../../src/shared/jenkins-rules";
import { jenkinsDirectiveCases } from "./jenkins-directive-cases";

const root = path.resolve(".sreda/diagnostic-sources/jenkins");
const revision = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
assert.equal(
  revision,
  "6e7193cec599b402ee79ee9afc5b8a417eb43967",
  "Use the pinned Jenkins plugin revision",
);
const plugin = path.join(root, "pipeline-model-definition/src");
const pkg = "org/jenkinsci/plugins/pipeline/modeldefinition";
const definitions = await fs.readFile(
  path.join(plugin, "main/resources", pkg, "Messages.properties"),
  "utf8",
);
const tests = await fs.readFile(
  path.join(plugin, "test/java", pkg, "ValidatorTest.java"),
  "utf8",
);
const implementation=await Promise.all([
  ["groovy","parser/ModelParser.groovy"],["groovy","validator/ModelValidatorImpl.groovy"],
  ["java","validator/BlockedStepsAndMethodCalls.java"],
].map(([language,file])=>fs.readFile(path.join(plugin,"main",language,pkg,file),"utf8")));
const output = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(output, { recursive: true });
const project = await fs.mkdtemp(path.join(output, "jenkins-"));
await fs.writeFile(path.join(project, "main.py"), "print(1)\n");
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const uri = pathToFileURL(path.join(project, "build.groovy")).href;
let receive: ((items: any[]) => void) | undefined;
const manager = new LanguageManager(
  await inspectWorkspace(project),
  tools,
  (ev) => {
    if (
      ev.type === "lsp" &&
      ev.method === "textDocument/publishDiagnostics" &&
      ev.params.version === version
    )
      receive?.(ev.params.diagnostics);
  },
);
let version = 0;
async function read(text: string) {
  const first = !version++;
  let failed!: (error: Error) => void;
  const result = new Promise<any[]>((resolve, reject) => {
    receive = resolve;
    failed = reject;
  });
  const doc = { uri, version };
  await manager.notify(
    first ? "textDocument/didOpen" : "textDocument/didChange",
    first
      ? { textDocument: { ...doc, text } }
      : { textDocument: doc, contentChanges: [{ text }] },
  );
  const timeout = setTimeout(
    () =>
      failed(new Error("No editor diagnostic event for version " + version)),
    5000,
  );
  try {
    return await result;
  } finally {
    clearTimeout(timeout);
    receive = undefined;
  }
}
const pipeline = (sections: string) =>
  "pipeline {\n agent any\n " + sections + "\n}";
const stages = (items: string) => "stages {\n " + items + "\n }";
const stage = (body: string, name = "Build") =>
  "stage('" + name + "') {\n " + body + "\n }";
const command = "echo 'hello'";
const steps = "steps { " + command + " }";
const validStage = stage(steps);
const valid = pipeline(stages(validStage));
const withStage = (body: string) => pipeline(stages(stage(body)));
const axes = "axes { axis { name 'OS'; values 'linux' } }";
const parallel = "parallel { " + validStage + " }";
const alternative = stage(steps, "Test");
const cases: [string, string, string][] = [
  ["Parser.UndefinedSection", pipeline(validStage), valid],
  ["Parser.MultipleOfSection", withStage(steps + "\n" + steps), valid],
  ["ModelParser.UnknownStageSection", withStage(command), valid],
  ["ModelParser.ExpectedStage", pipeline(stages(steps)), valid],
  ["ModelParser.ExpectedStageName", pipeline(stages("stage()")), valid],
  [
    "ModelParser.ExpectedStringLiteral",
    pipeline(stages("stage { " + steps + " }")),
    valid,
  ],
  ["ModelParser.StageWithoutBlock", pipeline(stages("stage('Build')")), valid],
  ["ModelValidatorImpl.RequiredSection", valid.replace("agent any", ""), valid],
  ["ModelValidatorImpl.NothingForStage", withStage(""), valid],
  [
    "ModelValidatorImpl.TwoOfStepsStagesParallel",
    withStage(steps + "\n" + parallel),
    withStage(parallel),
  ],
  ["ModelValidatorImpl.NoStages", pipeline(stages("")), valid],
  ["ModelValidatorImpl.NoSteps", withStage("steps {}"), valid],
  [
    "ModelValidatorImpl.DuplicateStageName",
    pipeline(stages(validStage + "\n" + validStage)),
    pipeline(stages(validStage + "\n" + alternative)),
  ],
  [
    "ModelValidatorImpl.NoNestedWithinNestedStages",
    withStage("parallel { " + stage(parallel) + " }"),
    withStage("parallel { " + stage(stages(validStage)) + " }"),
  ],
  [
    "ModelValidatorImpl.AgentInNestedStages",
    withStage("agent any\n" + parallel),
    withStage(parallel),
  ],
  [
    "ModelValidatorImpl.ToolsInNestedStages",
    withStage("tools { jdk 'java' }\n" + parallel),
    withStage(parallel),
  ],
  [
    "ModelValidatorImpl.NoAxes",
    withStage("matrix { axes {}; " + stages(validStage) + " }"),
    withStage("matrix { " + axes + "; " + stages(validStage) + " }"),
  ],
  [
    "ModelValidatorImpl.NoExcludes",
    withStage(
      "matrix { " + axes + "; excludes {}; " + stages(validStage) + " }",
    ),
    withStage("matrix { " + axes + "; " + stages(validStage) + " }"),
  ],
  ...(
    [
      ["NoEnvVars", "environment"],
      ["NoTools", "tools"],
      ["EmptyWhen", "when"],
      ["EmptySection", "post"],
    ] as const
  ).map(([code, section]): [string, string, string] => [
    "ModelValidatorImpl." + code,
    withStage(section + " {}\n" + steps),
    valid,
  ]),
  [
    "ModelValidatorImpl.DuplicateBuildCondition",
    withStage(
      "post { success { " +
        command +
        " }; success { " +
        command +
        " } }\n" +
        steps,
    ),
    withStage(
      "post { success { " + command + "; " + command + " } }\n" + steps,
    ),
  ],
  [
    "ModelValidatorImpl.MissingInputMessage",
    withStage("input { id 'release' }\n" + steps),
    withStage("input { id 'release'; message 'Release?' }\n" + steps),
  ],
  [
    "ModelValidatorImpl.DuplicateOptionName",
    pipeline("options { timestamps(); timestamps() }\n" + stages(validStage)),
    pipeline("options { timestamps() }\n" + stages(validStage)),
  ],
  [
    "ModelValidatorImpl.DuplicateTriggerName",
    pipeline(
      "triggers { cron('@daily'); cron('@daily') }\n" + stages(validStage),
    ),
    pipeline("triggers { cron('@daily') }\n" + stages(validStage)),
  ],
  ...jenkinsDirectiveCases.map(({code,before,after}):[string,string,string]=>[code,before,after]),
];
const verified: Record<string, any> = {},
  upstream: Record<string, string[]> = {};
const missedFixtures: Record<string, string[]> = {};
const nativeCodes = [
  ...definitions.matchAll(
    /^((?:Parser|ModelParser|ModelValidatorImpl)\.\w+)=/gm,
  ),
].map((m) => m[1]);
const digest = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
try {
  for (const [code, before, after] of cases) {
    assert(
      definitions.includes("\n" + code + "="),
      code + " absent from upstream",
    );
    const found = (await read(before)).find((i) => i.code === code);
    assert(found, "Missing " + code + " in " + before);
    const help = diagnosticHelp(found, "ru");
    assert(
      help?.matched &&
        help.documentation === jenkinsRules.get(code)?.url &&
        help.explanation,
      code,
    );
    assert.deepEqual(await read(after), [], code + " remained after the edit");
    // A clean result counts only if the corrected document can still be analyzed.
    const witness=after.replace(/\bpipeline\s*\{/, "$&\n options {}\n");
    assert((await read(witness)).some(i=>i.code==="ModelValidatorImpl.EmptySection"),code+" after-control");
    verified[code] = {
      before: digest(before),
      after: digest(after),
      documentation: help.documentation,
    };
  }
  for (const match of tests.matchAll(
    /expectError\("([\w-]+)"\)([\s\S]*?)\.go\(\);/g,
  )) {
    const [, fixture, assertions] = match;
    const codes = [
      ...assertions.matchAll(
        /Messages\.(ModelParser|Parser|ModelValidatorImpl)_(\w+)\(/g,
      ),
    ].map((m) => m[1] + "." + m[2]);
    if (!codes.length) continue;
    const text = await fs.readFile(
      path.join(plugin, "test/resources/errors", fixture + ".groovy"),
      "utf8",
    );
    const found = await read(text);
    const observed = [
      ...new Set(codes.filter((code) => found.some((d) => d.code === code))),
    ];
    if (observed.length) upstream[fixture] = observed;
    const missing = [
      ...new Set(codes.filter((code) => !observed.includes(code))),
    ];
    if (missing.length) missedFixtures[fixture] = missing;
  }
} finally {
  manager.close();
}
assert.equal(Object.keys(verified).length, jenkinsRules.size);
assert(
  upstream.perStageConfigUnknownSection?.includes(
    "ModelParser.UnknownStageSection",
  ),
);
const files = [
  "src/main/jenkins.ts",
  "src/shared/jenkins-rules.ts",
  "src/main/jenkins-directives.ts",
  "src/main/local-diagnostics.ts",
  "resources/parsers/tree-sitter-groovy.wasm",
];
const inputs = Object.fromEntries(
  await Promise.all(files.map(async (f) => [f, digest(await fs.readFile(f))])),
);
await fs.writeFile(
  path.join(output, "jenkins.json"),
  JSON.stringify(
    { revision, inputs, verified, upstream, missedFixtures, nativeCodes },
    null,
    2,
  ),
);
const linked=Object.fromEntries(jenkinsDirectiveCases.map(({code})=>{
  const pattern="Messages."+code.replace(".","_")+"(";
  assert(implementation.some(source=>source.includes(pattern)),code+" lacks a pinned parser or validator reference");
  return [code,{parserPattern:pattern,fixtures:Object.entries(upstream).filter(([,codes])=>codes.includes(code)).map(([fixture])=>fixture)}];
}));
await fs.writeFile(path.join(output,"jenkins-directives-native.json"),JSON.stringify({
  revision,verified:Object.fromEntries(jenkinsDirectiveCases.map(({code})=>[code,{...verified[code],...linked[code]}])),
  inputs:Object.fromEntries(await Promise.all((await import("./jenkins-directive-inputs.json",{with:{type:"json"}})).default
    .map(async file=>[file,digest(await fs.readFile(file))]))),
},null,2));
console.log(
  Object.keys(verified).length,
  "distinct rules;",
  Object.keys(upstream).length,
  "upstream fixtures matched Jenkins test assertions",
);
