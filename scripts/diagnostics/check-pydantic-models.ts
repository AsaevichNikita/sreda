import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { pydanticAdvice } from "../../src/shared/pydantic-help";
import type { Diagnostic } from "../../src/shared/types";
import { usageImports, usageCases } from "./pydantic-usage-cases";

// These are authored Python field declarations and controlled sample inputs.
// Each pair validates the same public BaseModel, with only its input changed.
const fields = [
  ["bytes_invalid_encoding", "bytes", "'a'", "'ff'"],
  [
    "bytes_too_long",
    "Annotated[bytes, Field(max_length=2)]",
    "b'long'",
    "b'ok'",
  ],
  ["bytes_too_short", "Annotated[bytes, Field(min_length=2)]", "b'x'", "b'ok'"],
  ["bytes_type", "bytes", "{}", "b'ok'"],
  ["callable_type", "Callable[[],int]", "12", "lambda: 2"],
  ["complex_type", "complex", "{}", "2j"],
  ["counter_type", "Counter[str]", "4", "{'apple': 3}"],
  ["dataclass_exact_type", "StrictPoint", "{'x': 1}", "StrictPoint(1)"],
  ["dataclass_type", "PointClass", "42", "{'x': 1}"],
  [
    "date_from_datetime_inexact",
    "date",
    "datetime(2020,1,1,11)",
    "datetime(2020,1,1,0)",
  ],
  ["date_from_datetime_parsing", "date", "'not-a-date'", "'2020-05-16'"],
  [
    "date_future",
    "FutureDate",
    "date.today()-timedelta(days=1)",
    "date.today()+timedelta(days=2)",
  ],
  [
    "date_past",
    "PastDate",
    "date.today()+timedelta(days=1)",
    "date.today()-timedelta(days=2)",
  ],
  ["datetime_from_date_parsing", "datetime", "'not-a-date'", "'2020-05-16'"],
  [
    "datetime_future",
    "FutureDatetime",
    "datetime.now()-timedelta(days=1)",
    "datetime.now()+timedelta(days=2)",
  ],
  [
    "datetime_object_invalid",
    "AwareDatetime",
    "datetime(2020,1,1,tzinfo=NoOffset())",
    "datetime(2020,1,1,tzinfo=timezone.utc)",
  ],
  [
    "datetime_past",
    "PastDatetime",
    "datetime.now()+timedelta(days=1)",
    "datetime.now()-timedelta(days=2)",
  ],
  [
    "decimal_max_digits",
    "Annotated[Decimal,Field(max_digits=4)]",
    "'120.23'",
    "'20.23'",
  ],
  [
    "decimal_max_places",
    "Annotated[Decimal,Field(decimal_places=2)]",
    "'1.234'",
    "'1.23'",
  ],
  [
    "decimal_whole_digits",
    "Annotated[Decimal,Field(max_digits=6,decimal_places=3)]",
    "'1234.5'",
    "'123.45'",
  ],
  ["decimal_parsing", "Decimal", "'amount'", "'1.25'"],
  ["decimal_type", "Decimal", "[]", "'1.25'"],
  ["deque_type", "deque[int]", "12", "[2]"],
  ["enum", "Fruit", "'berry'", "'apple'"],
  ["ellipsis_error", "EllipsisType", "12", "..."],
  ["finite_number", "FiniteFloat", "float('inf')", "2.0"],
  ["fraction_parsing", "Fraction", "'abc'", "'3/7'"],
  ["fraction_type", "Fraction", "{}", "Fraction(3,7)"],
  ["get_attribute_error", "FromAttributes", "BadProperty()", "{'value': 2}"],
  ["int_parsing_size", "int", "'1'*5000", "'34'"],
  ["invalid_key", "Extra", "{1: 2}", "{'label': 2}"],
  ["is_instance_of", "InstanceOf[Widget]", "'thing'", "Widget()"],
  ["is_subclass_of", "type[Widget]", "int", "Widget"],
  ["iterable_type", "Iterable[int]", "12", "[2]"],
  ["iteration_error", "list[int]", "bad_iteration()", "[1,2]"],
  ["model_attributes_type", "FromAttributes", "1", "{'value': 2}"],
  ["model_type", "Nested", "12", "{'value': 2}"],
  ["mapping_type", "dict[str,int]", "BrokenMap()", "{'one': 1}"],
  ["missing_sentinel_error", "MISSING", "4", "MISSING"],
  [
    "string_not_ascii",
    "Annotated[str,StringConstraints(ascii_only=True)]",
    "'кириллица'",
    "'latin'",
  ],
  [
    "default_factory_not_called",
    "Derived",
    "{'original': 'wrong'}",
    "{'original': 7}",
  ],
  ["named_tuple_type", "PointTuple", "12", "(2,)"],
  ["ordered_dict_type", "OrderedDict[str,int]", "1", "{'one': 1}"],
  ["recursion_loop", "Node", "cyclic", "{'child': None}"],
  ["recursion_depth_exceeded", "Node", "deep_tree", "{'child': None}"],
  ["set_item_not_hashable", "set[Any]", "[[1]]", "[1]"],
  ["string_unicode", "str", "b'\\xff'", "b'ok'"],
  ["time_delta_parsing", "timedelta", "'later'", "'PT2M'"],
  ["time_delta_type", "timedelta", "{}", "timedelta(seconds=10)"],
  ["union_tag_invalid", "Animal", "{'kind': 'bird'}", "{'kind': 'cat'}"],
  ["union_tag_not_found", "Animal", "{}", "{'kind': 'dog'}"],
  [
    "url_syntax_violation",
    "Annotated[HttpUrl,Field(strict=True)]",
    "'http:////example.com'",
    "'http://example.com'",
  ],
  [
    "url_too_long",
    "Annotated[AnyUrl,UrlConstraints(max_length=22)]",
    "'https://example.com/long/path'",
    "'https://example.com/'",
  ],
  [
    "uuid_version",
    "UUID4",
    "'936da01f-9abd-1d9d-80c7-02af85c822a8'",
    "'936da01f-9abd-4d9d-80c7-02af85c822a8'",
  ],
  ["value_error", "Annotated[int,AfterValidator(require_positive)]", "-3", "3"],
  ["assertion_error", "Annotated[int,AfterValidator(require_even)]", "3", "4"],
] as const;
const jsonFields = [
  ["complex_str_parsing", "complex", "'one'", "'1+2j'"],
  [
    "date_parsing",
    "Annotated[date,Field(strict=True)]",
    "'bad'",
    "'2020-01-01'",
  ],
  [
    "datetime_parsing",
    "Annotated[datetime,Field(strict=True)]",
    "'bad'",
    "'2020-01-01T12:00:00'",
  ],
] as const;
const prelude = `from __future__ import annotations
import json
from collections import Counter, OrderedDict, deque
from collections.abc import Callable, Iterable, Mapping
from types import EllipsisType
from datetime import date, datetime, timedelta, timezone, tzinfo
from decimal import Decimal
from enum import Enum
from fractions import Fraction
from typing import Annotated, Any, Literal, NamedTuple
import pydantic, pydantic_core
from pydantic import (AfterValidator, AnyUrl, AwareDatetime, BaseModel, ConfigDict, Field, FiniteFloat,
                      FutureDate, FutureDatetime, HttpUrl, InstanceOf, PastDate, PastDatetime, UrlConstraints, UUID4, MISSING, StringConstraints)
from pydantic.dataclasses import dataclass
assert (pydantic.__version__, pydantic_core.__version__)==("2.14.4","2.50.5")
class Fruit(Enum):
    apple = "apple"
class NoOffset(tzinfo):
    pass
@dataclass
class PointClass:
    x: int
@dataclass(config=ConfigDict(strict=True))
class StrictPoint:
    x: int
class PointTuple(NamedTuple):
    x: int
class Widget:
    pass
class Nested(BaseModel):
    value: int
class FromAttributes(Nested):
    model_config = ConfigDict(from_attributes=True)
class BadProperty:
    @property
    def value(self):
        raise ValueError("value unavailable")
class Extra(BaseModel):
    model_config = ConfigDict(extra="allow")
class Derived(BaseModel):
    original: int
    copy: int = Field(default_factory=lambda data: data["original"])
class BrokenMap(Mapping):
    def __iter__(self): return iter(("one",))
    def __len__(self): return 1
    def __getitem__(self,key): raise ValueError("entry unavailable")
    def items(self): raise ValueError("entries unavailable")
class Node(BaseModel):
    child: Node | None = None
cyclic = {}
cyclic["child"] = cyclic
deep_tree={}
for _ in range(600):
    deep_tree={"child": deep_tree}
def bad_iteration():
    yield 1
    raise ValueError("iteration interrupted")
def require_positive(n):
    if n<1: raise ValueError("positive value required")
    return n
def require_even(n):
    assert n%2==0, "even value required"
    return n
class Cat(BaseModel):
    kind: Literal["cat"]
class Dog(BaseModel):
    kind: Literal["dog"]
Animal = Annotated[Cat|Dog,Field(discriminator="kind")]
class Record(BaseModel):
    model_config=ConfigDict(val_json_bytes="hex")
`;
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const base = await fs.mkdtemp(path.join(audit, "pydantic-models-"));
const deps = path.resolve(".sreda/diagnostic-sources/pydantic-distribution");
process.env.PYTHONUTF8 = "1";
const py = path.resolve(
  ".tools/python-tools",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/pydantic.json", "utf8"),
);
const sha = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
let output = "",
  issues: Diagnostic[] = [];
