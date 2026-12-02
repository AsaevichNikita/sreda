import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("a deleted C++ assignment links to its reference member in a project header",async () => {
  const root = await fs.mkdtemp(path.resolve(".sreda/location-ui-"));
  const include = path.join(root,"public api"), header = path.join(include,"Entry.hpp"), source = path.join(root,"main.cpp");
  await fs.mkdir(include);
  await fs.writeFile(header,"#pragma once\nstruct Entry {\n  int& ref;\n};\n");
  await fs.writeFile(source,'#include "public api/Entry.hpp"\nint main() {\n  int x=0,y=42;\n  Entry a{x},b{y}; a=b;\n  return a.ref;\n}\n');
  await fs.writeFile(path.join(root,"compile_commands.json"),JSON.stringify([{file:source,directory:root,
    arguments:["clang++","-std=c++20","-c",source]}]));
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(root,".sreda","profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow(), selected = page.locator(".editor-tab.selected");
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    await page.getByRole("button",{name:/^Проблемы/}).click();
    const row = page.locator(".problems-list > div").filter({hasText:"Ссылочное поле нельзя перепривязать"});
    const link = row.getByRole("button",{name:/public api\/Entry\.hpp:3:\d+/});
    await expect(link).toBeVisible();
    const position = (await link.innerText()).split(":").slice(-2);
    await link.click();
    await expect(selected).toHaveText("Entry.hpp");
    await expect(page.locator(".statusbar")).toContainText("Ln 3, Col "+position[1]);
    await row.locator(".problem-row").click();
    await expect(selected).toHaveText("main.cpp");
    await page.getByRole("textbox",{name:"Code editor"}).focus();
    await page.keyboard.press("Alt+Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button",{name:/public api\/Entry\.hpp:3:\d+/}).click();
    await expect(dialog).toHaveCount(0);
    await expect(selected).toHaveText("Entry.hpp");
    await expect(page.locator(".statusbar")).toContainText("Ln 3, Col "+position[1]);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
