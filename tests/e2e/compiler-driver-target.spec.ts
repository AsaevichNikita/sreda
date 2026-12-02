import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { microsoftTools, projectInputs } from "../../scripts/diagnostics/msvc-link-fixtures";

for (const build of ["Make", "Ninja"] as const) test("Run follows the MSVC compiler driver in " + build, async () => {
  test.skip(process.platform !== "win32", "Exercises the installed Microsoft compiler driver");
  const base = await fs.mkdtemp(path.resolve(".sreda/cl-driver-"));
  const root = path.join(base, "внешний проект");
  await fs.mkdir(path.join(root, "bin"), { recursive: true });
  const vs = await microsoftTools();
  for (const id of ["first", "second", "third"]) {
    const inputs = projectInputs(id, vs);
    await fs.writeFile(path.join(root, id + ".c"), inputs["app.c"]);
    if (id === "first") await fs.writeFile(path.join(root, "part.c"), inputs["part.c"]);
  }
  const cl = '"' + vs.cl + '" /nologo /Zl /GS- ';
  const link = ' /link /nodefaultlib /entry:entry /subsystem:console "' + vs.kernel + '"';
  const commands = [
    cl + 'first.c part.obj /Fe:"bin/первая программа"' + link,
    cl + 'second.c part.obj' + link + ' /OUT:"bin/second tool.exe"',
    cl + 'third.c part.obj' + link,
  ];
  const compile = cl + ' /c /Fepart-ignored.exe /Fopart.obj part.c';
  if (build === "Make") {
    // The Windows build of GNU Make can transcode inline commands to the system code page.
    const response = commands[0].slice(cl.length);
    await fs.writeFile(path.join(root, "first.rsp"), Buffer.from("\uFEFF" + response, "utf16le"));
    commands[0] = cl + "@first.rsp";
    await fs.writeFile(path.join(root, "Makefile"), [
      ".DEFAULT_GOAL := lab", ".PHONY: lab other implicit", "part.obj: part.c", "\t" + compile,
      ...["lab", "other", "implicit"].flatMap((key, i) => [key + ": part.obj", "\t" + commands[i]]), "",
    ].join("\n"));
  } else {
    const names = ["bin/первая$ программа.exe", "bin/second$ tool.exe", "third.exe"];
    await fs.writeFile(path.join(root, "build.ninja"), [
      "rule cc", "  command = " + compile, "build part.obj: cc part.c",
      ...["lab", "other", "implicit"].flatMap((key, i) => [
        "rule link_" + key, "  command = " + commands[i],
        "build " + names[i] + ": link_" + key + " " + ["first", "second", "third"][i] + ".c part.obj",
        "build " + key + ": phony " + names[i],
      ]), "default lab", "",
    ].join("\n"));
  }
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "profile") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath, env, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd() });
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button", { name: "Запустить", exact: true });
    const targets = page.getByRole("combobox", { name: "Цель сборки" });
    for (const [target, id] of [["", "first"], ["other", "second"], ["implicit", "third"], ["", "first"]]) {
      await targets.selectOption(target);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("msvc-42-" + id + "\\s+\\[exit 0\\]\\s*$"));
    }
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
