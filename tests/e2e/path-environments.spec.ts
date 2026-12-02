import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Compose distinguishes the bind source from the path inside the container",async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/compose-path-context-"));
  const root=path.join(base,"repo"), profile=path.join(base,"profile");
  await Promise.all([fs.mkdir(path.join(root,"config"),{recursive:true}),fs.mkdir(profile)]);
  const stack="services:\n  web:\n    volumes:\n      - './config/:./config/:ro'\n";
  await Promise.all([fs.writeFile(path.join(root,"stack.yml"),stack),
    fs.writeFile(path.join(root,"config","host-only.yaml"),"host: true\n"),
    fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale:"ru"}))]);
  const exe=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try {
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.locator(".tree-item").getByText("stack.yml",{exact:true}).click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Home");
    for (let i=0;i<3;i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    for (let i=0;i<4;i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Control+Space");
    const item=page.locator(".suggest-widget.visible .monaco-list-row").filter({hasText:"host-only.yaml"});
    await expect(item).toHaveCount(0);
    await page.keyboard.press("Escape");
    for (let i=0;i<"./config/:".length;i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Control+Space");
    await expect(item).toBeVisible();
    await page.keyboard.press("Escape");
    const scope=page.locator(".monaco-hover").getByText(/Путь внутри контейнера или образа/);
    const line=page.locator(".view-lines .view-line").filter({hasText:/\.\/config\/:\.\/config\//});
    const destination=await line.evaluate(el=>{
      const text=el.textContent!, column=text.lastIndexOf("config")+2;
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      let offset=0;
      while(walker.nextNode()) {
        const node=walker.currentNode,len=node.textContent!.length;
        if (offset+len>column) {
          const range=document.createRange();
          range.setStart(node,column-offset);
          range.setEnd(node,column-offset+1);
          const rect=range.getBoundingClientRect();
          return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        }
        offset+=len;
      }
      throw new Error("Compose target is outside the visible line");
    });
    await page.mouse.move(destination.x,destination.y);
    await expect(scope).toBeVisible();
    expect(await fs.readFile(path.join(root,"stack.yml"),"utf8")).toBe(stack);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});

test("complete paths from the editor using the syntax of each environment",async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/path-environment-"));
  const root=path.join(base,"repo"), config=path.join(root,"ops","config");
  const sep=process.platform==="win32"?"\\":"/";
  await Promise.all([
    fs.mkdir(config,{recursive:true}),
    fs.mkdir(path.join(root,"scripts"),{recursive:true}),
    fs.mkdir(path.join(root,"ci"),{recursive:true}),
    fs.mkdir(path.join(root,".github","workflows"),{recursive:true}),
  ]);
  await Promise.all([
    fs.writeFile(path.join(config,"worker settings.yaml"),"metrics: true\n"),
    fs.writeFile(path.join(root,"ci","deploy.yml"),"stages: [build]\n"),
  ]);
  const mountSource=[".","config","wor"].join(sep);
  const cases=[
    {file:"ops/stack.yml",row:4,after:" stale name:/etc/config:ro' # comment",
      doc:"services:\n  web:\n    image: busybox\n    volumes:\n      - '"+mountSource+" stale name:/etc/config:ro' # comment\n",
      choice:"worker settings.yaml",from:"wor stale name",to:"worker settings.yaml"},
    {file:"shell.ps1",row:0,after:'"',doc:'Set-Location "scr"\n',choice:"scripts",from:"scr",to:"scripts"+sep},
    {file:"shell.sh",row:0,after:"",doc:"cd scr\n",choice:"scripts",from:"scr",to:"scripts/"},
    {file:".gitlab-ci.yml",row:1,after:"'",doc:"include:\n  - local: '/ci/depl'\n",
      choice:"deploy.yml",from:"depl",to:"deploy.yml"},
    {file:".github/workflows/runner.yml",row:6,after:"",
      doc:"on: push\njobs:\n  test:\n    runs-on: windows-latest\n    steps:\n      - run: echo ok\n        working-directory: scr\n",
      choice:"scripts",from:"scr",to:"scripts\\"},
    {file:".github/workflows/powershell.yml",row:7,after:"",
      doc:"on: push\njobs:\n  test:\n    runs-on: windows-latest\n    steps:\n      - working-directory: ops\n        run: |\n          Set-Location con\n",
      choice:"config",from:"con",to:"config\\"},
    {file:".github/workflows/bash.yml",row:7,after:"",
      doc:"on: push\njobs:\n  test:\n    runs-on: windows-latest\n    steps:\n      - working-directory: ops\n        shell: bash\n        run: cd con\n",
      choice:"config",from:"con",to:"config/"},
  ];
  await Promise.all(cases.map(c=>fs.writeFile(path.join(root,c.file),c.doc)));
  const exe=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try {
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    const tree=page.locator(".tree-item");
    for (const folder of [/^ops$/,/^\.github$/,/^workflows$/]) {
      await tree.filter({hasText:folder}).click();
    }
    for (const c of cases) {
      const file=path.join(root,c.file);
      await tree.filter({hasText:path.basename(c.file)}).click();
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+Home");
      for (let i=0;i<c.row;i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("End");
      for (let i=0;i<c.after.length;i++) await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("Control+Space");
      const item=page.locator(".suggest-widget.visible .monaco-list-row").filter({hasText:c.choice}).first();
      await expect(item).toBeVisible({timeout:15000});
      await item.click();
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8"),{message:c.file}).toBe(c.doc.replace(c.from,c.to));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
