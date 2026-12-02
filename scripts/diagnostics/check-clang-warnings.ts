import { editorProbe } from "./editor-probe";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execute } from "../../src/main/process";
import { parseDiagnostics } from "../../src/main/diagnostics";
import { ToolRegistry } from "../../src/main/tools";
import { diagnosticHelp } from "../../src/shared/diagnostic-help";
import { cppWarnings } from "../../src/shared/cpp-warnings";

type Pair = [string, string, string, ("c" | "cpp")?];
const format = "#include <stdio.h>\nvoid log_number(int n) { ";
const pairs: Pair[] = [
  [
    "return-type",
    "int sign(int n) { if(n<0) return -1; }",
    "int sign(int n) { if(n<0) return -1; return n>0; }",
  ],
  [
    "return-stack-address",
    "int *answer(void) { int n=42; return &n; }",
    "int answer(void) { int n=42; return n; }",
  ],
  [
    "sizeof-array-argument",
    "unsigned long long length(int nums[12]) { return sizeof(nums); }",
    "unsigned long long length(int nums[12], unsigned long long count) { return sizeof(nums[0])*count; }",
  ],
  [
    "sizeof-pointer-div",
    "unsigned long long count(char *buf) { return sizeof(buf)/sizeof(buf[0]); }",
    "unsigned long long count(const char (*buf)[16]) { return sizeof(*buf)/sizeof((*buf)[0]); }",
  ],
  [
    "array-bounds",
    "int last(void) { int values[3]={3,2,1}; return values[3]; }",
    "int last(void) { int values[3]={3,2,1}; return values[2]; }",
  ],
  ["format", format + 'printf("%s", n); }', format + 'printf("%d", n); }'],
  [
    "format-insufficient-args",
    format + 'printf("%d: %d", n); }',
    format + 'printf("%d: %d", n, n+1); }',
  ],
  [
    "format-extra-args",
    format + 'printf("number", n); }',
    format + 'printf("number %d", n); }',
  ],
  [
    "sign-compare",
    "int below(int n, unsigned cap) { return n < cap; }",
    "int below(int n, unsigned cap) { return n >= 0 && (unsigned)n < cap; }",
  ],
  [
    "sign-conversion",
    "unsigned magnitude(int n) { return n; }",
    "unsigned magnitude(unsigned n) { return n; }",
  ],
  [
    "shorten-64-to-32",
    "int copy_time(long long n) { return n; }",
    "long long copy_time(long long n) { return n; }",
  ],
  [
    "implicit-int-conversion",
    "short copy_count(int n) { return n; }",
    "int copy_count(int n) { return n; }",
  ],
  [
    "literal-conversion",
    "double rate(void) { int step=1.25; return step; }",
    "double rate(void) { double step=1.25; return step; }",
  ],
  [
    "float-conversion",
    "int rate(double n) { return n; }",
    "double rate(double n) { return n; }",
  ],
  [
    "implicit-fallthrough",
    "int cost(int n) { int k=0; switch(n) { case 1:k=2; case 2:k+=5;break; } return k; }",
    "int cost(int n) { int k=0; switch(n) { case 1:k=2;break; case 2:k+=5;break; } return k; }",
  ],
  [
    "switch",
    "enum Color {light,dark}; int theme(enum Color c) { switch(c) { case light:return 1; } return 0; }",
    "enum Color {light,dark}; int theme(enum Color c) { switch(c) { case light:return 1; case dark:return 0; } return 0; }",
  ],
  [
    "switch-enum",
    "enum State {ready,busy}; int test(enum State s) { switch(s) { case ready:return 1; default:return 0; } }",
    "enum State {ready,busy}; int test(enum State s) { switch(s) { case ready:return 1; case busy:return 0; default:return 0; } }",
  ],
  [
    "dangling-else",
    "int value(int a,int b) { if(a) if(b) return 1; else return 2; return 0; }",
    "int value(int a,int b) { if(a) { if(b) return 1; else return 2; } return 0; }",
  ],
  [
    "misleading-indentation",
    "void visit(void); void stop(void);\nvoid work(int a) {\n  if(a)\n    visit();\n    stop();\n}",
    "void visit(void); void stop(void);\nvoid work(int a) {\n  if(a) {\n    visit();\n    stop();\n  }\n}",
  ],
  [
    "empty-body",
    "void work(void); void update(int ok) { if(ok); work(); }",
    "void work(void); void update(int ok) { if(ok) work(); }",
  ],
  [
    "logical-op-parentheses",
    "int ok(int a,int b,int c) { return a || b && c; }",
    "int ok(int a,int b,int c) { return a || (b && c); }",
  ],
  [
    "bitwise-op-parentheses",
    "unsigned mask(unsigned a,unsigned b,unsigned c) {return a | b & c;}",
    "unsigned mask(unsigned a,unsigned b,unsigned c) {return a | (b & c);}",
  ],
  [
    "shift-op-parentheses",
    "unsigned bit(unsigned n) { return 1u << n+1; }",
    "unsigned bit(unsigned n) { return 1u << (n+1); }",
  ],
  [
    "shadow",
    "int rate(int n) {int x=10; if(n){int x=20; return x;}return x;}",
    "int rate(int n) {int x=10; if(n){int special=20; return special;}return x;}",
  ],
  [
    "unused-variable",
    "int value(int n) { int next=n+1; return n; }",
    "int value(int n) { int next=n+1; return next; }",
  ],
  [
    "unused-parameter",
    "int constant(int seed) { return 3; }",
    "int constant(int seed) { return 3 + seed; }",
  ],
  [
    "unused-function",
    "static int triple(int n){return n*3;} int compute(int n){return n;}",
    "static int triple(int n){return n*3;} int compute(int n){return triple(n);}",
  ],
  [
    "unused-label",
    "int choose(int n) { finish: return n; }",
    "int choose(int n) { return n; }",
  ],
  [
    "unused-private-field",
    "class Counter { int n; public: Counter():n(1){} int get() const {return 1;} };",
    "class Counter { int n; public: Counter():n(1){} int get() const {return n;} };",
    "cpp",
  ],
  [
    "unused-lambda-capture",
    "int next(int n) { return [n](){return 3;}(); }",
    "int next(int n) { return [n](){return 3+n;}(); }",
    "cpp",
  ],
  [
    "unused-result",
    "__attribute__((warn_unused_result)) int step(void); int go(void){step();return 0;}",
    "__attribute__((warn_unused_result)) int step(void); int go(void){return step();}",
  ],
  [
    "unused-comparison",
    "int next(int n) { n == 3; return n; }",
    "int next(int n) { n = 3; return n; }",
  ],
  [
    "unused-value",
    "int add(int a,int b) {a+b;return a;}",
    "int add(int a,int b) {return a+b;}",
  ],
  [
    "reorder-ctor",
    "struct P { int a,b; P():b(2),a(1){} };",
    "struct P { int a,b; P():a(1),b(2){} };",
    "cpp",
  ],
  [
    "inconsistent-missing-override",
    "struct B {virtual void f();virtual void g();}; struct D:B {void f() override;void g();};",
    "struct B {virtual void f();virtual void g();}; struct D:B {void f() override;void g() override;};",
    "cpp",
  ],
  [
    "overloaded-virtual",
    "struct B {virtual void f(int);}; struct D:B {virtual void f(double);};",
    "struct B {virtual void f(int);}; struct D:B {using B::f; virtual void f(double);};",
    "cpp",
  ],
  [
    "self-assign",
    "int save(int n,int value){n=n;return n;}",
    "int save(int n,int value){n=value;return n;}",
  ],
  [
    "self-move",
    "#include <utility>\nstruct V {V& operator=(V&&);}; void set(V& a,V& b){a=std::move(a);}",
    "#include <utility>\nstruct V {V& operator=(V&&);}; void set(V& a,V& b){a=std::move(b);}",
    "cpp",
  ],
  [
    "pessimizing-move",
    "#include <utility>\nstruct V{V();V(V&&);}; V make(){V v;return std::move(v);}",
    "#include <utility>\nstruct V{V();V(V&&);}; V make(){V v;return v;}",
    "cpp",
  ],
  [
    "range-loop-construct",
    "struct V{V(const V&);}; void use(const V&); void scan(V (&vs)[3]) {for (const V v : vs) use(v);}",
    "struct V{V(const V&);}; void use(const V&); void scan(V (&vs)[3]) {for (const V& v : vs) use(v);}",
    "cpp",
  ],
  [
    "infinite-recursion",
    "int total(int n){return n+total(n-1);}",
    "int total(int n){return n<=0 ? 0 : n+total(n-1);}",
  ],
  [
    "deprecated-declarations",
    "__attribute__((deprecated)) int old(void); int latest(void); int value(void){return old();}",
    "__attribute__((deprecated)) int old(void); int latest(void); int value(void){return latest();}",
  ],
];
const audit = path.resolve(".sreda/diagnostic-audit");
await fs.mkdir(audit, { recursive: true });
const root = await fs.mkdtemp(path.join(audit, "warnings-"));
const tools = new ToolRegistry(() => ({
  theme: "system",
  locale: "en",
  fontSize: 14,
  tools: {},
  recent: [],
}));
const compilers = {
  c: await tools.require("cc"),
  cpp: await tools.require("cxx"),
};
const versions = Object.fromEntries(
  await Promise.all(
    Object.entries(compilers).map(async ([k, exe]) => [
      k,
      (await execute(exe, ["--version"], root)).stdout.split(/\r?\n/)[0],
    ]),
  ),
);
assert(
  Object.values(versions).every((v) => /clang version/i.test(v)),
  "Audit requires the Clang toolchain",
);
const cases = pairs.flatMap(([name, bad, good, only]) =>
  (["c", "cpp"] as const)
    .filter((lang) => !only || only === lang)
    .map((lang) => {
      const code = "-W" + name,
        file = path.join(root, name + "." + lang);
      assert(cppWarnings.has(code), code);
      return {
        file,
        lang,
        code,
        bad: bad + "\n",
        good: good + "\n",
        args: ["-std=" + (lang === "c" ? "c17" : "c++20"), "-Wall", "-Wextra"],
      };
    }),
);
await fs.writeFile(
  path.join(root, "compile_commands.json"),
  JSON.stringify(
    cases.map((c) => ({
      file: c.file,
      directory: root,
      arguments: [compilers[c.lang], ...c.args, c.code, "-c", c.file],
    })),
  ),
);
await fs.writeFile(path.join(root, ".clangd"), "Index:\n  Background: Skip\n");
const probe = await editorProbe(root, tools);
type Proof = {
  before: string;
  after: string;
  optional: boolean;
  editor: boolean;
  url: string;
};
const verified: Record<string, Record<string, Proof>> = { c: {}, cpp: {} },
  skipped: Record<string, string> = {};
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
async function check(c: (typeof cases)[number]) {
  const exe = compilers[c.lang];
  await fs.writeFile(c.file, c.bad);
  const compile = async (flags: string[]) => {
    const r = await execute(
      exe,
      [...c.args, ...flags, "-fsyntax-only", c.file],
      root,
    );
    return { status: r.code, issues: parseDiagnostics(r.stderr, root) };
  };
  const normal = await compile([]),
    warning = await compile([c.code, "-Werror=" + c.code.slice(2)]);
  const issue = warning.issues.find(
    (i) => i.code === c.code && i.severity === "error",
  );
  const help = issue && diagnosticHelp(issue);
  await fs.writeFile(c.file, c.good);
  const good = await compile([c.code, "-Werror=" + c.code.slice(2)]);
  if (
    !help?.matched ||
    warning.status === 0 ||
    good.status !== 0 ||
    good.issues.some((i) => i.code === c.code)
  ) {
    skipped[c.lang + "/" + c.code] =
      "Build pair unverified: " +
      warning.issues.map((i) => i.code ?? i.message).join(", ");
    return;
  }
  const matches = (d: any) => d.source === "clang" && d.code === c.code;
  let editor = false;
  try {
    const ds = await probe.publish(c.file, c.lang, c.bad),
      original = ds.find(matches),
      corrected = await probe.publish(c.file, c.lang, c.good);
    editor =
      !!original &&
      !!diagnosticHelp({ ...original, path: c.file })?.matched &&
      !corrected.some((d) => matches(d) || d.severity === 1);
  } finally {
    await probe.closeFile(c.file);
  }
  verified[c.lang][c.code] = {
    before: sha(c.bad),
    after: sha(c.good),
    optional: !normal.issues.some((i) => i.code === c.code),
    url: help.documentation!,
    editor,
  };
}
try {
  for (let i = 0; i < cases.length; i += 4)
    await Promise.all(cases.slice(i, i + 4).map(check));
} finally {
  probe.close();
}
await fs.writeFile(
  path.join(audit, "clang-warnings.json"),
  JSON.stringify({ versions, verified, skipped }, null, 2) + "\n",
);
console.log(
  "Build and editor warnings:",
  Object.keys(verified.c).length,
  "C,",
  Object.keys(verified.cpp).length,
  "C++; skipped:",
  skipped,
);
