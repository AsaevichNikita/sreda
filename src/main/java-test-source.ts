import fs from "node:fs/promises";
import path from "node:path";
import { maskJava } from "../shared/java-statements";
import { within } from "./workspace";

const empty = { path: "", line: 1, column: 1 };
const identifier = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;
const escape = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
type Contents = { text: string; masked: string; stable: boolean };

const testAnnotations = new Set([
  "Test",
  "ParameterizedTest",
  "RepeatedTest",
  "TestTemplate",
  "TestFactory",
]);
type Member = {
  name: string;
  index: number;
  annotationStart: number;
  annotations: string[];
};
// Gradle can publish just "initializationError" or a parameter display name.
// Recover a method in those cases only if its class has a unique candidate.
function annotatedMethods(masked: string, owner: string) {
  const classes = owner.split(".").at(-1)!.split("$");
  let start = 0,
    end = masked.length,
    declaration = 0;
  const bracketEnd = (i: number, open: string, close: string) => {
    let depth = 1;
    for (i++; i < end; i++) {
      if (masked[i] === open) depth++;
      if (masked[i] === close && --depth === 0) break;
    }
    return i;
  };
  for (const type of classes) {
    if (!identifier.test(type)) return;
    const found = [
      ...masked
        .slice(start, end)
        .matchAll(
          new RegExp(
            "\\b(?:class|interface|record|enum)\\s+(" + escape(type) + ")\\b",
            "gu",
          ),
        ),
    ];
    if (found.length !== 1) return;
    declaration = start + found[0].index! + found[0][0].lastIndexOf(type);
    const body = masked.indexOf("{", declaration);
    if (body < 0 || body >= end) return;
    end = bracketEnd(body, "{", "}");
    start = body + 1;
  }
  const members: Member[] = [];
  const annotation = /@([\p{ID_Start}_$][\p{ID_Continue}.$]*)\s*/uy;
  const signature =
    /[\w$<>.,?\[\]\s]+?\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\(/uy;
  for (let i = start; i < end; i++) {
    if (masked[i] === "{") {
      i = bracketEnd(i, "{", "}");
      continue;
    }
    if (masked[i] !== "@") continue;
    const annotationStart = i;
    const annotations: string[] = [];
    while (masked[i] === "@") {
      annotation.lastIndex = i;
      const a = annotation.exec(masked);
      if (!a) break;
      annotations.push(a[1].split(".").at(-1)!);
      i = annotation.lastIndex;
      if (masked[i] === "(") i = bracketEnd(i, "(", ")") + 1;
      while (i < end && /\s/.test(masked[i])) i++;
    }
    signature.lastIndex = i;
    const match = signature.exec(masked);
    if (match)
      members.push({
        annotations,
        annotationStart,
        name: match[1],
        index: i + match[0].lastIndexOf(match[1]),
      });
    if (i > annotationStart) i--;
  }
  return { declaration, members };
}

export class JavaTestSources {
  private names = new Map<string, string[]>();
  private contents = new Map<string, Promise<Contents | undefined>>();
  private constructor(
    private root: string,
    files: string[],
    private stamps: Map<string, string>,
  ) {
    for (const file of files) {
      const name = path.basename(file);
      const group = this.names.get(name) ?? [];
      group.push(file);
      this.names.set(name, group);
    }
  }
  private static async stamp(file: string) {
    const s = await fs.stat(file, { bigint: true });
    if (s.isFile() && s.size <= 8n * 1024n * 1024n)
      return [s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
  }
  static async capture(root: string, files: string[]) {
    const stamps = new Map<string, string>();
    for (let i = 0; i < files.length; i += 64) {
      await Promise.all(
        files.slice(i, i + 64).map(async (file) => {
          const stamp = await this.stamp(file).catch(() => undefined);
          if (stamp) stamps.set(file, stamp);
        }),
      );
    }
    return new JavaTestSources(root, files, stamps);
  }
  private read(file: string) {
    let promise = this.contents.get(file);
    if (!promise) {
      promise = (async () => {
        const safe = await within(this.root, file);
        const stamp = await JavaTestSources.stamp(safe);
        if (!stamp) return;
        const text = await fs.readFile(safe, "utf8");
        return {
          text,
          masked: maskJava(text),
          stable:
            stamp === this.stamps.get(file) &&
            stamp === (await JavaTestSources.stamp(safe)),
        };
      })().catch(() => undefined);
      this.contents.set(file, promise);
    }
    return promise;
  }
  private async findFile(module: string, type: string, names: string[]) {
    const pkg = type.split(".").slice(0, -1);
    const candidates = names.flatMap((name) => this.names.get(name) ?? []);
    const local = candidates.filter((file) =>
      file.startsWith(module + path.sep),
    );
    const pool = local.length ? local : candidates;
    if (!pool.length) return;
    const exact = pool.filter((file) =>
      file.endsWith(path.sep + path.join(...pkg, path.basename(file))),
    );
    const matches: string[] = [];
    for (const file of exact.length ? exact : pool) {
      const source = await this.read(file);
      if (!source) continue;
      const declared =
        /^\s*package\s+([\p{ID_Continue}.$]+)\s*[;\r\n]/mu.exec(
          source.masked,
        )?.[1] ?? "";
      if (declared === pkg.join(".")) matches.push(file);
    }
    return matches.length === 1 ? matches[0] : undefined;
  }
  async locate(
    module: string,
    owner: string,
    name: string,
    trace: string,
    recoverTest = false,
  ) {
    for (const frame of trace.matchAll(
      /^\s*at (?:[^/\s]+\/)?([^\s()/]+)\.[^\s(]+\(([^\\/:()]+\.(?:java|kt|groovy)):(\d+)\)\s*$/gm,
    )) {
      const file = await this.findFile(module, frame[1], [frame[2]]);
      if (file && +frame[3] > 0)
        return { path: file, line: +frame[3], column: 1 };
    }
    const simple = owner.split(".").at(-1)?.split("$")[0];
    if (!simple || !identifier.test(simple)) return empty;
    const file = await this.findFile(
      module,
      owner,
      ["java", "kt", "groovy"].map((ext) => simple + "." + ext),
    );
    if (!file) return empty;
    const content = await this.read(file);
    const method = /^([\p{ID_Start}_$][\p{ID_Continue}$]*)(?:\(|\[|$)/u.exec(
      name,
    )?.[1];
    if (content && file.endsWith(".java")) {
      const info = annotatedMethods(content.masked, owner);
      if (info) {
        const named = info.members.filter((m) => m.name === method);
        const tests = info.members.filter((m) =>
          m.annotations.some((a) => testAnnotations.has(a)),
        );
        const candidate =
          named.length === 1
            ? named[0]
            : !named.length && recoverTest && tests.length === 1
              ? tests[0]
              : undefined;
        const offset = candidate?.index ?? info.declaration;
        const prefix = content.text.slice(0, offset);
        return {
          path: file,
          line: prefix.split("\n").length,
          column: offset - prefix.lastIndexOf("\n"),
          member: content.stable ? candidate : undefined,
        };
      }
    }
    if (content && method) {
      const pattern = new RegExp(
        "(?:\\bvoid|\\bfun|[\\p{ID_Start}_$][\\p{ID_Continue}.$<>?, \\[\\]]*)\\s+(" +
          escape(method) +
          ")\\s*\\([^;{}]*\\)\\s*(?:throws\\s+[^{};]+)?\\{",
        "gu",
      );
      const declarations = [...content.masked.matchAll(pattern)];
      if (declarations.length === 1) {
        const match = declarations[0];
        const index =
          match.index! +
          match[0].search(new RegExp(escape(method) + "\\s*\\("));
        const previous = content.text.slice(0, index);
        return {
          path: file,
          line: previous.split("\n").length,
          column: index - previous.lastIndexOf("\n"),
        };
      }
    }
    const decl = content?.masked.match(
      new RegExp(
        "\\b(?:class|enum|record|interface)\\s+(" + escape(simple) + ")\\b",
        "u",
      ),
    );
    if (content && decl?.index !== undefined) {
      const previous = content.text.slice(
        0,
        decl.index + decl[0].lastIndexOf(simple),
      );
      return {
        path: file,
        line: previous.split("\n").length,
        column: previous.length - previous.lastIndexOf("\n"),
      };
    }
    return { path: file, line: 1, column: 1 };
  }
  async evidence(
    location: typeof empty & { member?: Member },
    method?: string,
  ) {
    if (!location.path) return {};
    const content = await this.read(location.path);
    if (!content || !content.stable) return {};
    const lines = content.text.split(/\r?\n/);
    const line = lines[location.line - 1];
    if (line === undefined) return {};
    const jupiter = /\borg\.junit\.jupiter\./.test(content.masked);
    if (method && identifier.test(method)) {
      const masked = content.masked.split(/\r?\n/)[location.line - 1];
      const hits = [
        ...masked.matchAll(new RegExp("\\b" + escape(method) + "\\s*\\(", "g")),
      ];
      if (hits.length === 1) {
        const column = hits[0].index! + 1;
        return {
          jupiter,
          testSourceLine: line,
          column,
          endColumn: column + method.length,
        };
      }
    }
    const annotations = location.member?.annotations;
    return {
      jupiter,
      factory: annotations?.includes("TestFactory"),
      bareParameterized:
        annotations?.length === 1 && annotations[0] === "ParameterizedTest",
    };
  }
  async repetitionRange(location: typeof empty & { member?: Member }) {
    if (
      !location.member?.annotations.includes("RepeatedTest") ||
      !location.path.endsWith(".java")
    )
      return;
    const content = await this.read(location.path);
    if (!content || !content.stable) return;
    const boundary = location.member.annotationStart;
    const prefix = content.masked.slice(0, location.member.index);
    const candidates = [
      ...prefix
        .slice(boundary)
        .matchAll(
          /@(?:org\.junit\.jupiter\.api\.)?RepeatedTest\s*\(\s*(?:value\s*=\s*)?(0|-[1-9]\d*)\s*(?=[,)])/g,
        ),
    ];
    if (candidates.length !== 1) return;
    const hit = candidates[0];
    const index = boundary + hit.index! + hit[0].lastIndexOf(hit[1]);
    const before = prefix.slice(0, index);
    const row = before.split("\n").length;
    const column = index - before.lastIndexOf("\n");
    return {
      line: row,
      column,
      endColumn: column + hit[1].length,
      testSourceLine: content.text.split(/\r?\n/)[row - 1],
    };
  }
}
