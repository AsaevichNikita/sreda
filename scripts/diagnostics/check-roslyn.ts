import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execute } from "../../src/main/process";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";

// Small programs for the Microsoft Learn entries. Compile both revisions without executing them.
type Example = [code: string, before: string, after: string];
const method = (statements: string) =>
  "class App { static void Check() { " + statements + " } }";
const bodyCases: Example[] = [
  ["CS0029", 'int count = "four";', 'string count = "four";'],
  [
    "CS0103",
    "System.Console.WriteLine(count);",
    "int count = 1; System.Console.WriteLine(count);",
  ],
  ["CS0128", "int count = 1; int count = 2;", "int count = 1; count = 2;"],
  ["CS0131", "1 = 2;", "int value = 2;"],
  [
    "CS0133",
    "const int n = System.Environment.TickCount;",
    "int n = System.Environment.TickCount;",
  ],
  ["CS0136", "int n = 0; { int n = 1; }", "int n = 0; { n = 1; }"],
  [
    "CS0152",
    "switch (1) { case 1: break; case 1: break; }",
    "switch (1) { case 1: break; case 2: break; }",
  ],
  ["CS0159", "goto finished;", "goto finished; finished: return;"],
  [
    "CS0162",
    "return; System.Console.WriteLine(1);",
    "System.Console.WriteLine(1); return;",
  ],
  [
    "CS0165",
    "int n; System.Console.WriteLine(n);",
    "int n = 0; System.Console.WriteLine(n);",
  ],
  ["CS0168", "int count;", "int count = 1; System.Console.WriteLine(count);"],
  ["CS0173", 'var n = true ? 1 : "one";', 'object n = true ? 1 : "one";'],
  ["CS0177", "void Set(out int n) { }", "void Set(out int n) { n = 1; }"],
  ["CS0185", "int n = 0; lock (n) { }", "object gate = new(); lock (gate) { }"],
  [
    "CS0200",
    'string s = "a"; s.Length = 1;',
    'string s = "a"; int length = s.Length;',
  ],
  ["CS0201", "1 + 2;", "int sum = 1 + 2;"],
  [
    "CS0208",
    "System.Span<string> names = stackalloc string[1];",
    "System.Span<string> names = new string[1];",
  ],
  [
    "CS0219",
    "int count = 42;",
    "int count = 42; System.Console.WriteLine(count);",
  ],
  [
    "CS0231",
    "void Sum(params int[] values, int start) { }",
    "void Sum(int start, params int[] values) { }",
  ],
  ["CS0246", "MissingType item;", "object item;"],
  [
    "CS0266",
    "long n = 42; int small = n;",
    "long n = 42; int small = checked((int)n);",
  ],
  [
    "CS0269",
    "void Read(out int n){ System.Console.WriteLine(n); n = 1; }",
    "void Read(out int n){ n = 1; System.Console.WriteLine(n); }",
  ],
  ["CS0411", "void Use<T>() {} Use();", "void Use<T>() {} Use<int>();"],
  ["CS0428", "int Get() => 1; int n = Get;", "int Get() => 1; int n = Get();"],
  ["CS0815", "var n = null;", "string? n = null;"],
  ["CS0818", "var n;", "var n = 1;"],
  ["CS0819", "var x = 1, y = 2;", "int x = 1, y = 2;"],
  [
    "CS0841",
    "System.Console.WriteLine(n); int n=1;",
    "int n=1; System.Console.WriteLine(n);",
  ],
  ["CS1002", "int n = 1", "int n = 1;"],
  ["CS1501", "void Set(int x) {} Set(1,2);", "void Set(int x) {} Set(1);"],
  ["CS1503", 'void Set(int n) {} Set("1");', "void Set(int n) {} Set(1);"],
  [
    "CS1615",
    "int n=1; void Read(int i) {} Read(ref n);",
    "int n=1; void Read(int i) {} Read(n);",
  ],
  [
    "CS1620",
    "int n=1; void Add(ref int i){ i++; } Add(n);",
    "int n=1; void Add(ref int i){ i++; } Add(ref n);",
  ],
  [
    "CS1656",
    "foreach (int i in new[]{1}) { i++; }",
    "foreach (int i in new[]{1}) { System.Console.WriteLine(i + 1); }",
  ],
  ["CS1737", "void Set(int x = 0, int y) {}", "void Set(int y, int x = 0) {}"],
  [
    "CS1996",
    "async System.Threading.Tasks.Task Wait(){ lock(new object()){ await System.Threading.Tasks.Task.Yield(); } }",
    "async System.Threading.Tasks.Task Wait(){ await System.Threading.Tasks.Task.Yield(); }",
  ],
  [
    "CS4014",
    "async System.Threading.Tasks.Task Wait(){ System.Threading.Tasks.Task.Delay(10); await System.Threading.Tasks.Task.Yield(); }",
    "async System.Threading.Tasks.Task Wait(){ await System.Threading.Tasks.Task.Delay(10); await System.Threading.Tasks.Task.Yield(); }",
  ],
  [
    "CS8600",
    "string? s = null; string text = s;",
    "string? s = null; string text = s ?? string.Empty;",
  ],
  [
    "CS8602",
    "string? s = null; int n = s.Length;",
    "string? s = null; int n = s?.Length ?? 0;",
  ],
  [
    "CS8603",
    "string Get(string? s) => s;",
    "string Get(string? s) => s ?? string.Empty;",
  ],
  [
    "CS8604",
    "void Use(string s){} string? s=null; Use(s);",
    "void Use(string s){} string? s=null; if(s != null) Use(s);",
  ],
];
const examples: Example[] = bodyCases.map(([code, before, after]) => [
  code,
  method(before),
  method(after),
]);
// Each correction keeps a usable declaration or expression. These groups have
// code-specific corrective guidance in Microsoft's compiler-message catalog.
const arrayCases: Example[] = [
  [
    "CS0022",
    "int[,] grid = {{1}}; int cell = grid[0];",
    "int[,] grid = {{1}}; int cell = grid[0, 0];",
  ],
  ["CS0248", "int[] samples = new int[-2];", "int[] samples = new int[2];"],
  [
    "CS0251",
    "int[] samples = {3, 5}; int last = samples[-1];",
    "int[] samples = {3, 5}; int last = samples[^1];",
  ],
  ["CS0270", "int[2] values;", "int[] values = new int[2];"],
  ["CS0611", "System.TypedReference[] values;", "object[] values;"],
  [
    "CS0623",
    "int[][] rows = new int[][] {{2, 3}};",
    "int[][] rows = new int[][] {new[] {2, 3}};",
  ],
  [
    "CS0719",
    "System.Math[] functions;",
    "System.Func<double, double>[] functions = {System.Math.Sqrt};",
  ],
  ["CS0820", "var sizes = {1, 2};", "var sizes = new[] {1, 2};"],
  [
    "CS0826",
    "var points = new[] {new {X = 1, Y = 2}, new {Row = 3, Column = 4}};",
    "var points = new[] {new {X = 1, Y = 2}, new {X = 3, Y = 4}};",
  ],
  ["CS0846", "int[,] grid = {1, 2};", "int[,] grid = {{1, 2}};"],
  ["CS1586", "int[] values = new int[];", "int[] values = new int[0];"],
  [
    "CS1920",
    "var values = new System.Collections.Generic.List<int> {{}};",
    "var values = new System.Collections.Generic.List<int> {0};",
  ],
  [
    "CS1922",
    "var random = new System.Random { 1 };",
    "var random = new System.Random(1);",
  ],
  [
    "CS1950",
    'var sizes = new System.Collections.Generic.List<int> {"12"};',
    "var sizes = new System.Collections.Generic.List<int> {12};",
  ],
  [
    "CS9174",
    "System.DateTime value = [2026, 2, 1];",
    "System.DateTime value = new(2026, 2, 1);",
  ],
  ["CS9176", "var values = [3, 5];", "int[] values = [3, 5];"],
  ["CS9212", "int[] tail = [1, ..2];", "int[] tail = [1, 2];"],
];
const partialTypes: Example[] = [
  [
    "CS0260",
    "class Screen {} partial class Screen {}",
    "partial class Screen {} partial class Screen {}",
  ],
  [
    "CS0261",
    "partial class Pane {} partial struct Pane {}",
    "partial struct Pane {} partial struct Pane {}",
  ],
  [
    "CS0262",
    "public partial class Log {} internal partial class Log {}",
    "public partial class Log {} public partial class Log {}",
  ],
  [
    "CS0263",
    "partial class Data : System.Exception {} partial class Data : System.Attribute {}",
    "partial class Data : System.Exception {} partial class Data {}",
  ],
  [
    "CS0264",
    "partial class Page<T> {} partial class Page<U> {}",
    "partial class Page<T> {} partial class Page<T> {}",
  ],
  [
    "CS0265",
    "partial class Page<T> where T : struct {} partial class Page<T> where T : class {}",
    "partial class Page<T> where T : class {} partial class Page<T> where T : class {}",
  ],
  ["CS0267", "partial public class Pane {}", "public partial class Pane {}"],
  [
    "CS0751",
    "class Pane { partial void Paint(); }",
    "partial class Pane { partial void Paint(); }",
  ],
  [
    "CS1067",
    "partial interface IStream<out T> {} partial interface IStream<T> {}",
    "partial interface IStream<out T> {} partial interface IStream<out T> {}",
  ],
  [
    "CS0755",
    "static partial class E { static partial void Visit(this string s); static partial void Visit(string s) {} }",
    "static partial class E { static partial void Visit(this string s); static partial void Visit(this string s) {} }",
  ],
  [
    "CS8663",
    "partial struct Data { readonly partial void Read(); partial void Read() {} }",
    "partial struct Data { readonly partial void Read(); readonly partial void Read() {} }",
  ],
  [
    "CS8863",
    "partial record Item(int Count); partial record Item(string Name);",
    "partial record Item(int Count); partial record Item { public string Name { get; init; } = string.Empty; }",
  ],
];
const partialMembers: Example[] = [
  ["CS0501", "void Paint();", "void Paint() {}"],
  [
    "CS0756",
    "partial void Paint(); partial void Paint();",
    "partial void Paint(); partial void Paint() {}",
  ],
  [
    "CS0757",
    "partial void Paint(); partial void Paint() {} partial void Paint() {}",
    "partial void Paint(); partial void Paint() {}",
  ],
  [
    "CS0759",
    "partial void Paint() {}",
    "partial void Paint(); partial void Paint() {}",
  ],
  [
    "CS0761",
    "partial void Read<T>() where T : class; partial void Read<T>() where T : struct {}",
    "partial void Read<T>() where T : class; partial void Read<T>() where T : class {}",
  ],
  [
    "CS0762",
    "partial void Paint(); System.Action Callback() => Paint;",
    "partial void Paint(); partial void Paint() {} System.Action Callback() => Paint;",
  ],
  [
    "CS0763",
    "static partial void Paint(); partial void Paint() {}",
    "static partial void Paint(); static partial void Paint() {}",
  ],
  [
    "CS0764",
    "unsafe partial void Read(); partial void Read() {}",
    "unsafe partial void Read(); unsafe partial void Read() {}",
  ],
  [
    "CS8142",
    "partial void Read((int x, int y) point); partial void Read((int a, int b) point) {}",
    "partial void Read((int x, int y) point); partial void Read((int x, int y) point) {}",
  ],
  [
    "CS8795",
    "public partial void Paint();",
    "public partial void Paint(); public partial void Paint() {}",
  ],
  [
    "CS8796",
    "partial int Count(); partial int Count() => 1;",
    "private partial int Count(); private partial int Count() => 1;",
  ],
  [
    "CS8797",
    "partial void Count(out int n); partial void Count(out int n) { n = 1; }",
    "private partial void Count(out int n); private partial void Count(out int n) { n = 1; }",
  ],
  [
    "CS8798",
    "virtual partial void Paint(); virtual partial void Paint() {}",
    "protected virtual partial void Paint(); protected virtual partial void Paint() {}",
  ],
  [
    "CS8799",
    "public partial void Paint(); private partial void Paint() {}",
    "public partial void Paint(); public partial void Paint() {}",
  ],
  [
    "CS8800",
    "public virtual partial void Paint(); public partial void Paint() {}",
    "public virtual partial void Paint(); public virtual partial void Paint() {}",
  ],
  [
    "CS8817",
    "private partial int Count(); private partial long Count() => 1;",
    "private partial int Count(); private partial int Count() => 1;",
  ],
  [
    "CS8818",
    "int n; private partial ref int Value(); private partial int Value() => n;",
    "int n; private partial ref int Value(); private partial ref int Value() => ref n;",
  ],
  [
    "CS9248",
    "public partial int Count { get; }",
    "public partial int Count { get; } public partial int Count => 1;",
  ],
  [
    "CS9249",
    "public partial int Count => 1;",
    "public partial int Count { get; } public partial int Count => 1;",
  ],
  [
    "CS9250",
    "public partial int Count { get; } public partial int Count { get; }",
    "public partial int Count { get; } public partial int Count => 1;",
  ],
  [
    "CS9251",
    "public partial int Count { get; } public partial int Count => 1; public partial int Count => 2;",
    "public partial int Count { get; } public partial int Count => 2;",
  ],
  [
    "CS9253",
    "public partial int Count { get; } public partial int Count { get => 1; set {} }",
    "public partial int Count { get; set; } public partial int Count { get => 1; set {} }",
  ],
  [
    "CS9255",
    "public partial int Count { get; } public partial long Count => 1;",
    "public partial int Count { get; } public partial int Count => 1;",
  ],
  [
    "CS9257",
    "public required partial string Name { get; set; } public partial string Name { get => field; set => field = value; }",
    "public required partial string Name { get; set; } public required partial string Name { get => field; set => field = value; }",
  ],
];
const groupedCodes = new Set(
  [...arrayCases, ...partialTypes, ...partialMembers].map(([code]) => code),
);
for (const [code, before, after] of arrayCases)
  examples.push([code, method(before), method(after)]);
