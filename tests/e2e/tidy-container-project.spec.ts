import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("import a plain C++ folder, enable the inspection profile and fix the selected erase call",async () => {
  test.setTimeout(90000);
  const base = await fs.mkdtemp(path.resolve(".sreda/container-project-"));
  const root = path.join(base,"лабораторная");
  await fs.mkdir(root);
  const file = path.join(root,"main.cpp");
  const text = [
    "#include <algorithm>", "#include <vector>", "",
    "void discard(std::vector<int>& values) {",
    "  values.erase(std::remove(values.begin(), values.end(), 7)); // убрать все совпадения",
    "}", "int main() { std::vector<int> v{7,1,7,2}; discard(v); return v == std::vector<int>{1,2} ? 0 : 1; }","",
  ].join("\n");
  await fs.writeFile(file,text);
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],
    cwd:executablePath ? path.dirname(executablePath) : process.cwd(),env});
  try {
    const page = await app.firstWindow();
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    const editor = page.getByRole("textbox",{name:"Code editor"});
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Shift+a");
    await page.getByRole("button",{name:"Настроить проверки C/C++ (clang-tidy)"}).click();
    await expect(page.locator(".editor-tab.selected")).toHaveText(".clang-tidy");
    expect(await fs.readFile(path.join(root,".clang-tidy"),"utf8")).toContain("bugprone-inaccurate-erase");
    await page.locator(".editor-tab").filter({hasText:"main.cpp"}).click();
    await page.getByRole("button",{name:/^Проблемы/}).click();
    const row = page.locator(".problems-list > div").filter({hasText:"std::remove уплотняет элементы"});
    await expect(row).toBeVisible({timeout:20000});
    await row.locator(".problem-row").click();
    await editor.focus();
    await page.keyboard.press("Alt+Enter");
    await expect(page.getByRole("dialog").locator("button:has(svg.lucide-wrench)").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(()=>fs.readFile(file,"utf8")).toBe(text.replace("7)); //","7), values.end()); //"));
    await expect(row).toHaveCount(0);
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    await expect(page.locator(".output-log")).toContainText("[exit 0]",{timeout:25000});
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
