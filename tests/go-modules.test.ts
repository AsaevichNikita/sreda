import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { goModuleDiagnostics } from "../src/main/go-module-diagnostics";
import { ProjectService } from "../src/main/project";
import { execute } from "../src/main/process";
import { ToolRegistry } from "../src/main/tools";
import { inspectWorkspace } from "../src/main/workspace";
import type { Diagnostic } from "../src/shared/types";

test("Go module locations use rune columns and keep diagnostics from outside the project read-only", async () => {
  const base = await fs.mkdtemp(
    path.join(await fs.realpath(os.tmpdir()), "sreda-go-location-"),
  );
  const root = path.join(base, "проект"),
    file = path.join(root, "go.mod");
  await fs.mkdir(root);
  try {
    await fs.writeFile(file, 'module "🌱тест\n');
    await fs.writeFile(path.join(base, "go.mod"), "module private\n");
    const [inside, outside] = await goModuleDiagnostics(
      "go: errors parsing go.mod:\ngo.mod:1:14: unexpected newline in string\n../go.mod:1: unknown directive: typo",
      root,
      Date.now() + 1,
    );
    assert.equal(inside.path, file);
    assert.equal(inside.column, 15);
    assert.equal(outside.path, "");
    assert.equal(outside.reportedSourceLine, undefined);
    const [other] = await goModuleDiagnostics(
      "go.mod:1: unexpected token after version: extra",
      root,
      Date.now(),
    );
    assert.equal(other.code, undefined);
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

test("an imported go.work without a root go.mod builds both commands, tests modules and opens a broken nested manifest", async () => {
  const base = await fs.mkdtemp(
    path.join(await fs.realpath(os.tmpdir()), "sreda-go-workspace-"),
  );
  const environment = {
    GOPROXY: process.env.GOPROXY,
    GOSUMDB: process.env.GOSUMDB,
    GOTOOLCHAIN: process.env.GOTOOLCHAIN,
    GOWORK: process.env.GOWORK,
  };
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "ru",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  let service: ProjectService | undefined;
  try {
    Object.assign(process.env, {
      GOPROXY: "off",
      GOSUMDB: "off",
      GOTOOLCHAIN: "local",
      GOWORK: "auto",
    });
    await fs.writeFile(
      path.join(base, "go.work"),
      'go 1.24.0\nuse (\n "./первая команда"\n ./second\n)\n',
    );
    for (const [dir, name] of [
      ["первая команда", "first"],
      ["second", "second"],
    ]) {
      const child = path.join(base, dir);
      await fs.mkdir(child);
      await fs.writeFile(
        path.join(child, "go.mod"),
        "module example.test/" + name + "\n\ngo 1.24.0\n",
      );
      await fs.writeFile(
        path.join(child, "main.go"),
        'package main\nimport "fmt"\nfunc main(){fmt.Println("' +
          name +
          '")}\n',
      );
      await fs.writeFile(
        path.join(child, "main_test.go"),
        'package main\nimport "testing"\nfunc TestReady(t *testing.T) {}\n',
      );
    }
    let items: Diagnostic[] = [];
    service = new ProjectService(await inspectWorkspace(base), tools, (e) => {
      if (e.type === "diagnostics") items = e.items;
    });
    assert.equal(service.workspace.buildSystem, "go");
    await service.configure();
    assert.deepEqual(service.workspace.targets.map((t) => t.name).sort(), [
      "second",
      "первая команда",
    ]);
    for (const [name, message] of [
      ["первая команда", "first"],
      ["second", "second"],
    ]) {
      assert.equal((await service.build(name)).code, 0);
      const launch = await service.launchSpec(name, []);
      assert.equal(
        (await execute(launch.command, launch.args, base)).stdout.trim(),
        message,
      );
    }
    const passed = await service.test();
    assert.equal(passed.code, 0, passed.stderr);
    for (const name of ["first", "second"])
      assert(passed.stdout.includes("example.test/" + name));
    const file = path.join(base, "первая команда", "go.mod");
    const original = await fs.readFile(file, "utf8");
    await fs.writeFile(file, original.replace("1.24.0", "invalid"));
    await assert.rejects(() => service!.build());
    const issue = items.find((d) => d.code === "go-version");
    assert.equal(issue?.path, file, JSON.stringify(items));
    assert.equal(issue.line, 3);
    await fs.writeFile(file, original);
    assert.equal((await service.build("second")).code, 0);
    assert.equal(items.length, 0);
  } finally {
    await service?.stop();
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(base, { recursive: true, force: true });
  }
});