let finish: (code: number | null) => void = () => {};
async function openProject(name: string, python: string, distribution: string) {
  // Suites run sequentially. Children inherit only this suite's wheel directory.
  process.env.PYTHONPATH = distribution;
  const root = path.join(base, name);
  await fs.mkdir(root);
  const file = path.join(root, "main.py");
  await fs.writeFile(file, "");
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "ru",
    fontSize: 14,
    recent: [],
    tools: { python },
  }));
  const service = new ProjectService(
    await inspectWorkspace(root),
    tools,
    (e) => {
      if (e.type === "output") output += e.text;
      if (e.type === "diagnostics") issues = e.items;
      if (e.type === "runExit") finish(e.code);
    },
  );
  return { file, service };
}
let { file, service } = await openProject("app", py, deps);
function explained(issue: Diagnostic | undefined, key: string) {
  if (!issue || issue.reference?.url !== catalog.entries[key]?.url) return;
  const ru = diagnosticHelp(issue),
    en = diagnosticHelp(issue, "en");
  const expected = pydanticAdvice.get(key);
  if (
    expected &&
    ru?.matched &&
    en?.matched &&
    ru.explanation === expected.ru &&
    en.explanation === expected.en &&
    ru.documentation === issue.reference.url
  )
    return ru;
}
const verified: Record<string, { before: string; after: string; url: string }> =
  {};
