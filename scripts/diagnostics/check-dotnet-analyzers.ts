import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { ProjectService } from "../../src/main/project";
import { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { analyzerAdviceRu } from "../../src/shared/dotnet-analyzer-help";
import { emptyArrayFix } from "../../src/shared/dotnet-analyzer-fix";
import type { Diagnostic } from "../../src/shared/types";

// Each key refers to the corresponding Microsoft Learn rule. Keep both
// programs compilable, with the same usable API unless the rule concerns it.
const cases = [
  [
    "CA1805",
    "private int value=0; public int Get()=>value;",
    "private int value; public int Get()=>value;",
  ],
  [
    "CA1813",
    "public class MarkerAttribute:Attribute{}",
    "public sealed class MarkerAttribute:Attribute{}",
  ],
  [
    "CA1819",
    "public int[] Values {get;}=Array.Empty<int>();",
    "public IReadOnlyList<int> Values {get;}=Array.Empty<int>();",
  ],
  ["CA1821", "~Probe(){}", "// The type owns no unmanaged resource."],
  ["CA1822", "public int Size()=>1;", "public static int Size()=>1;"],
  [
    "CA1825",
    "public static int[] Values()=>new int[0];",
    "public static int[] Values()=>global::System.Array.Empty<int>();",
  ],
  [
    "CA1826",
    "public static int Head(IReadOnlyList<int> seq)=>seq.First();",
    "public static int Head(IReadOnlyList<int> seq)=>seq[0];",
  ],
  [
    "CA1827",
    "public static bool HasItems(IEnumerable<int> seq)=>seq.Count()>0;",
    "public static bool HasItems(IEnumerable<int> seq)=>seq.Any();",
  ],
  [
    "CA1829",
    "public static int Size(int[] seq)=>seq.Count();",
    "public static int Size(int[] seq)=>seq.Length;",
  ],
  [
    "CA1830",
    "public static void Add(StringBuilder b,int n)=>b.Append(n.ToString());",
    "public static void Add(StringBuilder b,int n)=>b.Append(n);",
  ],
  [
    "CA1831",
    "public static ReadOnlySpan<char> Tail(string s)=>s[1..];",
    "public static ReadOnlySpan<char> Tail(string s)=>s.AsSpan(1);",
  ],
  [
    "CA1832",
    "public static ReadOnlySpan<int> Tail(int[] a)=>a[1..];",
    "public static ReadOnlySpan<int> Tail(int[] a)=>a.AsSpan(1);",
  ],
  [
    "CA1833",
    "public static Span<int> Tail(int[] a)=>a[1..];",
    "public static Span<int> Tail(int[] a)=>a.AsSpan(1);",
  ],
  [
    "CA1834",
    'public static void Add(StringBuilder b)=>b.Append("x");',
    "public static void Add(StringBuilder b)=>b.Append('x');",
  ],
  [
    "CA1835",
    "public static async Task<int> Read(Stream s,byte[] b)=>await s.ReadAsync(b,0,b.Length);",
    "public static async Task<int> Read(Stream s,byte[] b)=>await s.ReadAsync(b.AsMemory());",
  ],
  [
    "CA1836",
    "public static bool Empty(ConcurrentQueue<int> q)=>q.Count==0;",
    "public static bool Empty(ConcurrentQueue<int> q)=>q.IsEmpty;",
  ],
  [
    "CA1837",
    "public static int Id()=>Process.GetCurrentProcess().Id;",
    "public static int Id()=>Environment.ProcessId;",
  ],
  [
    "CA1839",
    "public static string File()=>Process.GetCurrentProcess().MainModule!.FileName;",
    "public static string? File()=>Environment.ProcessPath;",
  ],
  [
    "CA1840",
    "public static int Id()=>Thread.CurrentThread.ManagedThreadId;",
    "public static int Id()=>Environment.CurrentManagedThreadId;",
  ],
  [
    "CA1841",
    "public static bool Has(Dictionary<int,string> d,int n)=>d.Keys.Contains(n);",
    "public static bool Has(Dictionary<int,string> d,int n)=>d.ContainsKey(n);",
  ],
  [
    "CA1842",
    "public static async Task Join(Task t)=>await Task.WhenAll(t);",
    "public static async Task Join(Task t)=>await t;",
  ],
  [
    "CA1843",
    "public static void Join(Task t)=>Task.WaitAll(t);",
    "public static void Join(Task t)=>t.Wait();",
  ],
  [
    "CA1846",
    "public static bool Parse(string s,out int value)=>int.TryParse(s.Substring(1),out value);",
    "public static bool Parse(string s,out int value)=>int.TryParse(s.AsSpan(1),out value);",
  ],
  [
    "CA1847",
    'public static bool Has(string s)=>s.Contains("x");',
    "public static bool Has(string s)=>s.Contains('x');",
  ],
  [
    "CA1853",
    "public static void Drop(Dictionary<int,int> d,int k){if(d.ContainsKey(k)) d.Remove(k);}",
    "public static void Drop(Dictionary<int,int> d,int k){d.Remove(k);}",
  ],
  [
    "CA1854",
    "public static int Find(Dictionary<int,int> d,int k)=>d.ContainsKey(k)?d[k]:-1;",
    "public static int Find(Dictionary<int,int> d,int k)=>d.TryGetValue(k,out var value)?value:-1;",
  ],
  [
    "CA1855",
    "public static void Reset(Span<byte> buffer)=>buffer.Fill(0);",
    "public static void Reset(Span<byte> buffer)=>buffer.Clear();",
  ],
  [
    "CA1858",
    'public static bool Prefix(string s)=>s.IndexOf("a",StringComparison.Ordinal)==0;',
    'public static bool Prefix(string s)=>s.StartsWith("a",StringComparison.Ordinal);',
  ],
  [
    "CA1860",
    "public static bool HasItems(int[] a)=>a.Any();",
    "public static bool HasItems(int[] a)=>a.Length!=0;",
  ],
  [
    "CA1864",
    "public static void Add(Dictionary<int,int> d,int k){if(!d.ContainsKey(k))d.Add(k,k);}",
    "public static void Add(Dictionary<int,int> d,int k){d.TryAdd(k,k);}",
  ],
  [
    "CA1868",
    "public static void Add(HashSet<int> s,int k){if(!s.Contains(k))s.Add(k);}",
    "public static void Add(HashSet<int> s,int k){s.Add(k);}",
  ],
  [
    "CA1002",
    "public List<int> Values {get;}=new();",
    "public System.Collections.ObjectModel.Collection<int> Values {get;}=new();",
  ],
  [
    "CA1008",
    "public enum Status{Ready=1}",
    "public enum Status{None=0,Ready=1}",
  ],
  [
    "CA1012",
    "public abstract class Parent{public Parent(){}}",
    "public abstract class Parent{protected Parent(){}}",
  ],
  ["CA1024", "public int GetCount()=>42;", "public int Count=>42;"],
  [
    "CA1031",
    "public static void TryRead(Stream s){try{s.ReadByte();}catch(Exception){}}",
    "public static void TryRead(Stream s){try{s.ReadByte();}catch(IOException){}}",
  ],
  [
    "CA1032",
    "public class ProbeException:Exception{}",
    "public class ProbeException:Exception{public ProbeException(){} public ProbeException(string s):base(s){} public ProbeException(string s,Exception e):base(s,e){}}",
  ],
  [
    "CA1044",
    "private int value; public int Value{set=>this.value=value;}",
    "private int value; public int Value{get=>value;set=>this.value=value;}",
  ],
  ["CA1051", "public int Value;", "public int Value{get;set;}"],
  [
    "CA1062",
    "public static int Size(string s)=>s.Length;",
    "public static int Size(string s){ArgumentNullException.ThrowIfNull(s);return s.Length;}",
  ],
  [
    "CA1069",
    "public enum Mode{Idle=0,Ready=1,Active=1}",
    "public enum Mode{Idle=0,Ready=1,Active=Ready}",
  ],
  [
    "CA1304",
    "public static string Normalize(string text)=>text.ToLower();",
    "public static string Normalize(string text)=>text.ToLower(System.Globalization.CultureInfo.CurrentCulture);",
  ],
  [
    "CA1305",
    "public static string Format(decimal price)=>price.ToString();",
    "public static string Format(decimal price)=>price.ToString(System.Globalization.CultureInfo.InvariantCulture);",
  ],
  [
    "CA1307",
    "public static bool Has(string s,string t)=>s.Contains(t);",
    "public static bool Has(string s,string t)=>s.Contains(t,StringComparison.Ordinal);",
  ],
  [
    "CA1309",
    "public static bool Equal(string s,string t)=>string.Equals(s,t,StringComparison.CurrentCulture);",
    "public static bool Equal(string s,string t)=>string.Equals(s,t,StringComparison.Ordinal);",
  ],
  [
    "CA1310",
    "public static bool Starts(string s,string t)=>s.StartsWith(t);",
    "public static bool Starts(string s,string t)=>s.StartsWith(t,StringComparison.CurrentCulture);",
  ],
  [
    "CA1311",
    "public static string Normalize(string s)=>s.ToUpper();",
    "public static string Normalize(string s)=>s.ToUpper(System.Globalization.CultureInfo.CurrentCulture);",
  ],
  [
    "CA2007",
    "public static async Task Join(Task t)=>await t;",
    "public static async Task Join(Task t)=>await t.ConfigureAwait(false);",
  ],
  [
    "CA2016",
    "public static async Task Later(CancellationToken token)=>await Task.Delay(20);",
    "public static async Task Later(CancellationToken token)=>await Task.Delay(20,token);",
  ],
  [
    "CA2018",
    "public static void Copy(int[] a,int[] b)=>Buffer.BlockCopy(a,0,b,0,a.Length);",
    "public static void Copy(int[] a,int[] b)=>Buffer.BlockCopy(a,0,b,0,Buffer.ByteLength(a));",
  ],
  [
    "CA2019",
    "[ThreadStatic] private static int value=2; public static int Get()=>value;",
    "[ThreadStatic] private static int? value; public static int Get()=>value??=2;",
  ],
  [
    "CA2021",
    "public static IEnumerable<string> Strings(int[] a)=>a.OfType<string>();",
    "public static IEnumerable<string> Strings(int[] a)=>a.Select(n=>n.ToString());",
  ],
  [
    "CA2022",
    "public static void Fill(Stream s,byte[] b){s.Read(b,0,b.Length);}",
    "public static void Fill(Stream s,byte[] b){s.ReadExactly(b);}",
  ],
  [
    "CA2200",
    "public static void Read(Stream s){try{s.ReadByte();}catch(IOException e){throw e;}}",
    "public static void Read(Stream s){try{s.ReadByte();}catch(IOException){throw;}}",
  ],
  [
    "CA2201",
    'public static void Check(bool ready){if(!ready)throw new Exception("Not ready");}',
    'public static void Check(bool ready){if(!ready)throw new InvalidOperationException("Not ready");}',
  ],
  [
    "CA2208",
    'public static void Require(string name){if(name==null)throw new ArgumentNullException("unknown");}',
    "public static void Require(string name){if(name==null)throw new ArgumentNullException(nameof(name));}",
  ],
  [
    "CA2211",
    "public static int Counter;",
    "public static int Counter{get;set;}",
  ],
  [
    "CA2250",
    "public static void Check(CancellationToken token){if(token.IsCancellationRequested)throw new OperationCanceledException(token);}",
    "public static void Check(CancellationToken token){token.ThrowIfCancellationRequested();}",
  ],
] as const;

const audit = path.resolve(".sreda/diagnostic-audit");
const documentation = path.resolve(".sreda/diagnostic-sources/dotnet-docs");
const catalogFile = await fs.readFile(
  "resources/diagnostics/dotnet-analyzers.json",
);
const catalog = JSON.parse(catalogFile.toString());
const revision = execFileSync(
  "git",
  ["-C", documentation, "rev-parse", "HEAD"],
  { encoding: "utf8" },
).trim();
assert.equal(revision, catalog.version);
const sdk = execFileSync("dotnet", ["--version"], { encoding: "utf8" }).trim();
assert.match(sdk, /^\d+\.\d+\.\d+$/);
const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "dotnet-analyzers-"));
const csproj = path.join(root, "Analyzers.csproj");
await fs.writeFile(
  csproj,
  '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net' +
    sdk.split(".")[0] +
    ".0</TargetFramework><EnableNETAnalyzers>true</EnableNETAnalyzers><Nullable>enable</Nullable></PropertyGroup></Project>",
);
await fs.writeFile(
  path.join(root, ".editorconfig"),
  [
    "root=true",
    "[*.cs]",
    "dotnet_analyzer_diagnostic.severity = none",
    ...cases.map(([code]) => "dotnet_diagnostic." + code + ".severity = none"),
    ...cases.flatMap(([code]) => [
      "[" + code + ".cs]",
      "dotnet_diagnostic." + code + ".severity = warning",
    ]),
    "",
  ].join("\n"),
);
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "ru",
  fontSize: 14,
  recent: [],
  tools: {},
}));
const output: string[] = [];
let diagnostics: Diagnostic[] = [];
const project = new ProjectService(
  await inspectWorkspace(root),
  tools,
  (event) => {
    if (event.type === "output") output.push(event.text);
    if (event.type === "diagnostics") diagnostics = event.items;
  },
);
const header =
  "using System; using System.IO; using System.Text; using System.Linq; using System.Diagnostics; using System.Collections.Generic; using System.Collections.Concurrent; using System.Threading; using System.Threading.Tasks;";
