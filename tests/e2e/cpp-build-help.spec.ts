import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { constantSuite } from "../../scripts/diagnostics/cpp-constant-fixtures";
import { specialMemberSuite } from "../../scripts/diagnostics/cpp-special-member-fixtures";
import { coroutinePreamble, coroutineSuite } from "../../scripts/diagnostics/cpp-coroutine-fixtures";
import { castSuite } from "../../scripts/diagnostics/cpp-cast-fixtures";

for (const suite of ["constants","coroutines","casts"]) test(suite === "casts" ?
  "Run explains cast and member pointer failures in unopened imported headers" : suite === "coroutines" ?
  "Run explains coroutine failures in unopened imported headers" :
  "Run explains errors in unopened C++ headers and follows the compiler location", async () => {
  test.setTimeout(240_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/cpp-build-help-"));
  const root = path.join(base,"imported project");
  await fs.mkdir(path.join(root,"lib"),{recursive:true});
  const header = path.join(root,"lib","number.hpp"), main = path.join(root,"app.cpp");
  await fs.writeFile(path.join(root,"CMakeLists.txt"),[
    "cmake_minimum_required(VERSION 3.20)", "project(imported LANGUAGES CXX)",
    "add_executable(app app.cpp)", "target_compile_features(app PRIVATE cxx_std_20)",
    "target_compile_options(app PRIVATE -pedantic-errors)", "",
  ].join("\n"));
  await fs.writeFile(header,"#pragma once\n");
  await fs.writeFile(main,"int main() {}\n");
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const env = {...process.env,SREDA_WORKSPACE:root,SREDA_USER_DATA:path.join(base,"settings")};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({executablePath,args:executablePath ? [] : ["."],env,
    cwd:executablePath ? path.dirname(executablePath) : process.cwd()});
  try {
    const page = await app.firstWindow();
    const run = page.getByRole("button",{name:"Запустить",exact:true});
    const problems = page.getByRole("button",{name:/^Проблемы/});
    await expect(page.getByRole("combobox",{name:"Цель сборки"})).toHaveValue("app",{timeout:30000});
    const ids = ["assign-reference-member","eq-nonconst","copy-by-value","compare-order-return","divide-zero",
      "one-past-read","inactive-union","volatile-read","assert-comparison","constexpr-qualified-parameter","immediate-if-language"];
    const examples = suite === "casts" ? castSuite.examples : suite === "coroutines" ? coroutineSuite.examples :
      ids.map(id=>[...constantSuite.examples,...specialMemberSuite.examples].find(s=>s.id===id)!);
    const preamble = suite === "coroutines" ? coroutinePreamble : "";
    const cases = examples.map(example=>{
      const check = /\nint main\(\) \{ return \((.+)\) \? 0 : 1; \}/.exec(example.good)![1];
      return {id:example.id,ru:example.ru,bad:preamble+example.before,good:preamble+example.after,check};
    });
    if (suite === "constants") for (const [id,body] of [
      ["division-in-static-assert","static_assert(ratio(0)==42);"],
      ["division-in-immediate-call","int result(){ return ratio(0); }"],
    ]) {
      const bad = "consteval int ratio(int n){ return 84/n; }\n"+body;
      cases.push({id,ru:examples.find(s=>s.id==="divide-zero")!.ru,bad,good:bad.replace("ratio(0)","ratio(2)"),check:"ratio(2)==42"});
    }
    const verified:Record<string,{before:string;after:string;output:string}> = {};
    const digest = (data:string|Buffer)=>createHash("sha256").update(data).digest("hex");
    for (const sample of cases) await test.step(sample.id,async ()=>{
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      await fs.writeFile(header,"#pragma once\n"+sample.bad+"\n");
      const marker = "compiled-"+sample.id;
      await fs.writeFile(main,'#include <cstdio>\n#include "lib/number.hpp"\nint main(){ if (!('+sample.check+
        ')) return 1; std::puts("'+marker+'"); }\n');
      await run.click();
      const row = page.locator(".problems-list > div").filter({has:page.getByText(sample.ru,{exact:true})}).first();
      await expect(row).toBeVisible({timeout:20000});
      const before = suite === "casts" ? digest(await fs.readFile(header)) : "";
      await expect(row.getByRole("button",{name:/Официальная документация/})).toBeVisible();
      await expect(page.locator(".editor-tab")).toHaveCount(0);
      if (["assign-reference-member","division-in-static-assert","throwing-final","both-returns","static-inaccessible-base"].includes(sample.id)) {
        const link = row.getByRole("button",{name:/lib\/number\.hpp:\d+:\d+/}).first();
        const [,line,column] = (await link.innerText()).split(":");
        await link.click();
        await expect(page.locator(".editor-tab.selected")).toHaveText("number.hpp");
        await expect(page.locator(".statusbar")).toContainText("Ln "+line+", Col "+column);
        await page.locator(".editor-tab.selected .tab-close").click();
      }
      await fs.writeFile(header,"#pragma once\n"+sample.good+"\n");
      await run.click();
      await expect(page.locator(".output-log")).toContainText(new RegExp("\\n"+marker+"\\s+\\[exit 0\\]\\s*$"),{timeout:30000});
      await problems.click();
      await expect(row).toHaveCount(0);
      await expect(page.getByRole("button",{name:/^Ошибки:/})).toHaveText("0");
      if (suite === "casts") verified[sample.id]={before,after:digest(await fs.readFile(header)),output:marker};
    });
    if (suite === "casts" && executablePath) {
      const version=await app.evaluate(({app})=>app.getVersion());
      const inputs=Object.fromEntries(await Promise.all(castSuite.inputs.map(async name=>[name,digest(await fs.readFile(name))])));
      const temp=path.join(base,"receipt.json"), audit=path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(audit,{recursive:true});
      await fs.writeFile(temp,JSON.stringify({version,inputs,verified},null,2)+"\n");
      await fs.rename(temp,path.join(audit,"cpp-casts-build.json"));
    }
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{});
    await app.close();
  }
});
