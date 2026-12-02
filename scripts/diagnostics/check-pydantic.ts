import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { createHash } from "node:crypto";
import { pydanticAdvice } from "../../src/shared/pydantic-help";

// Only structured values are validated. None of the examples run application code.
const examples: [string, object, unknown, unknown][] = [
  ["bool_parsing", { type: "bool" }, "perhaps", "yes"],
  ["bool_type", { type: "bool", strict: true }, 1, true],
  ["int_parsing", { type: "int" }, "12ab", "12"],
  ["int_type", { type: "int", strict: true }, "12", 12],
  ["int_from_float", { type: "int" }, 1.25, 1],
  ["float_parsing", { type: "float" }, "one", "1.5"],
  ["float_type", { type: "float", strict: true }, [], 1.5],
  ["string_type", { type: "str" }, [], "ok"],
  ["string_too_short", { type: "str", min_length: 2 }, "a", "ab"],
  ["string_too_long", { type: "str", max_length: 2 }, "abc", "ab"],
  [
    "string_pattern_mismatch",
    { type: "str", pattern: "^[a-z]+$" },
    "a2",
    "abc",
  ],
  ["none_required", { type: "none" }, 0, null],
  [
    "literal_error",
    { type: "literal", expected: ["small", "large"] },
    "other",
    "small",
  ],
  ["greater_than", { type: "int", gt: 4 }, 4, 5],
  ["greater_than_equal", { type: "int", ge: 4 }, 3, 4],
  ["less_than", { type: "int", lt: 4 }, 4, 3],
  ["less_than_equal", { type: "int", le: 4 }, 5, 4],
  ["multiple_of", { type: "int", multiple_of: 3 }, 4, 6],
  ["list_type", { type: "list" }, 5, []],
  ["tuple_type", { type: "tuple", items_schema: [{ type: "int" }] }, 1, [1]],
  ["set_type", { type: "set" }, "abc", ["a", "b"]],
  ["frozen_set_type", { type: "frozenset" }, "abc", ["a", "b"]],
  ["dict_type", { type: "dict" }, 1, {}],
  ["too_short", { type: "list", min_length: 2 }, [1], [1, 2]],
  ["too_long", { type: "list", max_length: 2 }, [1, 2, 3], [1, 2]],
  ["date_type", { type: "date" }, {}, "2020-02-29"],
  ["time_type", { type: "time" }, {}, "09:30"],
  ["time_parsing", { type: "time" }, "25:66", "09:30"],
  ["datetime_type", { type: "datetime" }, {}, "2020-02-29T12:34:56"],
  [
    "timezone_aware",
    { type: "datetime", tz_constraint: "aware" },
    "2020-02-01T12:34:00",
    "2020-02-01T12:34:00Z",
  ],
  [
    "timezone_naive",
    { type: "datetime", tz_constraint: "naive" },
    "2020-02-01T12:34:00Z",
    "2020-02-01T12:34:00",
  ],
  [
    "uuid_parsing",
    { type: "uuid" },
    "xyz",
    "123e4567-e89b-12d3-a456-426614174000",
  ],
  ["uuid_type", { type: "uuid" }, 42, "123e4567-e89b-12d3-a456-426614174000"],
  ["url_type", { type: "url" }, [], "https://example.org"],
  ["url_parsing", { type: "url" }, ":invalid", "https://example.org"],
  [
    "url_scheme",
    { type: "url", allowed_schemes: ["https"] },
    "http://example.org",
    "https://example.org",
  ],
  ["json_invalid", { type: "json" }, "{", "{}"],
  ["json_type", { type: "json" }, 1, "1"],
  [
    "missing",
    {
      type: "typed-dict",
      fields: { name: { type: "typed-dict-field", schema: { type: "str" } } },
    },
    {},
    { name: "web" },
  ],
  [
    "extra_forbidden",
    { type: "typed-dict", fields: {}, extra_behavior: "forbid" },
    { extra: 1 },
    {},
  ],
];
const py = path.resolve(
  ".tools/python-tools",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const script = [
  "import json, sys, pydantic, pydantic_core",
  "from pydantic_core import SchemaValidator, ValidationError",
  "results = []",
  "for code, schema, before, after in json.load(sys.stdin):",
  "    validator = SchemaValidator(schema)",
  "    try: validator.validate_python(before)",
  "    except ValidationError as e:",
  "        message = type(e).__module__ + '.' + type(e).__name__ + ': ' + str(e)",
  "    else: message = ''",
  "    try: validator.validate_python(after)",
  "    except ValidationError: corrected = False",
  "    else: corrected = True",
  "    results.append([code, message, corrected])",
  "print(json.dumps([pydantic.__version__, pydantic_core.__version__,results]))",
].join("\n");
const run = spawnSync(py, ["-c", script], {
  input: JSON.stringify(examples),
  encoding: "utf8",
  env: {
    ...process.env,
    PYTHONPATH: path.resolve(".sreda/diagnostic-sources/pydantic-distribution"),
  },
});
if (run.status !== 0) throw new Error(run.stderr || String(run.error));
const [version, core, raw] = JSON.parse(run.stdout);
const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
const verified: Record<string, { url: string; before: string; after: string }> =
    {},
  skipped: string[] = [];
for (const [code, output, corrected] of raw) {
  const issue = parseDiagnostics(output, process.cwd()).find(
    (d) => d.source === "Pydantic" && d.code === code,
  );
  const row = examples.find((item) => item[0] === code)!;
  const advice = pydanticAdvice.get(code);
  if (
    issue?.reference &&
    advice &&
    diagnosticHelp(issue)?.explanation === advice.ru &&
    diagnosticHelp(issue, "en")?.explanation === advice.en &&
    corrected
  )
    verified[code] = {
      url: issue.reference.url,
      before: sha(JSON.stringify([row[1], row[2]])),
      after: sha(JSON.stringify([row[1], row[3]])),
    };
  else skipped.push(code);
}
await fs.mkdir(".sreda/diagnostic-audit", { recursive: true });
await fs.writeFile(
  ".sreda/diagnostic-audit/pydantic.json",
  JSON.stringify(
    {
      version,
      core,
      verified,
      skipped,
      guidanceSha: sha(await fs.readFile("src/shared/pydantic-help.ts")),
      fixtureSha: sha(
        await fs.readFile("scripts/diagnostics/check-pydantic.ts"),
      ),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Pydantic",
  version,
  Object.keys(verified).length,
  "verified cases; unverified:",
  skipped.join(", "),
);
