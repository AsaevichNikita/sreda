import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { tokens, type ExampleSuite } from "../../scripts/diagnostics/native-example";
import { configureTidyRule } from "../../scripts/diagnostics/tidy-config";

export async function checkExampleUi(suite: ExampleSuite) {
  const mainName = "main." + suite.language, fileName = suite.header ?? mainName;
  const inputs = suite.inputs;
  test.setTimeout(360_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/" + suite.name + "-ui-"));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  if (suite.tidyRule) await configureTidyRule(root,suite.tidyRule);
  const file = path.join(root, fileName);
  const main = path.join(root, mainName);
  await fs.writeFile(main, "int main() {}\n");
  if (suite.header) await fs.writeFile(file, "#pragma once\n");
  await fs.writeFile(path.join(root, "compile_commands.json"), JSON.stringify([...new Set([main,file])]
    .map(src => ({ directory: root, file:src, arguments: [suite.language === "cpp" ? "clang++" : "clang", suite.language === "cpp" ? "-std=c++20" : "-std=c17", ...(suite.warningFlags ?? (suite.tidyRule ? [] : ["-pedantic-errors"])), ...(suite.compilerFlags ?? []), "-c", src] }))));
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env });
  try {
    const page = await app.firstWindow();
    const checked: string[] = [], keyboard: string[] = [];
    const revisions: Record<string, object> = {};
    const digest = (text: string) => createHash("sha256").update(text).digest("hex");
    await page.evaluate(({name, rule}) => {
      const state = { sequence: 0, version: 0, codes: [] as string[], lines: [] as number[] };
      (window as any).clangPublication = state;
      window.sreda.onEvent(event => {
        if (event.type !== "lsp" || event.server !== "clangd" || event.method !== "textDocument/publishDiagnostics" ||
            typeof event.params.version !== "number" || !new URL(event.params.uri).pathname.endsWith("/" + name)) return;
        state.sequence++;
        state.version = event.params.version;
        const issues = event.params.diagnostics.filter((d: any) => d.severity <= 2 || (rule && d.code === rule));
        state.codes = issues.map((d: any) => String(d.code));
        state.lines = issues.map((d: any) => d.range.start.line + 1);
      });
    }, {name: fileName, rule: suite.tidyRule});
    const publication = () => page.evaluate(() => (window as any).clangPublication as {
      sequence: number; version: number; codes: string[]; lines: number[];
    });
    const treeFile = page.locator(".tree-item").getByText(fileName, { exact:true });
    await treeFile.click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    await problems.click();
    const openRevision = async (source: string) => {
      await page.locator(".tab-close").click();
      await expect(page.locator(".tab-close")).toHaveCount(0);
      await fs.writeFile(file, source);
      await treeFile.click();
      await expect(page.locator(".editor-tab.selected")).toHaveText(fileName);
    };
    for (const example of suite.examples) {
      const { id } = example;
      await test.step(id, async () => {
        if (example.client) await fs.writeFile(main, example.client);
        await openRevision(example.bad);
        const matchingRows = page.locator(".problems-list > div").filter({ has: page.getByText(example.ru, { exact: true }) });
        const row = matchingRows.first();
        await expect(row).toBeVisible();
        const before = await publication();
        expect(before.codes).toContain(example.code);
        const details = row.locator("details").filter({ has: page.locator("pre").filter({ hasText: example.before }) });
        if (await details.getAttribute("open") === null) await details.locator("summary").press("Enter");
        await expect(details).toHaveAttribute("open", "");
        await expect(details.locator("pre").first()).toHaveText(example.before);
        await expect(details.locator("pre").last()).toHaveText(example.after);
        await expect(row.getByRole("button", { name: /Официальная документация/ })).toBeVisible();
        if (example.action) {
          await row.locator(".problem-row").click();
          await editor.focus();
          await page.keyboard.press("Alt+Enter");
          const choices = page.getByRole("dialog").locator("button:has(svg.lucide-wrench)");
          const action = example.selectActionRu ? choices.filter({hasText:example.selectActionRu}) : choices.first();
          if (example.selectActionRu) {
            await expect(action).toBeVisible();
            for (let i=0;i<await choices.count() && !await action.evaluate(el=>el===document.activeElement);i++)
              await page.keyboard.press("ArrowDown");
          }
          await expect(action).toBeFocused();
          await page.keyboard.press("Enter");
          await expect(page.getByRole("dialog")).toHaveCount(0);
          if (id === suite.undo) {
            await page.keyboard.press("ControlOrMeta+Z");
            await expect(row).toBeVisible();
            await page.keyboard.press("ControlOrMeta+Shift+Z");
          }
          await page.keyboard.press("ControlOrMeta+S");
          await expect.poll(async () => tokens(await fs.readFile(file, "utf8"))).toEqual(tokens(example.good));
        } else await openRevision(example.good);
        await expect.poll(async () => {
          const updated = await publication();
          return updated.sequence > before.sequence && updated.codes.length === 0 &&
            (!example.action || updated.version > before.version);
        }).toBe(true);
        await expect(matchingRows).toHaveCount(0);
        await expect.poll(async () => {
          const status = page.getByRole("button", { name: /^Ошибки:/ });
          return (await status.innerText()) === "0" ? "" : "Errors: " + await page.locator(".problems-list").innerText();
        }).toBe("");
        checked.push(id);
        const updated = await publication();
        revisions[id] = { before: digest(example.bad), after: digest((await fs.readFile(file, "utf8")).replaceAll("\r\n","\n")),
          client: example.client && digest(await fs.readFile(main,"utf8")), line: before.lines[before.codes.indexOf(example.code)],
          beforeSequence: before.sequence, afterSequence: updated.sequence, beforeVersion: before.version, afterVersion: updated.version };
        if (example.action) keyboard.push(id);
      });
    }
    await page.evaluate(() => {
      window.sreda.onEvent(event => {
        if (event.type === "runExit") (window as any).exampleRunExit = event.code;
      });
    });
    await page.getByRole("button", { name: "Запустить", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).exampleRunExit), {timeout: 20000}).toBe(0);
    await expect(page.locator(".output-log")).toContainText("[exit 0]", { timeout: 20000 });
    if (executablePath) {
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async name =>
        [name, createHash("sha256").update(await fs.readFile(name)).digest("hex")])));
      const version = await app.evaluate(({ app }) => app.getVersion());
      const receipt = path.join(base, "ui-receipt.json");
      await fs.writeFile(receipt, JSON.stringify({ version, inputs: hashes, checked, keyboard, revisions }, null, 2) + "\n");
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit, { recursive: true });
      await fs.rename(receipt, path.join(audit, suite.name + "-ui.json"));
    }
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {});
    await app.close();
  }
}
