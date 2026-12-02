import {expect,test,_electron as electron} from "@playwright/test";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {composeServiceHelp} from "../../src/shared/compose-service-help";
import cases from "../../scripts/diagnostics/compose-service-cases.json" with {type:"json"};
import inputs from "../../scripts/diagnostics/compose-service-inputs.json" with {type:"json"};

test("Compose consistency checks and Alt+Enter follow YAML content in an imported Java project",async()=>{
  test.setTimeout(150000);
  const base = await fs.mkdtemp(path.resolve(".sreda/compose-service-"));
  const root = path.join(base,"java");
  await fs.mkdir(root);
  await fs.writeFile(path.join(root,"App.java"),"class App { public static void main(String[] args) {} }\n");
  const file = path.join(root,"stack-local.yaml");
  const prefix = "services:\n  worker:\n    image: busybox:latest\n";
  await fs.writeFile(file,prefix+cases[0].before+"\n");
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const compose = execFileSync("docker",["compose","version","--short"],{encoding:"utf8"}).trim();
  const validate = () => spawnSync("docker",["compose","-p","sreda-test","-f",file,"config","-q"],{cwd:root,encoding:"utf8"});
  const sha = (s:string|Buffer) => createHash("sha256").update(s).digest("hex");
  const verified:Record<string,object> = {};
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath, args:executablePath?[]:["."],
    cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page = await app.firstWindow();
    const tree = page.locator(".tree-item").filter({hasText:/^stack-local\.yaml$/});
    for (const c of cases) await test.step(c.id,async()=>{
      const original = prefix+c.before+"\n", expected = prefix+c.after+"\n";
      await fs.writeFile(file,original);
      const broken = validate();
      expect(broken.status).toBe(1);
      expect(broken.stderr).toContain(c.error);
      await tree.click();
      await expect(page.locator(".breadcrumbs")).toContainText("Docker Compose");
      if (c === cases[0]) await page.getByRole("button",{name:/^Проблемы/}).click();
      const guide = composeServiceHelp(c.code,"ru")!;
      const row = page.locator(".problems-list > div").filter({has:page.getByText(guide.title,{exact:true})});
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(guide.explanation);
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      await page.getByRole("textbox",{name:"Code editor"}).focus();
      await page.keyboard.press("Alt+Enter");
      const dialog = page.getByRole("dialog");
      const action = dialog.getByRole("button",{name:c.choice,exact:true});
      await expect(action).toBeVisible();
      const count = await dialog.getByRole("button").count();
      for (let i=0;i<count && !(await action.evaluate(b=>b===document.activeElement));i++) await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(row).toHaveCount(0);
      if (c.id === "fixed-name-both") {
        await page.keyboard.press("ControlOrMeta+z");
        await expect(row).toHaveCount(1);
        await page.keyboard.press("ControlOrMeta+Shift+z");
        await expect(row).toHaveCount(0);
      }
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(expected);
      const fixed = validate();
      expect(fixed.status,fixed.stderr).toBe(0);
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      verified[c.id]={before:sha(original),after:sha(expected),error:broken.stderr.trim(),choice:c.choice,accepted:true};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if (executablePath) {
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async f=>[f,sha(await fs.readFile(f))])));
      const result = {version:await app.evaluate(({app})=>app.getVersion()),compose,inputs:hashes,verified};
      const audit=path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      const temp=path.join(base,"receipt.json");
      await fs.writeFile(temp,JSON.stringify(result,null,2)+"\n");
      await fs.rename(temp,path.join(audit,"compose-service-ui.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
