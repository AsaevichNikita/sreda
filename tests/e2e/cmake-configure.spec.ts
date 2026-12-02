import { test, expect, _electron as electron } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { prepareCMakeFolder, prepareImportedCMakeFolder, prepareCMakeProbeFolder, prefix } from "../../scripts/diagnostics/cmake-configure-fixtures";
import probeCases from "../../scripts/diagnostics/cmake-probe-cases.json" with { type: "json" };
import probeRules from "../../src/shared/cmake-probe-rules.json" with { type: "json" };
import probeInputs from "../../scripts/diagnostics/cmake-probe-inputs.json" with { type: "json" };
import genexCases from "../../scripts/diagnostics/cmake-genex-cases.json" with {type:"json"};
import genexRules from "../../src/shared/cmake-genex-rules.json" with {type:"json"};
import genexInputs from "../../scripts/diagnostics/cmake-genex-inputs.json" with {type:"json"};
import installCases from "../../scripts/diagnostics/cmake-install-cases.json" with {type:"json"};
import installInputs from "../../scripts/diagnostics/cmake-install-inputs.json" with {type:"json"};
import installRules from "../../src/shared/cmake-install-rules.json" with {type:"json"};
import targetCases from "../../scripts/diagnostics/cmake-configure-cases.json" with { type: "json" };
import importCases from "../../scripts/diagnostics/cmake-import-cases.json" with { type: "json" };
import targetRules from "../../src/shared/cmake-configure-rules.json" with { type: "json" };
import importRules from "../../src/shared/cmake-import-rules.json" with { type: "json" };
import targetInputs from "../../scripts/diagnostics/cmake-configure-inputs.json" with { type: "json" };
import importInputs from "../../scripts/diagnostics/cmake-import-inputs.json" with { type: "json" };

const suites = [
  {title:"CMake install and export failures in imported projects",name:"cmake-install",cases:installCases,files:installInputs,prepare:prepareCMakeFolder},
  {title:"CMake generator expressions select link dependencies in an imported project",
    name:"cmake-genex",cases:genexCases,files:genexInputs,prepare:prepareCMakeFolder},
  {title:"imported CMake compiler probes explain configuration failures and run after repair",
    name:"cmake-probes",cases:probeCases,files:probeInputs,prepare:prepareCMakeProbeFolder},
  {title:"importing a broken CMake project reveals the cause, navigates to the declaration and runs after repair",
    name:"cmake-configure",cases:targetCases,files:targetInputs,prepare:prepareCMakeFolder},
  {title:"imported CMake dependencies, PCH, generators, install rules and scripts",
    name:"cmake-imports",cases:importCases,files:importInputs,prepare:prepareImportedCMakeFolder},
];
const rules = {...targetRules,...importRules,...probeRules,...genexRules,...installRules};
for (const suite of suites) test(suite.title, async () => {
  const {cases,files} = suite;
  test.setTimeout(360_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/cmake-configure-ui-"));
  const root = path.join(base, "импортированный проект");
  await suite.prepare(root);
  const manifest = path.join(root, "CMakeLists.txt");
  const examples = Object.entries(cases);
  await fs.writeFile(manifest, prefix + examples[0][1].before + "\n");
  const env = { ...process.env, SREDA_WORKSPACE:root, SREDA_USER_DATA:path.join(base,"settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args:executablePath ? [] : ["."],
    cwd:executablePath ? path.dirname(executablePath) : process.cwd(), env });
  const checked: string[] = [], keyboard: string[] = [];
  const revisions:Record<string,object> = {};
  const digest = (s:string)=>createHash("sha256").update(s).digest("hex");
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button", {name:"Запустить",exact:true});
    const problems = page.getByRole("button", {name:/^Проблемы/});
    for (const [id, fixture] of examples) {
      await test.step(id, async () => {
        const before = prefix + fixture.before + "\n", after = prefix + fixture.after + "\n";
        if (id !== examples[0][0]) {
          await fs.writeFile(manifest, before);
          await run.click();
        }
        const guide = rules[fixture.code as keyof typeof rules];
        const row = page.locator(".problems-list > div").filter({has:page.getByText(guide.ru, {exact:true})}).first();
        await expect(row).toBeVisible({timeout:30000});
        await expect(row).toContainText(guide.title[0]);
        await expect(row).toContainText("CMakeLists.txt:" + fixture.line);
        await expect(row.getByRole("button", {name:/Официальная документация/})).toBeVisible();
        const beforeHash = digest(await fs.readFile(manifest,"utf8"));
        expect(beforeHash).toBe(digest(before));
        await row.locator(".problem-row").click();
        await expect(page.locator(".editor-tab.selected")).toHaveText("CMakeLists.txt");
        await expect(page.locator(".statusbar")).toContainText("Ln " + fixture.line + ",");
        if ("replacement" in fixture) {
          const apply = async () => {
            await page.getByRole("textbox", {name:"Code editor"}).focus();
            await page.keyboard.press("Alt+Enter");
            const dialog = page.getByRole("dialog"), action = dialog.locator(".command-list > button").first();
            await expect(action).toContainText("на «" + fixture.replacement + "»");
            await expect(action.locator(".fix-preview")).toHaveText(after.split("\n")[fixture.line - 1]);
            await expect(action).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveCount(0);
          };
          await apply();
          if (id === "alias-unknown-target" || id === "include-local-script" || id === "unknown-nested" || id === "install-file-extension") {
            await page.keyboard.press("ControlOrMeta+z");
            await expect(page.locator(".view-lines")).toContainText(before.split("\n")[fixture.line-1]);
            await apply();
          }
          await page.keyboard.press("ControlOrMeta+s");
          await expect.poll(() => fs.readFile(manifest,"utf8")).toBe(after);
          keyboard.push(id);
        }
        await page.locator(".editor-tab.selected .tab-close").click();
        if (!("replacement" in fixture)) await fs.writeFile(manifest, after);
        await run.click();
        await expect(page.locator(".output-log")).toContainText(/\ntarget-42\s+\[exit 0\]\s*$/, {timeout:30000});
        await problems.click();
        await expect(row).toHaveCount(0);
        await expect(page.getByRole("button", {name:/^Ошибки:/})).toHaveText("0");
        checked.push(id);
        revisions[id] = {before:beforeHash,after:digest(await fs.readFile(manifest,"utf8")),line:fixture.line,runtime:"target-42"};
      });
    }
    if (executablePath) {
      const inputs = Object.fromEntries(await Promise.all(files.map(async f =>
        [f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const version = await app.evaluate(({app})=>app.getVersion());
      const temp = path.join(base,"receipt.json");
      await fs.writeFile(temp, JSON.stringify({version, inputs, checked, keyboard, revisions}, null, 2) + "\n");
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      await fs.rename(temp,path.join(audit,suite.name + "-ui.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
