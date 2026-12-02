import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const imports = [
  { name: "relative working directory", flags: ["-I", "generated headers"], include: true, relative: true },
  { name: "forced include by name", flags: ["-include", "config.h", "-I", "generated headers"] },
  { name: "MSVC forced include", flags: ["/FIgenerated headers/config.h"] },
  { name: "C macro file", flags: ["-imacros", "generated headers/config.h"], c: true },
  { name: "fixed flags file", flags: ["-I", "generated headers"], include: true, fixed: true },
  { name: "relocated database", flags: ["-include", "generated headers/config.h"], moved: true },
  { name: "different headers per translation unit", flags: ["-include", "generated headers/config.h"], multi: true },
];

for (const sample of imports) test("imported native headers · " + sample.name, async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/header-import-"));
  const root = path.join(base, "project");
  const cwd = sample.fixed ? root : path.join(root, "object dir");
  await fs.mkdir(path.join(cwd, "generated headers"), { recursive: true });
  const header = path.join(cwd, "generated headers", "config.h");
  await fs.writeFile(header, sample.multi ? "#define VALUE 10\n" : "#define VALUE 40\n");
  const name = sample.c ? "main.c" : "main.cpp", file = path.join(root, name);
  const expression = sample.multi ? "VALUE + OFFSET + extra()" : "VALUE + OFFSET";
  const contents = '#include <stdio.h>\n' + (sample.include ? '#include "config.h"\n' : "") +
    (sample.multi ? "int extra();\n" : "") +
    'int main(void) { int result = ' + expression + '; printf("imported-%d\\n", result); return result == 42 ? 0 : 1; }\n';
  await fs.writeFile(file, contents);
  const flags = [...sample.flags, "-DOFFSET=2"];
  const manifest = path.join(root, sample.fixed ? "compile_flags.txt" : "compile_commands.json");
  const commands = [{
    directory: sample.relative ? "object dir" : sample.moved ? path.join(base, "previous location", "object dir") : cwd,
    file: "../" + name, arguments: [sample.c ? "clang" : "clang++", ...flags, "-c", "../" + name],
  }];
  if (sample.multi) {
    const secondDirectory = path.join(root, "other object dir");
    await fs.mkdir(path.join(secondDirectory, "generated headers"), { recursive: true });
    await fs.writeFile(path.join(secondDirectory, "generated headers", "config.h"), "#define VALUE 30\n");
    await fs.writeFile(path.join(root, "part.cpp"), "int extra() { return VALUE; }\n");
    commands.push({ directory: secondDirectory, file: "../part.cpp", arguments: ["clang++", ...sample.flags, "-c", "../part.cpp"] });
  }
  const config = sample.fixed ? flags.join("\r\n") + "\r\n" : JSON.stringify(commands);
  await fs.writeFile(manifest, config);
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "profile") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."], env,
    cwd: executablePath ? path.dirname(executablePath) : process.cwd() });
  try {
    const page = await app.firstWindow();
    await page.evaluate(name => {
      window.sreda.onEvent(event => {
        if (event.type === "lsp" && event.server === "clangd" && event.method === "textDocument/publishDiagnostics" &&
            event.params.version >= 1 && new URL(event.params.uri).pathname.endsWith("/" + name))
          (window as any).headerImportErrors = event.params.diagnostics.filter((d: any) => d.severity === 1).map((d: any) => d.message);
      });
    }, name);
    await expect(page.locator("select").filter({ has: page.locator("option", { hasText: name }) }).first()).toHaveValue(name);
    await page.locator(".tree-item").filter({ hasText: name }).click();
    await expect.poll(() => page.evaluate(() => (window as any).headerImportErrors), { timeout: 20000 }).toEqual([]);
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect(page.locator(".output-log")).toContainText("imported-42", { timeout: 20000 });
    await expect(page.locator(".output-log")).toContainText("[exit 0]");
    expect(await fs.readFile(manifest, "utf8")).toBe(config);
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
});
