import { expect, test, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { coroutineSuite } from "../../scripts/diagnostics/cpp-coroutine-fixtures";

test("Alt+Enter keeps the implicitly used new header and the user's comment", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/coroutine-include-")), root = path.join(base,"app");
  await fs.mkdir(root);
  const file = path.join(root,"main.cpp");
  const good = coroutineSuite.examples.find(s=>s.id === "allocator-static")!.good;
  const marked = "#include <new> // IWYU pragma: keep";
  const program = (directive:string) => good.replace(marked,directive);
  const plain = [
    "bool called = false;",
    "struct Ready {",
    "    bool await_ready() const noexcept { return true; }",
    "    template<class H> void await_suspend(H) const noexcept {}",
    "    void await_resume() const noexcept {}",
    "};",
    "struct Fire { struct promise_type {",
    "    Fire get_return_object() { return {}; }",
    "    Ready initial_suspend() noexcept { return {}; }",
    "    Ready final_suspend() noexcept { return {}; }",
    "    void unhandled_exception() noexcept {}",
    "    void return_void() noexcept {}",
    "}; };",
    "Fire work() { called = true; co_return; }",
    "int main() { work(); return called ? 0 : 1; }", "",
  ].join("\n");
  await fs.writeFile(path.join(root,"CMakeLists.txt"),[
    "cmake_minimum_required(VERSION 3.20)", "project(sample LANGUAGES CXX)",
    "add_executable(app main.cpp)", "target_compile_features(app PRIVATE cxx_std_20)","",
  ].join("\n"));
  await fs.writeFile(file,program(""));
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"profile")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button",{name:"Запустить",exact:true});
    const tree = page.locator(".tree-item").getByText("main.cpp",{exact:true});
    await page.evaluate(()=>{
      window.sreda.onEvent(event=>{
        if (event.type === "lsp" && event.server === "clangd" && event.method === "textDocument/publishDiagnostics" &&
            event.params.uri.endsWith("/main.cpp") && typeof event.params.version === "number")
          (window as any).coroutineIssues = event.params.diagnostics.map((d:any)=>d.code);
      });
    });
    await expect(page.getByRole("combobox",{name:"Цель сборки"})).toHaveValue("app",{timeout:30000});
    for (const [header,code,broken] of [
      ["new","implicit_coroutine_std_nothrow_type_not_found",program("")],
      ["coroutine","implied_coroutine_type_not_found",plain],
    ]) {
      await fs.writeFile(file,broken);
      await run.click();
      const row = page.locator(".problems-list > div").filter({hasText:header === "new" ?
        "При обработке отказа выделения кадра" : "Компилятор использует типы из <coroutine>"}).first();
      await expect(row).toBeVisible({timeout:20000});
      await row.locator(".problem-row").click();
      await expect.poll(()=>page.evaluate(()=>(window as any).coroutineIssues)).toContain(code);
      await page.getByRole("textbox",{name:"Code editor"}).focus();
      await page.keyboard.press("Alt+Enter");
      const action = page.getByRole("dialog").getByRole("button",{name:new RegExp("Подключить <"+header+">")}).first();
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ControlOrMeta+s");
      await expect.poll(()=>fs.readFile(file,"utf8")).toContain("#include <"+header+"> // IWYU pragma: keep");
      await expect.poll(()=>page.evaluate(()=>(window as any).coroutineIssues)).toEqual([]);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(/\[exit 0\]\s*$/,{timeout:20000});
      await page.locator(".editor-tab.selected .tab-close").click();
    }
    for (const comment of [""," // заголовок нужен библиотеке"]) {
      const directive = "#include <new>" + comment;
      await fs.writeFile(file,program(directive));
      await tree.click();
      await expect.poll(()=>page.evaluate(()=>(window as any).coroutineIssues)).toContain("unused-includes");
      await page.getByRole("button",{name:/^Проблемы/}).click();
      const issue = page.locator(".problem-row").filter({hasText:/included header new is not used directly/i}).first();
      await issue.click({timeout:10000});
      const editor = page.getByRole("textbox",{name:"Code editor"});
      await editor.focus();
      await page.keyboard.press("Alt+Enter");
      const action = page.getByRole("dialog").getByRole("button",{name:/Сохранить <new>/});
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+s");
      const expected = comment ? "#include <new> /* IWYU pragma: keep */" + comment : marked;
      await expect.poll(()=>fs.readFile(file,"utf8")).toBe(program(expected));
      await expect.poll(()=>page.evaluate(()=>(window as any).coroutineIssues)).toEqual([]);
      await expect(issue).toHaveCount(0);
      await run.click();
      await expect(page.locator(".output-log")).toContainText(/\[exit 0\]\s*$/,{timeout:20000});
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      await page.locator(".editor-tab.selected .tab-close").click();
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
