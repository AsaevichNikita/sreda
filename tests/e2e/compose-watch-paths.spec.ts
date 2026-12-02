import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("complete local Compose watch and label paths in an imported project",async()=>{
  const dir=await fs.mkdtemp(path.resolve(".sreda/watch-path-")),root=path.join(dir,"project");
  const config=path.join(root,"ops"),settings=path.join(config,"files"),file=path.join(config,"stack.yaml");
  await fs.mkdir(settings,{recursive:true});
  const doc=["services:","  web:","    image: nginx","    label_file: ./files/dev","    develop:","      watch:",
    "        - action: sync","          path: ./files/dev","          target: /usr/share/nginx/html",""].join("\n");
  await Promise.all([fs.writeFile(file,doc),fs.writeFile(path.join(settings,"development.labels"),"tier=dev\n"),fs.writeFile(path.join(root,"main.py"),"print(1)\n")]);
  const exe=process.env.SREDA_PACKAGED_EXE,env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(dir,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try {
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.locator(".tree-item").filter({hasText:/^ops$/}).click();
    await page.locator(".tree-item").filter({hasText:/^stack\.yaml$/}).click();
    for(const line of [3,7]){
      await editor.focus();await page.keyboard.press("ControlOrMeta+Home");
      for(let i=0;i<line;i++)await page.keyboard.press("ArrowDown");
      await page.keyboard.press("End");await page.keyboard.press("Control+Space");
      const item=page.locator(".suggest-widget.visible .monaco-list-row").filter({hasText:"development.labels"}).first();
      await expect(item).toBeVisible();await item.click();
    }
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(()=>fs.readFile(file,"utf8")).toBe(doc.replaceAll("./files/dev","./files/development.labels"));
  }finally{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});await app.close();}
});
