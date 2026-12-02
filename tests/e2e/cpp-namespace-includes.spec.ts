import { expect, test, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const examples = [
  ["filesystem", "namespace fs = std::filesystem;", 'return fs::path{"lab.cpp"}.extension() == ".cpp";'],
  ["chrono", "namespace clock_types = ::std::chrono;", "return clock_types::seconds{42}.count() == 42;"],
  ["chrono", "using namespace std::chrono_literals;", "return (42ms).count() == 42;"],
  ["chrono", "using namespace std::literals::chrono_literals;", "return (2h).count() == 2;"],
  ["string", "using namespace std::string_literals;", 'return "abc"s.size() == 3;'],
  ["string_view", "using namespace std::literals::string_view_literals;", 'return "abc"sv.size() == 3;'],
  ["complex", "using namespace std::complex_literals;", "return (2i).imag() == 2;"],
  ["chrono", "using std::chrono::year;", "return year{2024}.is_leap();"],
  ["vector", "using Numbers = std::vector<int>;", "return Numbers{42}.front() == 42;"],
] as const;

for (const buildOnly of [true,false]) test("include from " + (buildOnly ? "a compiler error in a closed header" : "clangd in the editor"),async () => {
  test.setTimeout(120000);
  const base = await fs.mkdtemp(path.resolve(".sreda/std-namespace-"));
  const root = path.join(base,"лабораторная"), settings = path.join(base,"settings");
  await fs.mkdir(root);
  await fs.mkdir(settings);
  if (buildOnly) await fs.writeFile(path.join(settings,"settings.json"),JSON.stringify({tools:{clangd:path.join(base,"missing-clangd")}}));
  const file = path.join(root,"измерение.hpp");
  await fs.writeFile(file,"#pragma once\n");
  const main = path.join(root,"main.cpp");
  await fs.writeFile(main,"int main() {}\n");
  await fs.writeFile(path.join(root,"compile_flags.txt"),"-std=c++20\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:settings};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page=await app.firstWindow(),run=page.getByRole("button",{name:"Запустить",exact:true});
    for (const [i,[header,declaration,body]] of examples.entries()) await test.step(declaration,async()=>{
      const preamble = "#pragma once\n" + (i%2 ? "#include <cstddef>\nusing Size = std::size_t;\n" : "");
      const line = "/* время */ "+declaration;
      const source = preamble+line+"\ninline bool ok() { "+body+" }\n";
      const output = "library-ok-"+i;
      await fs.writeFile(main,'#include "измерение.hpp"\n#include <cstdio>\nint main(){ if(!ok()) return 1; std::puts("'+output+'"); }\n');
      await fs.writeFile(file,source);
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      if (buildOnly) await run.click();
      else {
        await page.locator(".tree-item").getByText("измерение.hpp",{exact:true}).click();
        await page.getByRole("button",{name:/^Проблемы/}).click();
      }
      const symbol = declaration.slice(declaration.indexOf("std::")).replace(/(?:<.*)?;$/,"");
      const row = page.locator(".problems-list > div").filter({has:page.getByText("Объявление "+symbol+" находится в <"+header+">.",{exact:false})}).first();
      await expect(row).toBeVisible();
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await row.locator(".problem-row").click();
      await page.getByRole("textbox",{name:"Code editor"}).focus();
      await page.keyboard.press("Alt+Enter");
      const dialog=page.getByRole("dialog");
      const action=dialog.getByRole("button",{name:"Подключить <"+header+">",exact:true});
      await expect(action).toBeVisible();
      await action.focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+s");
      const insertion=source.includes("using Size") ? "using Size" : line;
      await expect.poll(async()=>(await fs.readFile(file,"utf8")).replaceAll("\r\n","\n"))
        .toBe(source.replace(insertion,"#include <"+header+">\n"+insertion));
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\n"+output+"\\s+\\[exit 0\\]\\s*$"));
      await page.getByRole("button",{name:/^Проблемы/}).click();
      await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      await page.locator(".editor-tab.selected .tab-close").click();
    });
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
