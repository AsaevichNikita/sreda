import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("enable arithmetic inspections in an already open C++ folder and reload an edited profile",async () => {
  test.setTimeout(90000);
  const base = await fs.mkdtemp(path.resolve(".sreda/inspections-ui-")), root = path.join(base,"project");
  await fs.mkdir(root);
  const src = path.join(root,"main.cpp"), cfg = path.join(root,".clang-tidy");
  await fs.writeFile(src,"double mean(int a, int b) {\n  return a / b;\n}\nint main() { return mean(5, 2) == 2.5 ? 0 : 1; }\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow();
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    const sourceTab = page.locator(".editor-tab").filter({hasText:"main.cpp"});
    const cfgTab = page.locator(".editor-tab").filter({hasText:".clang-tidy"});
    const editor = page.getByRole("textbox",{name:"Code editor"});
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+Shift+a");
    await page.getByRole("button",{name:"Настроить проверки C/C++ (clang-tidy)"}).click();
    await expect(cfgTab).toBeVisible();
    expect(await fs.readFile(cfg,"utf8")).toContain("bugprone-integer-division");
    await sourceTab.click();
    await page.getByRole("button",{name:/^Проблемы/}).click();
    const row = page.locator(".problems-list > div").filter({hasText:"Оба операнда деления целые"});
    await expect(row).toBeVisible({timeout:20000});
    await row.locator(".problem-row").click();
    await editor.focus();
    await page.keyboard.press("Alt+Enter");
    const fix = page.getByRole("dialog").getByRole("button",{name:/Выполнить деление в типе double/});
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => fs.readFile(src,"utf8")).toContain("static_cast<double>(a) / b");
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    await expect(page.locator(".output-log")).toContainText("[exit 0]",{timeout:20000});
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+z");
    await page.getByRole("button",{name:/^Проблемы/}).click();
    await expect(row).toBeVisible();
    await cfgTab.click();
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText("Checks: '-*,bugprone-sizeof-expression'\n");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => fs.readFile(cfg,"utf8")).toBe("Checks: '-*,bugprone-sizeof-expression'\n");
    await sourceTab.click();
    await expect(row).toHaveCount(0,{timeout:15000});
    await page.keyboard.press("ControlOrMeta+Shift+a");
    await page.getByRole("button",{name:"Настроить проверки C/C++ (clang-tidy)"}).click();
    expect(await fs.readFile(cfg,"utf8")).toBe("Checks: '-*,bugprone-sizeof-expression'\n");
  } finally {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(()=>{});
    await app.close();
  }
});
