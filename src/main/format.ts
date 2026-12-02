import path from "node:path";
import { pathToFileURL } from "node:url";
import { identifyLanguage } from "./infrastructure";
import type { ToolRegistry } from "./tools";
import type { LanguageManager } from "./language";
import { execute } from "./process";
import { clangFormatProblem } from "./clang-format-diagnostics";
import { gofmtProblems } from "./gofmt-diagnostics";
import { styluaProblems } from "./stylua-diagnostics";
import type { Diagnostic } from "../shared/types";

export async function formatDocument(
  file: string,
  content: string,
  root: string,
  tools: ToolRegistry,
  language: LanguageManager,
  report?: (items: Diagnostic[]) => void,
): Promise<string> {
  const id = await identifyLanguage(root, file, content);
  let command: string | undefined,
    args: string[] = [];
  if (id === "c" || id === "cpp") {
    command = (await tools.find("clang-format")) ?? undefined;
    args = [
      "--style=file",
      "--fallback-style=LLVM",
      `--assume-filename=${file}`,
    ];
  }
  if (id === "python") {
    command = path.join(
      await tools.localDirectory(),
      "python-tools",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    );
    args = ["-m", "ruff", "format", "--stdin-filename", file, "-"];
  }
  if (id === "go") {
    command = await tools.require("gofmt");
  }
  if (id === "lua") {
    command = await tools.require("stylua");
    args = [...(report ? ["--output-format", "Json"] : []), "--stdin-filepath", file, "-"];
  }
  if (command) {
    const result = await execute(command, args, root, {
      input: content,
      env: await tools.environment(),
    });
    // StyLua 2.6.0 emits JSON parse errors on stderr with status 0 and
    // empty stdout. Publishing that stdout would erase the open buffer.
    if (report && id === "lua" && result.stderr.trim()) {
      const { items, error } = styluaProblems(result.stderr, file, content);
      if (items.length) {
        report(items);
        return content;
      }
      if (error || (!result.stdout && content.trim())) throw new Error(error ?? result.stderr);
    }
    if (result.code !== 0) {
      if (report && id === "go") {
        const issues = gofmtProblems(result.stderr, file, content);
        if (issues.length) {
          report(issues);
          return content;
        }
      }
      if (report && (id === "c" || id === "cpp")) {
        const version = await execute(command, ["--version"], root);
        const issue = await clangFormatProblem(
          result.stderr,
          root,
          version.stdout,
        );
        if (issue) {
          report([issue]);
          return content;
        }
      }
      throw new Error(result.stderr || result.stdout);
    }
    report?.([]);
    return result.stdout;
  }
  if (!id) throw new Error("No formatter for this file");
  const edits = await language.request("textDocument/formatting", {
    textDocument: { uri: pathToFileURL(file).href },
    options: { tabSize: id === "yaml" ? 2 : 4, insertSpaces: true },
  });
  const lines = content.split("\n"),
    starts = [0];
  for (let index = 0; index < lines.length - 1; index++)
    starts.push(starts[index] + lines[index].length + 1);
  const offset = (position: any) =>
    (starts[position.line] ?? content.length) + position.character;
  for (const edit of (edits ?? []).sort(
    (a: any, b: any) => offset(b.range.start) - offset(a.range.start),
  ))
    content =
      content.slice(0, offset(edit.range.start)) +
      edit.newText +
      content.slice(offset(edit.range.end));
  report?.([]);
  return content;
}