examples.push(...partialTypes);
for (const [code, before, after] of partialMembers)
  examples.push([
    code,
    "partial class Page { " + before + " }",
    "partial class Page { " + after + " }",
  ]);
examples.push(
  // Complete programs for Learn articles whose correction is a member excerpt
  // or relies on scaffolding that has additional errors in the current SDK.
  [
    "CS0119",
    "class Screen { System.Type Describe() => Screen; }",
    "class Screen { System.Type Describe() => typeof(Screen); }",
  ],
  [
    "CS0150",
    method("int width = 2; int[] row = new int[width] {3, 5};"),
    method(
      "int width = 2; int[] row = new int[width]; row[0] = 3; row[1] = 5;",
    ),
  ],
  [
    "CS0179",
    "class Unit { public extern int Size() => 1; }",
    "class Unit { public int Size() => 1; }",
  ],
  [
    "CS1023",
    method("bool enabled = true; if (enabled) int value = 1;"),
    method("bool enabled = true; if (enabled) { int value = 1; }"),
  ],
  [
    "CS1955",
    "class Unit { public int Size { get; } = 1; int Read() => Size(); }",
    "class Unit { public int Size { get; } = 1; int Read() => Size; }",
  ],
  [
    "CS0507",
    "class Base { protected virtual int Read() => 1; } class Page : Base { public override int Read() => 2; }",
    "class Base { protected virtual int Read() => 1; } class Page : Base { protected override int Read() => 2; }",
  ],
  [
    "CS1736",
    "class Clock { int Read(int tick = System.Environment.TickCount) => tick; }",
    "class Clock { int Read(int? tick = null) => tick ?? System.Environment.TickCount; }",
  ],
  [
    "CS8146",
    "class Page { int fieldValue; ref int Value { set => fieldValue = value; } }",
    "class Page { int fieldValue; ref int Value => ref fieldValue; }",
  ],
  [
    "CS8147",
    "class Page { int fieldValue; ref int Value { get => ref fieldValue; set => fieldValue = value; } }",
    "class Page { int fieldValue; ref int Value => ref fieldValue; }",
  ],
  [
    "CS8152",
    "interface I { ref readonly int Read(); } class Data : I { int n; public int Read() => n; }",
    "interface I { ref readonly int Read(); } class Data : I { int n; public ref readonly int Read() => ref n; }",
  ],
  [
    "CS8158",
    "struct Point { public int X; } class A { ref int Read(Point p) { ref Point r = ref p; return ref r.X; } }",
    "struct Point { public int X; } class A { int Read(Point p) { ref Point r = ref p; return r.X; } }",
  ],
  [
    "CS8172",
    method("int[] row = {2}; ref int item = row[0]; item++;"),
    method("int[] row = {2}; ref int item = ref row[0]; item++;"),
  ],
  [
    "CS9043",
    "class Page { int n; public required ref readonly int Size => ref n; }",
    "class Page { int n; public required int Size { get => n; init => n = value; } }",
  ],
  [
    "CS0191",
    "class A { readonly int value; void Set(){ value = 5; } }",
    "class A { readonly int value; public A(){ value = 5; } }",
  ],
  [
    "CS0050",
    "class Item {} public class A { public Item Get()=>new(); }",
    "public class Item {} public class A { public Item Get()=>new(); }",
  ],
  [
    "CS0051",
    "class Item {} public class A { public void Add(Item x) {} }",
    "public class Item {} public class A { public void Add(Item x) {} }",
  ],
  [
    "CS0102",
    "class A { int n; string n; }",
    "class A { int n; string? name; }",
  ],
  [
    "CS0111",
    "class A { void F() {} void F() {} }",
    "class A { void F() {} void F(int n) {} }",
  ],
  [
    "CS0115",
    "class A { public override void Run(){} }",
    "class A { public virtual void Run(){} }",
  ],
  [
    "CS0120",
    "class A {int value; static int Get() => value;}",
    "class A {int value; int Get() => value;}",
  ],
  [
    "CS0161",
    "class A { int F(bool b){ if (b) return 1; } }",
    "class A { int F(bool b){ if (b) return 1; return 0; } }",
  ],
  [
    "CS0236",
    "class A { int x = 1; int y = x; }",
    "class A { int x = 1; int y; public A(){y=x;} }",
  ],
  [
    "CS0509",
    "sealed class Base {} class Child : Base {}",
    "class Base {} class Child : Base {}",
  ],
  [
    "CS0513",
    "class A { public abstract void Run(); }",
    "abstract class A { public abstract void Run(); }",
  ],
  [
    "CS0534",
    "abstract class A {public abstract void F();} class B:A {}",
    "abstract class A {public abstract void F();} class B:A {public override void F() {}}",
  ],
  [
    "CS0535",
    "interface I {void F();} class A:I {}",
    "interface I {void F();} class A:I {public void F() {}}",
  ],
  ["CS0542", "class A {int A;}", "class A {int Value;}"],
  [
    "CS8618",
    "class A { public string Name {get; set;} }",
    'class A { public string Name {get; set;} = ""; }',
  ],
);
const audit = path.resolve(".sreda/diagnostic-audit");
const documentation = path.resolve(".sreda/diagnostic-sources/dotnet-docs");
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const inputs = async () =>
  Object.fromEntries(
    await Promise.all(
      [
        "scripts/diagnostics/check-roslyn.ts",
        "src/main/diagnostics.ts",
        "src/main/diagnostic-catalog.ts",
        "src/shared/diagnostic-help.ts",
        "resources/diagnostics/roslyn.json",
      ].map(async (file) => [file, hash(await fs.readFile(file))]),
    ),
  );
