import {test,expect,_electron as electron} from "@playwright/test";
import {createHash} from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import {flowCases} from "../../scripts/diagnostics/clang-flow-fixtures";
import {tokens} from "../../scripts/diagnostics/native-example";
import inputs from "../../scripts/diagnostics/clang-flow-inputs.json" with {type:"json"};

const sha=(text:string|Buffer)=>createHash("sha256").update(text).digest("hex");
for (const lang of ["c","cpp"]) test("inspect and repair "+lang+" execution paths in an imported folder",async ()=>{
  test.setTimeout(300000);
  const root=await fs.mkdtemp(path.resolve(".sreda/flow-ui-")),project=path.join(root,"чужой проект");
  await fs.mkdir(project);
  const file=path.join(project,"main."+lang);
  const examples=flowCases.filter(e=>e.language===lang);
  await fs.writeFile(file,examples[0].bad);
  const env={...process.env,SREDA_WORKSPACE:project,SREDA_USER_DATA:path.join(root,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  const revisions:Record<string,unknown>={};
  try {
    const page=await app.firstWindow(),tree=page.locator(".tree-item").getByText(path.basename(file),{exact:true});
    const inspect=page.getByRole("button",{name:"Проверить пути выполнения в файле (clang-tidy)",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"});
    await page.evaluate(()=>{(window as any).flowRuns=[];window.sreda.onEvent(e=>{if(e.type==="runExit")(window as any).flowRuns.push(e.code);});});
    for (const [i,sample] of examples.entries()) await test.step(sample.code,async()=>{
      if (i) {
        await page.locator(".editor-tab.selected .tab-close").click();
        await fs.writeFile(file,sample.bad);
      }
      await tree.click();
      const before=sha(await fs.readFile(file));
      if (!i) {
        await editor.focus();
        await page.keyboard.press("ControlOrMeta+Shift+a");
        await page.getByRole("dialog").getByRole("button",{name:/Проверить пути выполнения/}).click();
      } else await inspect.click();
      await expect(page.locator(".statusbar")).toContainText("Проверка завершена, замечания",{timeout:25000});
      const row=page.locator(".problems-list > div").filter({has:page.getByText(sample.ru,{exact:true})}).first();
      await expect(row).toBeVisible({timeout:25000});
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      const status=await page.locator(".statusbar").innerText();
      const location=/Ln (\d+), Col (\d+)/.exec(status);
      expect(location,status).toBeTruthy();
      if (sample.fix) {
        await editor.focus();
        await page.keyboard.press("Alt+Enter");
        const action=page.getByRole("dialog").locator("button:has(svg.lucide-wrench)").first();
        await expect(action).toBeFocused();
        await page.keyboard.press("Enter");
        if (sample.code==="bugprone-use-after-move") {
          await page.keyboard.press("ControlOrMeta+z");
          await expect(page.locator(".view-lines")).toContainText("return src.size();");
          await page.keyboard.press("ControlOrMeta+Shift+z");
        }
        await page.keyboard.press("ControlOrMeta+s");
        await expect.poll(async()=>tokens(await fs.readFile(file,"utf8"))).toEqual(tokens(sample.good));
      } else {
        await editor.focus(); await page.keyboard.press("ControlOrMeta+a");
        await editor.evaluate((el,source)=>{
          const clipboardData=new DataTransfer();
          clipboardData.setData("text/plain",source);
          el.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData}));
        },sample.good);
        // Inspection saves modified buffers before invoking the analyzer.
      }
      await inspect.click();
      await expect(page.locator(".statusbar")).toContainText("Проверка завершена без замечаний",{timeout:25000});
      await expect(row).toHaveCount(0);
      const after=(await fs.readFile(file,"utf8")).replaceAll("\r\n","\n");
      expect(tokens(after)).toEqual(tokens(sample.good));
      const n=await page.evaluate(()=>(window as any).flowRuns.length);
      await page.getByRole("button",{name:"Запустить",exact:true}).click();
      await expect.poll(()=>page.evaluate(()=>(window as any).flowRuns.slice(-1)[0]),{timeout:20000}).toBe(0);
      await expect.poll(()=>page.evaluate(()=>(window as any).flowRuns.length),{timeout:20000}).toBe(n+1);
      expect(await page.evaluate(()=>(window as any).flowRuns.at(-1))).toBe(0);
      revisions[sample.code]={before,after:sha(after),line:Number(location![1]),column:Number(location![2]),keyboard:sample.fix,run:0};
    });
    if (executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const hashes=Object.fromEntries(await Promise.all(inputs.map(async f=>[f,sha(await fs.readFile(f))])));
      const receipt=path.join(root,"ui.json");
      await fs.writeFile(receipt,JSON.stringify({version,inputs:hashes,revisions},null,2));
      await fs.rename(receipt,path.resolve(".sreda/diagnostic-audit/clang-flow-"+lang+"-ui.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
