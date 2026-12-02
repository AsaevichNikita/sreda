import { execute } from "./process";
import { within } from "./workspace";
import type { GitFile, GitStatus } from "../shared/types";
import type { ToolRegistry } from "./tools";
import path from "node:path";
import fs from "node:fs/promises";

export function parseGitStatus(output: string): GitStatus {
  const records = output.split("\0");
  const files: GitFile[] = [];
  let branch = "";
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    if (record.startsWith("## ")) {
      branch = record.slice(3).split("...")[0];
      continue;
    }
    if (record.length < 4) continue;
    const file: GitFile = {
      path: record.slice(3),
      index: record[0],
      worktree: record[1],
    };
    if (/[RC]/.test(record.slice(0, 2))) file.originalPath = records[++index];
    files.push(file);
  }
  return { branch, files };
}
export class GitService {
  constructor(
    private root: string,
    private tools: ToolRegistry,
  ) {}
  private async command(args: string[], input?: string, allowFailure = false) {
    const executable = await this.tools.require("git");
    const location = await execute(
      executable,
      ["rev-parse", "--show-toplevel"],
      this.root,
    );
    const actual =
      location.code === 0 ? await fs.realpath(location.stdout.trim()) : "";
    if (!actual || path.relative(actual, await fs.realpath(this.root)) !== "") {
      const failure = {
        code: 1,
        stdout: "",
        stderr: "Open the root of this Git repository to manage its changes.",
      };
      if (allowFailure) return failure;
      throw new Error(failure.stderr);
    }
    const result = await execute(
      executable,
      ["-c", "core.quotepath=false", ...args],
      this.root,
      { input },
    );
    if (result.code !== 0 && !allowFailure)
      throw new Error(result.stderr || result.stdout);
    return result;
  }
  async status(): Promise<GitStatus> {
    const result = await this.command(
      ["status", "--porcelain=v1", "-z", "--branch"],
      undefined,
      true,
    );
    return result.code === 0
      ? parseGitStatus(result.stdout)
      : { branch: "", files: [], error: result.stderr };
  }
  async diff(file: string, staged: boolean) {
    if (file.startsWith("-") || file.includes("\0"))
      throw new Error("Invalid file path");
    await within(this.root, file);
    const source = await this.command(
      [
        "show",
        staged
          ? `HEAD:${file.replaceAll("\\", "/")}`
          : `:${file.replaceAll("\\", "/")}`,
      ],
      undefined,
      true,
    );
    if (staged)
      return {
        original: source.stdout,
        modified: (
          await this.command(
            ["show", `:${file.replaceAll("\\", "/")}`],
            undefined,
            true,
          )
        ).stdout,
      };
    const fs = await import("node:fs/promises");
    return {
      original: source.stdout,
      modified: await fs
        .readFile(await within(this.root, file), "utf8")
        .catch(() => ""),
    };
  }
  async stage(files: string[], stage: boolean) {
    if (!files.length) return;
    for (const file of files) await within(this.root, file);
    if (stage) await this.command(["add", "--", ...files]);
    else {
      const head = await this.command(
        ["rev-parse", "--verify", "HEAD"],
        undefined,
        true,
      );
      await this.command(
        head.code === 0
          ? ["reset", "HEAD", "--", ...files]
          : ["rm", "--cached", "--", ...files],
      );
    }
  }
  async apply(patch: string) {
    await this.command(
      [
        "apply",
        "--cached",
        "--recount",
        "--unidiff-zero",
        "--whitespace=nowarn",
        "-",
      ],
      patch,
    );
  }
  async commit(message: string) {
    if (!message.trim()) throw new Error("Enter a commit message");
    return (await this.command(["commit", "-m", message])).stdout;
  }
  async history() {
    return (
      await this.command(
        ["log", "--graph", "--oneline", "--decorate", "-40"],
        undefined,
        true,
      )
    ).stdout;
  }
}