const startInputs = await inputs();
const catalog = JSON.parse(
  await fs.readFile("resources/diagnostics/roslyn.json", "utf8"),
);
const revision = await execute(
  "git",
  ["-C", documentation, "rev-parse", "HEAD"],
  process.cwd(),
);
if (revision.stdout.trim() !== catalog.version)
  throw new Error("Microsoft Learn and the installed catalog differ.");
const included = new Set(examples.map(([code]) => code));
const pairedArticles = new Set<string>();
for (const section of ["misc", "language-reference/compiler-messages"]) {
  const directory = path.join(documentation, "docs/csharp", section);
  for (const page of await fs.readdir(directory)) {
    if (!/^cs\d{4}\.md$/.test(page)) continue;
    const code = page.slice(0, -3).toUpperCase();
    if (included.has(code) || !catalog.entries[code]) continue;
    const md = await fs.readFile(path.join(directory, page), "utf8");
    const blocks = [
      ...md.matchAll(/^\x60{3}(?:cs|csharp)[ \t]*\r?\n([\s\S]*?)^\x60{3}/gm),
    ];
    for (const block of blocks) {
      const before = block[1],
        lines = before.split(/\r?\n/);
      const corrected = [...lines];
      let changed = false;
      for (let i = 1; i + 1 < lines.length; i++) {
        if (
          !/^\s*\/\/\s*(?:try|use) (?:the following (?:line|definition)|this line) instead\b/i.test(
            lines[i],
          )
        )
          continue;
        const next = /^(\s*)\/\/\s?(.+)$/.exec(lines[i + 1]);
        if (
          !next ||
          !lines[i - 1].trim() ||
          lines[i - 1].trimStart().startsWith("//")
        )
          continue;
        corrected[i - 1] = next[1] + next[2];
        changed = true;
      }
      if (!changed) continue;
      examples.push([code, before, corrected.join("\n")]);
      included.add(code);
      break;
    }
    if (included.has(code)) continue;
    // Some articles publish two complete programs. Accept adjacent examples
    // only when the intervening prose actually introduces a correction.
    for (let i = 1; i < blocks.length; i++) {
      const previous = blocks[i - 1],
        next = blocks[i];
      const prose = md
        .slice(previous.index + previous[0].length, next.index)
        .trim();
      if (
        !/\b(?:to (?:fix|correct|resolve) (?:this|the) error|(?:will |can |also )?(?:corrects?|fixes|resolves) (?:this|the) error|(?:can|could) (?:also )?be fixed)\b/i.test(
          prose,
        ) ||
        /(?:generates|produces|causes) CS\d{4}[:.]?\s*$/i.test(prose)
      )
        continue;
      examples.push([code, previous[1], next[1]]);
      pairedArticles.add(code);
      included.add(code);
      break;
    }
  }
}
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "roslyn-"));
const sdks = await execute("dotnet", ["--list-sdks"], root);
const sdk = [...sdks.stdout.matchAll(/^(\d+\.\d+\.\d+) \[(.+)\]\s*$/gm)].at(-1);
if (!sdk)
  throw new Error("A released .NET SDK with reference assemblies is required.");