const source = (code: string, body: string) =>
  [
    header,
    "namespace Case" + code + ";",
    "public class Probe {",
    body,
    "}",
    "",
  ].join("\n");
const seen = new Set<string>();
const verified: Record<
  string,
  { before: string; after: string; url: string; language: string }
> = {};
const skipped: Record<string, string> = {};
const assembly: string[] = [];
const originalProject = await fs.readFile(csproj, "utf8");
for (const language of ["default", "12"]) {
  const examples =
    language === "default"
      ? cases
      : cases.filter(([code]) => code === "CA1842" || code === "CA1843");
  if (language !== "default") {
    await fs.writeFile(
      csproj,
      originalProject.replace(
        "</PropertyGroup>",
        "<LangVersion>12</LangVersion></PropertyGroup>",
      ),
    );
  }
  seen.clear();
  for (const [phase, offset] of [
    ["before", 1],
    ["after", 2],
  ] as const) {
    for (const item of examples)
      await fs.writeFile(
        path.join(root, item[0] + ".cs"),
        source(item[0], item[offset]),
      );
    output.length = 0;
    const build = await project.build("Analyzers");
    assert.deepEqual(diagnostics, build.diagnostics);
    await fs.writeFile(
      path.join(root, language + "-" + phase + ".log"),
      output.join(""),
    );
    await fs.writeFile(
      path.join(root, language + "-" + phase + ".json"),
      JSON.stringify(diagnostics, null, 2),
    );
    assert.equal(build.code, 0, output.join("").slice(-3000));
    assembly.push(
      sha(
        await fs.readFile(
          path.join(root, ".sreda/build/Analyzers/Analyzers.dll"),
        ),
      ),
    );
    for (const [code, bad, good] of examples) {
      const item = diagnostics.find(
        (d) => d.path === path.join(root, code + ".cs") && d.code === code,
      );
      const entry = catalog.entries[code];
      if (phase === "before") {
        const help = item && diagnosticHelp(item);
        if (code === "CA1825") {
          assert(item);
          const stamp = (await fs.stat(item.path)).mtimeMs;
          const edit = emptyArrayFix(item, bad, stamp, "doc")?.edit.changes
            .doc[0];
          assert(edit);
          assert.equal(
            bad.slice(0, edit.range.start.character) +
              edit.newText +
              bad.slice(edit.range.end.character),
            good,
          );
          assert.equal(emptyArrayFix(item, bad, undefined, "doc"), undefined);
        }
        const doc = await fs.readFile(
          path.join(
            documentation,
            "docs/fundamentals/code-analysis/quality-rules",
            code.toLowerCase() + ".md",
          ),
          "utf8",
        );
        assert(
          doc.includes(code) &&
            /^## How to fix (?:violations|a violation)/im.test(doc),
          code,
        );
        if (
          item?.severity === "warning" &&
          item.line >= 3 &&
          item.column > 0 &&
          item.reference?.provider === "dotnet-analyzers" &&
          entry?.action &&
          help?.matched &&
          help.explanation === analyzerAdviceRu[code] &&
          diagnosticHelp(item, "en")?.action &&
          help.documentation === entry.url
        )
          seen.add(code);
        else
          skipped[code] =
            "missing warning, position or actionable Microsoft Learn guidance";
      } else if (seen.has(code)) {
        if (item)
          skipped[code] = "diagnostic still present after the correction";
        else {
          delete skipped[code];
          verified[code] = {
            before: sha(source(code, bad)),
            after: sha(source(code, good)),
            url: entry.url,
            language,
          };
        }
      }
    }
  }
  assert.notEqual(
    assembly.at(-2),
    assembly.at(-1),
    "Corrected sources must have been compiled",
  );
}
const adviceSha = sha(await fs.readFile("src/shared/dotnet-analyzer-help.ts"));
const fixtureSha = sha(
  await fs.readFile("scripts/diagnostics/check-dotnet-analyzers.ts"),
);
await fs.writeFile(
  path.join(audit, "dotnet-analyzers.json"),
  JSON.stringify(
    {
      sdk,
      revision,
      catalogSha: sha(catalogFile),
      adviceSha,
      fixtureSha,
      assembly,
      verified,
      skipped,
    },
    null,
    2,
  ) + "\n",
);
console.log(root, Object.keys(verified).length, Object.keys(skipped));
