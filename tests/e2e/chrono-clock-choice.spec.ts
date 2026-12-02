import { expect, test, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("the alternative clock and Sunday numbering work together in a runnable project", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/chrono-choices-"));
  const file = path.join(base, "main.cpp");
  let source = [
    "#include <chrono>",
    "#include <cstdio>",
    "int main() {",
    "  auto point = std::chrono::milliseconds::now();",
    "  std::chrono::system_clock::to_time_t(point);",
    "  std::chrono::weekday day = std::chrono::Sunday;",
    "  unsigned n = day;",
    '  std::printf("Sunday = %u\\n", n);',
    "  return n != 0;",
    "}", "",
  ].join("\n");
  await fs.writeFile(file, source);
  await fs.writeFile(path.join(base,"compile_flags.txt"),"-std=c++20\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:base,SREDA_USER_DATA:path.join(base,".settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow();
    await page.locator(".tree-item").getByText("main.cpp",{exact:true}).click();
    await page.getByRole("button",{name:/^Проблемы/}).click();
    for (const [explanation, title, before, after] of [
      ["Текущее показание возвращает", "Прочитать системные часы для календарной метки", "milliseconds::now()", "system_clock::now()"],
      ["Для номера дня недели выберите", "Получить номер дня по C (воскресенье = 0)", "n = day;", "n = day.c_encoding();"],
    ]) {
      const row = page.locator(".problems-list > div").filter({has:page.getByText(explanation,{exact:false})}).first();
      await row.locator(".problem-row").click();
      await page.getByRole("textbox",{name:"Code editor"}).focus();
      await page.keyboard.press("Alt+Enter");
      const dialog = page.getByRole("dialog");
      const choice = dialog.getByRole("button",{name:title,exact:true});
      await expect(choice).toBeVisible();
      await choice.focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+s");
      source = source.replace(before,after);
      await expect.poll(async ()=>(await fs.readFile(file,"utf8")).replaceAll("\r\n","\n")).toBe(source);
      await expect(row).toHaveCount(0);
    }
    await page.getByRole("button",{name:"Запустить",exact:true}).click();
    await expect(page.locator(".output-log")).toContainText(/\nSunday = 0\s+\[exit 0\]\s*$/);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