const csc = path.join(sdk[2], sdk[1], "Roslyn/bincore/csc.dll");
const packs = path.join(sdk[2], "../packs/Microsoft.NETCore.App.Ref");
const major = sdk[1].split(".")[0];
const pack = (await fs.readdir(packs))
  .filter((s) => s.startsWith(major + "."))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
  .at(-1);
if (!pack)
  throw new Error("The installed SDK has no matching .NET reference pack.");
const ref = path.join(packs, pack, "ref", "net" + major + ".0");
const assemblies = (await fs.readdir(ref)).filter((f) => f.endsWith(".dll"));
await fs.writeFile(
  path.join(root, "references.rsp"),
  assemblies.map((f) => '-reference:"' + path.join(ref, f) + '"').join("\n"),
);
const verified: Record<
  string,
  {
    url: string;
    before: string;
    after: string;
    line: number;
    column: number;
    severity: string;
  }
> = {};
const skipped: Record<string, string> = {};
async function check([code, before, after]: Example) {
  const cwd = path.join(root, code);
  await fs.mkdir(cwd);
  const file = path.join(cwd, "Program.cs");
  let target = "library";
  async function compile(text: string) {
    await fs.writeFile(file, text);
    const run = await execute(
      "dotnet",
      [
        csc,
        "-noconfig",
        "-nostdlib",
        "-nologo",
        "-nullable:enable",
        "-unsafe",
        "-target:" + target,
        "@../references.rsp",
        file,
      ],
      cwd,
    );
    return {
      status: run.code,
      items: parseDiagnostics(run.stdout + "\n" + run.stderr, cwd),
    };
  }
  let bad = await compile(before);
  if (bad.items.some((d) => d.code === "CS8805")) {
    target = "exe";
    bad = await compile(before);
  }
  let good = await compile(after);
  const sourceLines = before.split(/\r?\n/);
  const issue = bad.items.find(
      (d) =>
        d.code === code &&
        d.path === file &&
        d.line > 0 &&
        d.line <= sourceLines.length &&
        d.column > 0 &&
        d.column <= sourceLines[d.line - 1].length + 1,
    ),
    ref = issue?.reference;
  // Some pages show only the replacement statement after the full broken
  // program. Apply it at the compiler's line and retain the enclosing program.
  if (issue && good.status !== 0 && pairedArticles.has(code)) {
    const replacement = after.trim();
    const lines = [...sourceLines];
    const index = issue.line - 1;
    if (
      /^[^{}\r\n]+;$/.test(replacement) &&
      /^\s*[^{}\/]+;\s*(?:\/\/.*)?$/.test(lines[index])
    ) {
      lines[index] = /^\s*/.exec(lines[index])![0] + replacement;
      after = lines.join("\n");
      good = await compile(after);
    }
  }
  const help = issue && diagnosticHelp(issue);
  if (!issue)
    skipped[code] = "compiler did not report this code at a source location";
  else if (
    !ref ||
    !help?.matched ||
    !diagnosticHelp(issue, "en")?.matched ||
    !catalog.entries[code] ||
    ref.url !== catalog.entries[code].url ||
    ((pairedArticles.has(code) || groupedCodes.has(code)) &&
      !ref.action &&
      !help.action)
  )
    skipped[code] = "no matching explanation, source or corrective guidance";
  else if (good.status !== 0 || good.items.some((d) => d.code === code))
    skipped[code] = "corrected case still fails";
  else
    verified[code] = {
      before: hash(before),
      after: hash(after),
      url: ref.url,
      line: issue.line,
      column: issue.column,
      severity: issue.severity,
    };
}
for (let i = 0; i < examples.length; i += 3)
  await Promise.all(examples.slice(i, i + 3).map(check));
if (JSON.stringify(startInputs) !== JSON.stringify(await inputs()))
  throw new Error("Sreda changed during Roslyn verification");
await fs.writeFile(
  path.join(audit, "roslyn.json"),
  JSON.stringify(
    {
      sdk: sdk[1],
      revision: catalog.version,
      inputs: startInputs,
      verified,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Roslyn:",
  Object.keys(verified).length,
  "reproduced and cleared.",
  skipped,
);
