import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {composeServiceHelp} from "../../src/shared/compose-service-help";

test("insert a host path in an imported Compose file and preserve the container target",async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/path-ui-"));
  const root=path.join(base,"repo"), cfg=path.join(root,"cfg"), file=path.join(root,"stack.yml");
  await fs.mkdir(cfg,{recursive:true});
  await fs.writeFile(path.join(cfg,"worker-metrics.yaml"),"metrics: true\n");
  const doc="services:\n  web:\n    image: busybox\n    volumes:\n      - './cfg/wor:/etc/worker.yaml:ro' # метрики\n";
  await fs.writeFile(file,doc);
  await fs.writeFile(path.join(root,"main.py"),'open("./cfg/wor")\n');
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try {
    const page=await app.firstWindow(), editor=page.getByRole("textbox",{name:"Code editor"});
    // Capture only this test process's writes, preserving the user's clipboard.
    await app.evaluate(({clipboard})=>{clipboard.writeText=async(text:string)=>{(globalThis as any).copiedPath=text;};});
    await page.locator(".tree-item").filter({hasText:/^cfg$/}).click();
    await page.locator(".tree-item").filter({hasText:"worker-metrics.yaml"}).click({button:"right"});
    await page.getByRole("menuitem",{name:/Копировать относительный путь|Copy relative path/}).click();
    expect(await app.evaluate(()=>(globalThis as any).copiedPath)).toBe(path.join("cfg","worker-metrics.yaml"));
    for (const [name,lines,prefix,original] of [["stack.yml",4,"      - './cfg/wor",doc],["main.py",0,'open("./cfg/wor','open("./cfg/wor")\n']] as const) {
      await page.locator(".tree-item").filter({hasText:name}).click();await editor.focus();
      await page.keyboard.press("ControlOrMeta+Home");
      for(let i=0;i<lines;i++)await page.keyboard.press("ArrowDown");
      for(let i=0;i<prefix.length;i++)await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Control+Space");
      const choice=page.locator(".suggest-widget.visible .monaco-list-row").filter({hasText:"worker-metrics.yaml"}).first();
      await expect(choice).toBeVisible({timeout:18000});
      await choice.click();
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(path.join(root,name),"utf8")).toBe(original.replace("./cfg/wor","./cfg/worker-metrics.yaml"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});

for (const locale of ["ru","en"] as const) test("Compose mount repairs in the Problems panel, "+locale,async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/mount-ui-"));
  const root=path.join(base,"project"),profile=path.join(base,"profile");
  await Promise.all([fs.mkdir(root),fs.mkdir(profile)]);
  const file=path.join(root,"stack-local.yaml"),ru=locale==="ru", evidence=[];
  await fs.writeFile(path.join(profile,"settings.json"),JSON.stringify({locale}));
  const cases=[
    ["empty-mount-mode","'./cfg:/etc/app:'","'./cfg:/etc/app'"],
    ["desktop-propagation","'/:/host:ro,rslave'","'/:/host:ro,rprivate'"],
  ];
  const doc=(mount:string)=>"services:\n  node_exporter:\n    image: quay.io/prometheus/node-exporter:latest\n    volumes:\n      - "+mount+" # metrics\n";
  const validate=()=>spawnSync("docker",["compose","-p","sreda-fixture","-f",file,"config","--format","json"],{encoding:"utf8",cwd:root});
  await fs.writeFile(file,doc(cases[0][1]));
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:profile};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const exe=process.env.SREDA_PACKAGED_EXE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try {
    const page=await app.firstWindow();
    for (const [code,bad,good] of cases) {
      await fs.writeFile(file,doc(bad));
      const before=validate();
      if (code==="empty-mount-mode") {expect(before.status).toBe(1);expect(before.stderr).toContain("empty section between colons");}
      else expect(JSON.parse(before.stdout).services.node_exporter.volumes[0].bind.propagation).toBe("rslave");
      await page.locator(".tree-item").filter({hasText:"stack-local.yaml"}).click();
      await page.getByRole("button",{name:ru?/^Проблемы/:/^Problems/}).click();
      const help=composeServiceHelp(code,locale)!;
      const row=page.locator(".problems-list > div").filter({has:page.getByText(help.title,{exact:true})});
      await expect(row).toContainText(help.explanation,{timeout:12000});await row.locator(".problem-row").click();
      await page.getByRole("textbox",{name:"Code editor"}).focus();await page.keyboard.press("Alt+Enter");
      const action=page.getByRole("dialog").getByRole("button",{name:(ru?"Заменить на ":"Replace with ")+good,exact:true});
      await expect(action).toBeFocused();await page.keyboard.press("Enter");await expect(row).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+s");await expect.poll(()=>fs.readFile(file,"utf8")).toBe(doc(good));
      const after=validate();expect(after.status,after.stderr).toBe(0);
      const mount=JSON.parse(after.stdout).services.node_exporter.volumes[0];
      if (code==="desktop-propagation") {expect(mount.read_only).toBe(true);expect(mount.bind.propagation).toBe("rprivate");}
      evidence.push({code,before:doc(bad),after:doc(good),message:before.stderr.trim(),mount,title:help.title,keyboard:true});
      await page.locator(".editor-tab.selected .tab-close").click();
    }
    if (exe) {
      const files=["src/main/compose-service-diagnostics.ts","src/main/docker-desktop-context.ts","src/shared/compose-service-help.ts","tests/e2e/path-completion.spec.ts"];
      const hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,createHash("sha256").update(await fs.readFile(f)).digest("hex")])));
      const compose=spawnSync("docker",["compose","version","--short"],{encoding:"utf8"}).stdout.trim();
      const receipt=path.join(base,"receipt.json");
      await fs.writeFile(receipt,JSON.stringify({version:await app.evaluate(({app})=>app.getVersion()),locale,evidence,hashes,compose},null,2));
      await fs.mkdir(path.resolve(".sreda/diagnostic-audit"),{recursive:true});
      await fs.rename(receipt,path.resolve(".sreda/diagnostic-audit/mounts-"+locale+".json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
