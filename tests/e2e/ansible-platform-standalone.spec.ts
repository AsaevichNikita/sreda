import {test,expect,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("detect collection task lists from the contents of YAML files",async()=>{
  const root=await fs.mkdtemp(path.resolve(".sreda/ansible-standalone-"));
  const file=path.join(root,"maintenance.yml");
  await fs.writeFile(file,[
    "- ansible.windows.win_firewall:",
    "    state: enabled",
    "    profiles: [Domain, Publix]",
    "- community.docker.docker_compose_v2:",
    "    project_src: ./app",
    "    pull: alwayz",
    "- kubernetes.core.k8s_scale:",
    "    name: api",
    "    kind: Deployment",
    "    replicas: three",
    "",
  ].join("\n"));
  const exe=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(root,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath:exe,args:exe?[]:["."],cwd:exe?path.dirname(exe):process.cwd(),env});
  try{
    const page=await app.firstWindow(),editor=page.getByRole("textbox",{name:"Code editor"});
    await page.locator(".tree-item").getByText("maintenance.yml",{exact:true}).click();
    await page.locator(".panel-tabs > button").filter({hasText:"Проблемы"}).click();
    const rows=page.locator(".problems-list > div");
    await expect(rows.filter({hasText:"kubernetes.core.k8s_scale.replicas"})).toHaveCount(1);
    await expect(rows.filter({hasText:"community.docker.docker_compose_v2.pull"})).toHaveCount(1);
    const profiles=rows.filter({hasText:"ansible.windows.win_firewall.profiles"});
    await profiles.locator(".problem-row").click();await editor.focus();
    await page.keyboard.press("Alt+Enter");
    const action=page.getByRole("dialog").getByRole("button",{name:"Установить profiles = Public",exact:true});
    await action.focus();await page.keyboard.press("Enter");
    await expect(profiles).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(()=>fs.readFile(file,"utf8")).toContain("profiles: [Domain, Public]");
  }finally{
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
