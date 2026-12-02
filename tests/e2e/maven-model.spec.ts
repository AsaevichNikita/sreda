import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

test("a Maven build without a main class opens the nested POM and repairs packaging and scope", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda", "maven-model-ui-")),
    root = path.join(base, "workspace");
  const nested = path.join(root, "модули"),
    leaf = path.join(nested, "lib"),
    file = path.join(nested, "pom.xml");
  await fs.mkdir(leaf, { recursive: true });
  await fs.mkdir(path.join(root, ".mvn"));
  await fs.writeFile(path.join(root, ".mvn/maven.config"), "--offline\n");
  const pom = (id: string, more: string) =>
    [
      "<project>",
      "  <modelVersion>4.0.0</modelVersion>",
      "  <groupId>local.sreda</groupId>",
      "  <artifactId>" + id + "</artifactId>",
      "  <version>1</version>",
      more,
      "</project>",
      "",
    ].join("\n");
  const rootText = pom(
    "root",
    "  <packaging>pom</packaging>\n  <modules><module>модули</module></modules>",
  );
  await fs.writeFile(path.join(root, "pom.xml"), rootText);
  await fs.writeFile(
    path.join(leaf, "pom.xml"),
    pom("lib", "  <packaging>pom</packaging>"),
  );
  const original = pom(
    "nested",
    [
      "  <packaging>jar</packaging> <!-- сборка -->",
      "  <modules><module>lib</module></modules>",
      "  <dependencies><dependency>",
      "    <groupId>org.slf4j</groupId><artifactId>slf4j-api</artifactId><version>1.7.36</version>",
      "    <scope>compil</scope> <!-- библиотека -->",
      "  </dependency></dependencies>",
    ].join("\n"),
  );
  await fs.writeFile(file, original);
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
    await expect(
      page.getByRole("button", { name: "workspace", exact: true }),
    ).toBeVisible();
    const build = page.getByRole("button", { name: /^Собрать/ });
    const problems = page.getByRole("button", { name: /^Проблемы/ });
    const rows = page.locator(".problems-list > div");
    const pick = async (label: string) => {
      await page.keyboard.press("Alt+Enter");
      await expect(
        page
          .getByRole("dialog")
          .getByRole("button", { name: label, exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
    };
    await build.click();
    const aggregate = rows.filter({ hasText: "Этот POM перечисляет модули" });
    await expect(aggregate).toContainText("pom.xml:6", { timeout: 30000 });
    await expect(
      aggregate.getByText("Stack Overflow", { exact: false }),
    ).toBeVisible();
    await aggregate.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 6,");
    await pick("Указать pom для сборки модулей");
    const editor = page.locator(".view-lines");
    await expect(editor).toContainText(
      "<packaging>pom</packaging> <!-- сборка -->",
    );
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(editor).toContainText("<packaging>jar</packaging>");
    await pick("Указать pom для сборки модулей");
    await page.keyboard.press("Control+F9");
    const log = page.locator(".output-log");
    await expect(log).toContainText("[exit 0]", { timeout: 30000 });
    await problems.click();
    const scope = rows.filter({
      hasText: "У этой зависимости неизвестный scope",
    });
    await expect(scope).toContainText("pom.xml:10");
    await scope.locator(".problem-row").click();
    await expect(page.locator(".statusbar")).toContainText("Ln 10,");
    await pick("Указать область зависимости compile");
    await expect(editor).toContainText(
      "<scope>compile</scope> <!-- библиотека -->",
    );
    await page.keyboard.press("Control+F9");
    await expect
      .poll(() => log.innerText())
      .toMatch(/BUILD SUCCESS[\s\S]*\[exit 0\]\s*$/);
    await expect(page.getByRole("button", { name: /^Собрать/ })).toBeEnabled();
    await problems.click();
    await expect(scope).toHaveCount(0);
    expect(await fs.readFile(file, "utf8")).toBe(
      original.replace(">jar<", ">pom<").replace(">compil<", ">compile<"),
    );
    expect(await fs.readFile(path.join(root, "pom.xml"), "utf8")).toBe(
      rootText,
    );
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
