import {expect,test,_electron as electron} from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("choose a non-default repeated variant alternative after the active index changes",async()=>{
  const base=await fs.mkdtemp(path.resolve(".sreda/variant-choice-")), src=path.join(base,"main.cpp");
  const before=[
    "#include <variant>", "#include <cstdio>", "int main() {",
    "  std::variant<int,int,int> item(std::in_place_index<0>,7);",
    "  item.emplace<2>(42);","  auto n = std::get<int>(item);",
    '  std::printf("choice=%d\\n",n);',"  return n != 42;","}","",
  ].join("\n");
  await fs.writeFile(src,before);
  await fs.writeFile(path.join(base,"compile_flags.txt"),"-std=c++20\n");
  const executablePath=process.env.SREDA_PACKAGED_EXE;
  const env={...process.env,SREDA_WORKSPACE:base,SREDA_USER_DATA:path.join(base,".settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({executablePath,args:executablePath?[]:["."],env,cwd:executablePath?path.dirname(executablePath):process.cwd()});
  try {
    const page=await app.firstWindow();
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    await page.getByRole("button",{name:/^Проблемы/}).click();
    const row=page.locator(".problems-list > div").filter({has:page.getByText(/Доступ по типу требует ровно одного вхождения/)}).first();
    await row.locator(".problem-row").click();
    await page.getByRole("textbox",{name:"Code editor"}).focus();
    await page.keyboard.press("Alt+Enter");
    const dialog=page.getByRole("dialog");
    for (const index of [0,1,2]) await expect(dialog.getByRole("button",{name:"Прочитать альтернативу "+index+" (int)",exact:true})).toBeVisible();
    await dialog.getByRole("button",{name:"Прочитать альтернативу 2 (int)",exact:true}).focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(async()=>(await fs.readFile(src,"utf8")).replaceAll("\r\n","\n")).toBe(before.replace("std::get<int>","std::get<2>"));
    await expect(row).toHaveCount(0);
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    await expect(page.locator(".output-log")).toContainText(/\nchoice=42\s+\[exit 0\]\s*$/);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
