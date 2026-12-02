import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("Alt+Enter adds and retains typeinfo for typeid in a C++ lab",async()=>{
  const base = await fs.mkdtemp(path.resolve(".sreda/typeid-include-")), root=path.join(base,"lab");
  await fs.mkdir(root);
  const file = path.join(root,"main.cpp");
  const body = [
    "struct Base { virtual ~Base() = default; };","struct Item : Base {};",
    "bool isItem(Base& input) { return typeid(input) == typeid(Item); }",
    "int main(){ Base plain; Item item; return isItem(item) && !isItem(plain) ? 0 : 1; }","",
  ].join("\n");
  await fs.writeFile(file,body);
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],cwd:executablePath?path.dirname(executablePath):process.cwd(),env});
  try {
    const page=await app.firstWindow(), run=page.getByRole("button",{name:"Запустить",exact:true});
    const editor=page.getByRole("textbox",{name:"Code editor"});
    const problems=page.getByRole("button",{name:/^Проблемы/});
    for (const existing of [false,true]) {
      const program = existing ? "struct Item {};\nbool distinct() { return typeid(Item) != typeid(int); }\nint main(){ return distinct() ? 0 : 1; }\n" : body;
      if (existing) {
        await fs.writeFile(file,"#include <typeinfo> // runtime check\n"+program);
        await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
        await problems.click();
      } else { await run.click(); await problems.click(); }
      const row = page.locator(".problems-list > div").filter({hasText:existing ? /Included header typeinfo/ : "Оператор typeid использует"}).first();
      await expect(row).toBeVisible({timeout:20000});
      await row.locator(".problem-row").click();
      await editor.focus();
      await page.keyboard.press("Alt+Enter");
      const action=page.getByRole("dialog").getByRole("button",{name:existing ? /Сохранить <typeinfo> для typeid/ : /Подключить <typeinfo>/}).first();
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe((existing?"#include <typeinfo> /* IWYU pragma: keep */ // runtime check":"#include <typeinfo> // IWYU pragma: keep")+"\n"+program);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(/\$ [^\n]+\.exe[^\n]*\n\s*\[exit 0\]\s*$/,{timeout:20000});
      await problems.click();
      await expect(page.locator(".problems-list .problem-row")).toHaveCount(0);
      await page.locator(".editor-tab.selected .tab-close").click();
      await expect(page.locator(".editor-tab")).toHaveCount(0);
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
