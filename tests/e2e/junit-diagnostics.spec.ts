import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createLanguageTemplate } from "../../src/main/templates";

test("JUnit failures in a test-only Maven project navigate, offer Alt+Enter and clear after re-running", async () => {
  test.setTimeout(180000);
  await fs.mkdir(".sreda", { recursive: true });
  const base = await fs.mkdtemp(path.resolve(".sreda", "junit-ui-"));
  const template = await createLanguageTemplate(base, "template", "java-maven");
  const root = path.join(base, "tests-only");
  const dir = path.join(root, "src/test/java/sample");
  await fs.mkdir(dir, { recursive: true });
  await fs.copyFile(path.join(template, "pom.xml"), path.join(root, "pom.xml"));
  const cache = path.resolve(".sreda/diagnostic-sources/spring-m2");
  if (
    await fs.stat(cache).then(
      (s) => s.isDirectory(),
      () => false,
    )
  ) {
    await fs.mkdir(path.join(root, ".sreda"));
    await fs.symlink(
      cache,
      path.join(root, ".sreda/m2"),
      process.platform === "win32" ? "junction" : "dir",
    );
  }
  const file = path.join(dir, "SampleTest.java");
  const source = [
    "package sample;",
    "import org.junit.jupiter.api.*;",
    "import static org.junit.jupiter.api.Assertions.*;",
    "class SampleTest {",
    "    @Test void sum() {",
    "        assertEquals(30, 73);",
    "    }",
    "    @RepeatedTest(0) // repeat once",
    "    void repeat() {}",
    "}",
    "",
  ].join("\n");
  await fs.writeFile(file, source);
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "profile"),
  } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath: exe,
    cwd: exe ? path.dirname(exe) : process.cwd(),
    args: exe ? [] : ["."],
    env,
  });
  try {
    const page = await app.firstWindow();
    await expect(page.locator(".project-root")).toContainText("tests-only");
    async function runTests() {
      await page.keyboard.press("ControlOrMeta+Shift+A");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Запустить тесты" })
        .click();
    }
    await runTests();
    const problem = page.locator(".problems-list > div");
    const sum = problem.filter({
      has: page.locator(".problem-row", {
        hasText: "expected: <30> but was: <73>",
      }),
    });
    await expect(sum).toContainText("SampleTest.java:6", { timeout: 90000 });
    await expect(sum).toContainText("ожидаемое и фактическое");
    await sum.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 6,");
    const editor = page.getByRole("textbox", { name: "Code editor" });
    await expect(editor).toBeFocused();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await page.keyboard.insertText("assertEquals(30, 15 + 15);");
    const repetition = problem.filter({
      has: page.locator(".problem-row", { hasText: "positive 'value'" }),
    });
    await expect(repetition).toContainText("SampleTest.java:8");
    await repetition.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 8,");
    const fix = page
      .getByRole("dialog")
      .getByRole("button", { name: /Выполнить повторяемый тест один раз/ });
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".view-lines")).toContainText("@RepeatedTest(1)");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(page.locator(".view-lines")).toContainText("@RepeatedTest(0)");
    await page.keyboard.press("Alt+Enter");
    await expect(fix).toBeFocused();
    await page.keyboard.press("Enter");
    await runTests();
    await expect(page.locator(".output-log")).toContainText("[tests exit 0]", {
      timeout: 90000,
    });
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    await expect(page.locator(".problems-list")).not.toContainText(
      "positive 'value'",
    );
    await expect(page.locator(".problems-list")).not.toContainText(
      "expected: <30>",
    );
    expect(await fs.readFile(file, "utf8")).toContain(
      "@RepeatedTest(1) // repeat once",
    );
  } catch (error) {
    // A failed assertion can leave the disposable project dirty. Preserve
    // the error before Electron's unsaved-changes dialog delays teardown.
    console.error(error);
    console.error(
      await (
        await app.firstWindow()
      )
        .locator("body")
        .innerText()
        .then((s) => s.slice(-3200)),
    );
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) =>
        w.webContents.on("will-prevent-unload", (e) => e.preventDefault()),
      ),
    );
    throw error;
  } finally {
    await app.close();
  }
});
