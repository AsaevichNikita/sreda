import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("both LLD definitions and call sites open the right source in an imported project", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/link-sites-"));
  const root = path.join(base, "лабораторная");
  const left = "модуль 1/part.cpp", right = "модуль 2/part.cpp";
  for (const file of [left, right]) await fs.mkdir(path.join(root, path.dirname(file)), {recursive:true});
  await fs.writeFile(path.join(root, "CMakeLists.txt"), [
    "cmake_minimum_required(VERSION 3.20)", "project(lab LANGUAGES CXX)",
    'add_executable(app main.cpp "' + left + '" "' + right + '")', "",
  ].join("\n"));
  const cases = [
    { title:"Несколько определений одного символа", main:"int value();", check:"value() == 20",
      one:"// left\nint value() { return 20; }\n", two:"// right\n\nint value() { return 22; }\n",
      lines:[2,3], repair:"int backup() { return 22; }", needle:"int value() { return 22; }" },
    { title:"Не найдена реализация символа", main:"int left(); int right();", check:"left() + right() == 42",
      one:"int value();\nint left() {\n  return value();\n}\n", two:"int value();\n\nint right() {\n  return value();\n}\n",
      lines:[3,4], repair:"int value() { return 21; }", needle:"int value();" },
  ];
  async function stage(item: typeof cases[number]) {
    const main = '#include <cstdio>\n' + item.main + '\nint main() { if (!(' + item.check +
      ')) return 1; std::puts("link-sites-42"); }\n';
    await Promise.all([[left,item.one], [right,item.two], ["main.cpp",main]].map(([file,text]) =>
      fs.writeFile(path.join(root,file),text)));
  }
  await stage(cases[0]);
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath, args:executablePath?[]:["."],
    cwd:executablePath?path.dirname(executablePath):process.cwd(), env});
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button",{name:"Запустить",exact:true});
    const problems = page.getByRole("button",{name:/^Проблемы/});
    await expect(page.getByRole("combobox",{name:"Цель сборки"})).toHaveValue("app",{timeout:30000});
    for (const item of cases) await test.step(item.title, async () => {
      if (item !== cases[0]) await stage(item);
      await run.click();
      const row = page.locator(".problems-list > div").filter({has:page.getByText(item.title,{exact:true})});
      await expect(row.locator(".diagnostic-location")).toHaveCount(2,{timeout:20000});
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      for (const [i,file] of [left,right].entries()) {
        await row.getByRole("button",{name:file + ":" + item.lines[i] + ":1",exact:true}).click();
        await expect(page.locator(".breadcrumb-path")).toHaveAttribute("title",path.join(root,file));
        await expect(page.locator(".statusbar")).toContainText("Ln " + item.lines[i] + ", Col 1");
      }
      const editor = page.getByRole("textbox",{name:"Code editor"});
      await editor.focus();
      if (item.needle === "int value();") await page.keyboard.press("ControlOrMeta+Home");
      else await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await page.keyboard.insertText(item.repair);
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(() => fs.readFile(path.join(root,right),"utf8")).toBe(item.two.replace(item.needle,item.repair));
      await run.click();
      await expect(page.locator(".output-log")).toContainText(/\nlink-sites-42\s+\[exit 0\]\s*$/, {timeout:20000});
      await problems.click();
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      await expect(row).toHaveCount(0);
      while (await page.locator(".editor-tab.selected .tab-close").count()) {
        await page.locator(".editor-tab.selected .tab-close").click();
      }
    });
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
