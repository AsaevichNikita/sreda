import {expect, test, _electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import cases from "../../scripts/diagnostics/kubernetes-workload-cases.json" with {type:"json"};
import inputs from "../../scripts/diagnostics/kubernetes-workload-inputs.json" with {type:"json"};
import advice from "../../src/shared/kubernetes-workload-help.json" with {type:"json"};

const sha = (data:string|Buffer) => createHash("sha256").update(data).digest("hex");
for (const locale of ["ru","en"] as const) test("repair Deployment and Service resources in an imported Java project, "+locale,async()=>{
  test.setTimeout(240000);
  const root = await fs.mkdtemp(path.resolve(".sreda/kube-workload-")), project = path.join(root,"java");
  await fs.mkdir(project);
  await fs.writeFile(path.join(project,"Hello.java"),"class Hello { public static void main(String[] args) {} }\n");
  const file = path.join(project,"local.yaml");
  await fs.writeFile(file,cases[0].before);
  const env = {...process.env,SREDA_WORKSPACE:project,SREDA_USER_DATA:path.join(root,"profile")};
  await fs.mkdir(env.SREDA_USER_DATA);
  await fs.writeFile(path.join(env.SREDA_USER_DATA,"settings.json"),JSON.stringify({locale}));
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  const verified:Record<string,object> = {};
  try {
    const page = await app.firstWindow();
    const tree = page.locator(".tree-item").getByText("local.yaml",{exact:true});
    const editor = page.getByRole("textbox",{name:"Code editor"});
    const errorCount = page.getByRole("button",{name:locale==="ru"?/^Ошибки:/:/^Errors:/});
    for (const [i,sample] of cases.entries()) await test.step(sample.id,async()=>{
      if (i) await fs.writeFile(file,sample.before);
      await tree.click();
      await expect(page.locator(".breadcrumbs")).toContainText("Kubernetes");
      if (!i) await page.getByRole("button",{name:locale==="ru"?/^Проблемы/:/^Problems/}).click();
      const [title, explanation] = advice[sample.code as keyof typeof advice][locale];
      const row = page.locator(".problems-list > div").filter({has:page.getByText(title,{exact:true})});
      await expect(row).toHaveCount(1);
      await expect(errorCount).toHaveText(sample.code === "affinity-mode" ? "0" : "1");
      await expect(row).toContainText(explanation);
      await expect(row.getByRole("button",{name:locale==="ru"?/Официальная документация/:/Official documentation/})).toBeVisible();
      await row.locator(".problem-row").click();
      const cursor = /Ln (\d+), Col (\d+)/.exec(await page.locator(".statusbar").innerText());
      expect(cursor).toBeTruthy();
      await editor.focus();
      await page.keyboard.press("Alt+Enter");
      const dialog = page.getByRole("dialog");
      const label = locale === "ru" ? sample.choice : sample.choice.replace(/^Установить /,"Set ")
        .replace(/^Добавить метку /,"Add label ").replace(/^Удалить поле /,"Remove ");
      const action = dialog.getByRole("button",{name:label,exact:true});
      await expect(action).toBeVisible();
      const buttons = await dialog.getByRole("button").count();
      for (let j=0;j<buttons && !(await action.evaluate(b=>b===document.activeElement));j++)
        await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(row).toHaveCount(0);
      await expect(errorCount).toHaveText("0");
      if (sample.id === "readiness") {
        await page.keyboard.press("ControlOrMeta+z");
        await expect(row).toHaveCount(1);
        await page.keyboard.press("ControlOrMeta+Shift+z");
        await expect(row).toHaveCount(0);
      }
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(sample.after);
      verified[sample.id] = {before:sha(sample.before),after:sha(await fs.readFile(file)),rule:sample.code,
        choice:sample.choice,line:Number(cursor![1]),column:Number(cursor![2]),remaining:0};
      await page.locator(".editor-tab.selected .tab-close").click();
    });
    if (exe) {
      const hashes = Object.fromEntries(await Promise.all(inputs.map(async name=>[name,sha(await fs.readFile(name))])));
      const report = {version:await app.evaluate(({app})=>app.getVersion()),locale,inputs:hashes,verified};
      const audit = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      const temp = path.join(root,"receipt.json");
      await fs.writeFile(temp,JSON.stringify(report,null,2)+"\n");
      await fs.rename(temp,path.join(audit,"kubernetes-workload-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