const skipped: string[] = [];
async function run(code: string, name: string, failed?: boolean) {
  await fs.writeFile(file, code);
  output = "";
  issues = [];
  const done = new Promise<number | null>((resolve) => {
    finish = resolve;
  });
  await service.run("main.py", []);
  const status = await done;
  await fs.writeFile(path.join(base, name + ".log"), output);
  await fs.writeFile(
    path.join(base, name + ".json"),
    JSON.stringify(issues, null, 2),
  );
  if (failed !== undefined)
    assert.equal(status, failed ? 1 : 0, output.slice(-2000));
  return status;
}
for (const [mode, rows] of [
  ["python", fields],
  ["json", jsonFields],
] as const) {
  const names = rows.map((_, i) => "field_" + i);
  const method =
    mode === "python"
      ? "Record.model_validate(data)"
      : "Record.model_validate_json(json.dumps(data))";
  const observed = new Set<string>();
  for (const [phase, index] of [
    ["before", 2],
    ["after", 3],
  ] as const) {
    const code =
      prelude +
      rows.map((r, i) => "    " + names[i] + ": " + r[1]).join("\n") +
      "\ndata={\n" +
      rows
        .map((r, i) => '    "' + names[i] + '": ' + r[index] + ",")
        .join("\n") +
      "\n}\nresult = " +
      method +
      '\nprint("validated", len(result.model_fields_set))\n';
    await run(code, mode + "-" + phase, phase === "before");
    const line =
      code.split("\n").findIndex((l) => l.startsWith("result = ")) + 1;
    if (phase === "after")
      assert(
        output.includes("validated " + rows.length) &&
          !issues.some((d) => d.severity === "error"),
      );
    for (const [i, [key, annotation, bad, good]] of rows.entries()) {
      if (phase === "before") {
        const d = issues.find(
          (d) =>
            d.source === "Pydantic" &&
            d.code === key &&
            d.path === file &&
            d.line === line &&
            d.message.startsWith(names[i]),
        );
        const help = explained(d, key);
        if (
          d &&
          !d.message.includes("input_value=") &&
          help?.matched &&
          d.reference?.url === catalog.entries[key]?.url &&
          help.documentation === d.reference.url
        )
          observed.add(key);
        else skipped.push(key);
      } else if (observed.has(key))
        verified[key] = {
          before: sha(annotation + "\n" + bad),
          after: sha(annotation + "\n" + good),
          url: catalog.entries[key].url,
        };
    }
  }
}
const apiCases = [
  [
    "arguments_type",
    "def lookup(x:int): return x\ncheck=TypeAdapter(lookup)",
    "check.validate_python('bad')",
    "check.validate_python((7,))",
  ],
  [
    "frozen_field",
    "class Record(BaseModel):\n    value:int=Field(frozen=True)\nrecord=Record(value=1)",
    "record.value=2",
    "record=Record(value=2)",
  ],
  [
    "frozen_instance",
    "class Record(BaseModel):\n    model_config=ConfigDict(frozen=True)\n    value:int\nrecord=Record(value=1)",
    "record.value=2",
    "record=Record(value=2)",
  ],
  [
    "missing_argument",
    "@validate_call\ndef lookup(x:int): return x",
    "lookup()",
    "lookup(1)",
  ],
  [
    "missing_keyword_only_argument",
    "@validate_call\ndef lookup(*,x:int): return x",
    "lookup()",
    "lookup(x=1)",
  ],
  [
    "missing_positional_only_argument",
    "@validate_call\ndef lookup(x:int,/): return x",
    "lookup()",
    "lookup(1)",
  ],
  [
    "multiple_argument_values",
    "@validate_call\ndef lookup(x:int): return x",
    "lookup(1,x=2)",
    "lookup(x=2)",
  ],
  [
    "unexpected_keyword_argument",
    "@validate_call\ndef lookup(x:int=1,/): return x",
    "lookup(x=2)",
    "lookup(2)",
  ],
  [
    "unexpected_positional_argument",
    "@validate_call\ndef lookup(*,x:int=1): return x",
    "lookup(2)",
    "lookup(x=2)",
  ],
  [
    "needs_python_object",
    "class Record(BaseModel):\n    kind:type[BaseModel]",
    'Record.model_validate_json(\'{"kind":"BaseModel"}\')',
    "Record.model_validate({'kind':BaseModel})",
  ],
  [
    "no_such_attribute",
    "@dataclasses.dataclass(config=ConfigDict(validate_assignment=True))\nclass Record:\n    count:int\nrecord=Record(1)",
    "record.missing=2",
    "record.count=2",
  ],
] as const;
for (const [key, setup, bad, good] of apiCases) {
  const common =
    "import pydantic,pydantic_core\nfrom pydantic import BaseModel,ConfigDict,Field,TypeAdapter,dataclasses,validate_call\nassert (pydantic.__version__,pydantic_core.__version__)==('2.14.4','2.50.5')\n" +
    setup +
    "\n";
  await run(common + bad + "\n", key + "-before", true);
  const line = common.split("\n").length;
  const issue = issues.find(
    (d) =>
      d.path === file &&
      d.line === line &&
      d.source === "Pydantic" &&
      d.code === key &&
      !d.message.includes("input_value="),
  );
  const help = explained(issue, key);
  await run(
    common + good + "\nprint('case validated')\n",
    key + "-after",
    false,
  );
  assert(
    output.includes("case validated") &&
      !issues.some((d) => d.severity === "error"),
  );
  if (!help?.matched || help.documentation !== catalog.entries[key]?.url) {
    skipped.push(key);
    continue;
  }
  verified[key] = {
    before: sha(common + bad),
    after: sha(common + good),
    url: help.documentation!,
  };
}
for (const [key, bad, good, check] of usageCases) {
  const failing = usageImports + bad + "\n";
  const passing =
    usageImports + good + "\n" + check + "\nprint('case validated')\n";
  const status = await run(failing, key + "-before");
  const issue = issues.find(
    (d) =>
      d.source === "Pydantic" &&
      d.code === key &&
      d.path === file &&
      d.line >= usageImports.split("\n").length &&
      d.line < failing.split("\n").length,
  );
  const help = explained(issue, key);
  const corrected = await run(passing, key + "-after");
  if (
    status !== 1 ||
    corrected !== 0 ||
    !output.includes("case validated") ||
    issues.some((d) => d.severity === "error") ||
    !help?.matched ||
    help.documentation !== catalog.entries[key]?.url
  ) {
    skipped.push(key);
    console.log("unconfirmed", key, status, corrected, issue?.line);
    continue;
  }
  verified[key] = {
    before: sha(failing),
    after: sha(passing),
    url: help.documentation!,
  };
}
const alternate = [
  [
    "3.11.18",
    "typed-dict-version",
    "from typing import TypedDict",
    "from typing_extensions import TypedDict",
    "class Payload(TypedDict):\n    value:int\nadapter=TypeAdapter(Payload)\nassert adapter.validate_python({'value':'2'})=={'value':2}",
  ],
  [
    "3.15.2",
    "frozen_dict_type",
    "items='bad'",
    "items={'one':1}",
    "class Record(BaseModel):\n    data:frozendict\nassert Record(data=items).data=={'one':1}",
  ],
] as const;
for (const [version, key, bad, good, body] of alternate) {
  const runtimeRoot = path.resolve(".sreda/diagnostic-sources/python-runtimes");
  const override = process.env["SREDA_AUDIT_PY" + version.replaceAll(".", "_")];
  const folder = (await fs.readdir(runtimeRoot).catch(() => [])).find((n) =>
    n.startsWith("cpython-" + version + "-"),
  );
  const python =
    override ||
    (folder &&
      path.join(
        runtimeRoot,
        folder,
        process.platform === "win32" ? "python.exe" : "bin/python3",
      ));
  const distribution = deps + "-" + version;
  if (
    !python ||
    !(await fs.stat(distribution).then(
      (s) => s.isDirectory(),
      () => false,
    ))
  ) {
    skipped.push(key);
    continue;
  }
  ({ service, file } = await openProject(
    "python-" + version,
    python,
    distribution,
  ));
  const prefix =
    "import sys,pydantic,pydantic_core\nfrom pydantic import BaseModel,TypeAdapter\nassert (pydantic.__version__,pydantic_core.__version__)==('2.14.4','2.50.5')\nassert '.'.join(map(str,sys.version_info[:3]))=='" +
    version +
    "'\n";
  const before = prefix + bad + "\n" + body + "\n",
    after = prefix + good + "\n" + body + "\nprint('versioned case passed')\n";
  await run(before, key + "-before", true);
  const d = issues.find(
    (d) =>
      d.source === "Pydantic" &&
      d.code === key &&
      d.path === file &&
      d.line >= prefix.split("\n").length &&
      d.line < before.split("\n").length,
  );
  const help = explained(d, key);
  await run(after, key + "-after", false);
  assert(
    output.includes("versioned case passed") &&
      !issues.some((d) => d.severity === "error"),
  );
  if (help)
    verified[key] = {
      before: sha(before),
      after: sha(after),
      url: help.documentation!,
    };
  else skipped.push(key);
}
await fs.writeFile(
  path.join(audit, "pydantic-models.json"),
  JSON.stringify(
    {
      version: "2.14.4",
      core: "2.50.5",
      catalogRevision: catalog.version,
      guidanceSha: sha(await fs.readFile("src/shared/pydantic-help.ts")),
      usageSha: sha(
        await fs.readFile("scripts/diagnostics/pydantic-usage-cases.ts"),
      ),
      fixtureSha: sha(
        await fs.readFile("scripts/diagnostics/check-pydantic-models.ts"),
      ),
      verified,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
console.log(base, Object.keys(verified).length, skipped);
