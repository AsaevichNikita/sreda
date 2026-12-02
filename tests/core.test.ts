import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { parseDiagnostics } from "../src/main/diagnostics";
import {
  createTemplate,
  inspectWorkspace,
  within,
  readText,
  writeText,
  makeTargets,
} from "../src/main/workspace";
import { parseGitStatus, GitService } from "../src/main/git";
import { FramedConnection } from "../src/main/rpc";
import { ToolRegistry } from "../src/main/tools";
import { execute } from "../src/main/process";
import { compilationDatabase } from "../src/main/compilation";

test("compiler diagnostics preserve Windows paths, columns and actionable linker errors", () => {
  const root = process.cwd();
  const items = parseDiagnostics(
    "src/main.cpp:4:7: error: use of undeclared identifier x\nC:\\work space\\main.cpp(9,2): error C2065: unknown\nld: undefined reference to `calculate`\n",
    root,
  );
  assert.equal(items.length, 3);
  assert.equal(items[0].line, 4);
  assert.equal(items[0].column, 7);
  assert.equal(items[0].hint, "declaration");
  assert.equal(items[1].line, 9);
  assert.equal(items[2].hint, "linker");
});

test("workspace confines file paths and detects external changes before saving", async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-files-"));
  const root = await createTemplate(parent, "hello", "cpp", "cmake");
  const workspace = await inspectWorkspace(root);
  assert.equal(workspace.buildSystem, "cmake");
  await assert.rejects(within(root, "../outside.txt"));
  const file = await readText(root, "src/main.cpp");
  await writeText(root, file.path, file.content + "\n", file.stamp);
  await assert.rejects(
    writeText(root, file.path, "stale overwrite", file.stamp),
    /changed on disk/,
  );
  await assert.rejects(createTemplate(parent, "hello", "c", "make"));
});

test("Make targets distinguish build targets from object and cleanup rules", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-make-"));
  await fs.writeFile(
    path.join(root, "Makefile"),
    "TARGET = sample\nall: $(TARGET)\n$(TARGET): main.o\nmain.o: main.cpp\nclean:\n\trm -f $(TARGET)\n",
  );
  assert.deepEqual(
    (await makeTargets(root)).map((item) => item.name),
    ["all", "sample"],
  );
});

test("Make compilation discovery preserves quoted paths and avoids compound shell commands", () => {
  const database = compilationDatabase(
    '"C:\\tool chain\\clang++.exe" -I"include space" -std=c++20 -c "src/main file.cpp" -o main.o\ncd sub && clang main.c\n',
    process.cwd(),
  );
  assert.equal(database.length, 1);
  assert.equal(database[0].arguments[0], "C:\\tool chain\\clang++.exe");
  assert.ok(database[0].arguments.includes("-Iinclude space"));
});

test("Git service does not expose an ancestor repository as the opened project", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-parent-"));
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "en",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  await execute(await tools.require("git"), ["init"], root);
  const nested = path.join(root, "nested");
  await fs.mkdir(nested);
  assert.ok((await new GitService(nested, tools).status()).error);
});

test("Git porcelain handles spaces, renames and unstaged changes", () => {
  const status = parseGitStatus(
    "## main...origin/main\0R  renamed file.cpp\0old file.cpp\0 M source.cpp\0?? new.cpp\0",
  );
  assert.equal(status.branch, "main");
  assert.equal(status.files.length, 3);
  assert.equal(status.files[0].originalPath, "old file.cpp");
  assert.equal(status.files[0].path, "renamed file.cpp");
  assert.equal(status.files[1].worktree, "M");
});

test("framed protocol handles split UTF-8 messages and rejects requests on exit", async () => {
  const input = new PassThrough(),
    output = new PassThrough();
  const connection = new FramedConnection(input, output, "lsp");
  const reply = connection.request("hello");
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: "Привет, мир" });
  const bytes = Buffer.from(
    `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
  );
  for (let index = 0; index < bytes.length; index += 3)
    input.write(bytes.subarray(index, index + 3));
  assert.equal(await reply, "Привет, мир");
  const interrupted = connection.request("pending");
  connection.close();
  await assert.rejects(interrupted, /exited/);
});

test("Git stages one hunk, commits only staged content, and supports unborn repositories", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-git-"));
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "ru",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  const gitExecutable = await tools.require("git");
  const command = (args: string[]) => execute(gitExecutable, args, root);
  assert.equal((await command(["init"])).code, 0);
  await command(["config", "user.name", "Sreda Test"]);
  await command(["config", "user.email", "sreda-test@example.invalid"]);
  await fs.writeFile(path.join(root, "sample.txt"), "one\ntwo\nthree\nfour\n");
  const git = new GitService(root, tools);
  await git.stage(["sample.txt"], true);
  await git.stage(["sample.txt"], false);
  assert.equal((await git.status()).files[0].index, "?");
  await git.stage(["sample.txt"], true);
  await git.commit("Initial fixture");
  await fs.writeFile(path.join(root, "sample.txt"), "ONE\ntwo\nthree\nFOUR\n");
  await git.apply(
    "diff --git a/sample.txt b/sample.txt\n--- a/sample.txt\n+++ b/sample.txt\n@@ -1,1 +1,1 @@\n-one\n+ONE\n",
  );
  assert.equal(
    (await git.diff("sample.txt", true)).modified,
    "ONE\ntwo\nthree\nfour\n",
  );
  await git.commit("Only first change");
  assert.equal((await git.status()).files[0].worktree, "M");
});
