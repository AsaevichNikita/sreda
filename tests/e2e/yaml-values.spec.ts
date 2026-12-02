import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";

test("Compose and Helm suggest the permitted scalar in a Java folder and keep YAML string types", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/yaml-choices-ui-")),
    root = path.join(base, "sample");
  await fs.mkdir(path.join(root, "chart"), { recursive: true });
  await fs.writeFile(
    path.join(root, "App.java"),
    "class App { public static void main(String[] args) {} }\n",
  );
  const compose = path.join(root, "compose.yaml"),
    chart = path.join(root, "chart/Chart.yaml");
  const initial =
    "services:\n  web:\n    image: nginx\n    cgroup: 'privat'  # namespace\n";
  await fs.writeFile(compose, initial);
  await fs.writeFile(
    chart,
    "apiVersion: v2\nname: demo\nversion: 1.0.0\nannotations:\n  artifacthub.io/prerelease: fals  # catalog\n",
  );
  const env = {
    ...process.env,
    SREDA_WORKSPACE: root,
    SREDA_USER_DATA: path.join(base, "settings"),
  };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({
    executablePath,
    args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(),
    env,
  });
  try {
    const page = await app.firstWindow(),
      tree = page.locator(".tree-item");
    await tree.filter({ hasText: /^compose\.yaml$/ }).click();
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const problem = page
      .locator(".problems-list > div")
      .filter({ hasText: "services.web.cgroup" });
    await expect(problem).toContainText("Допустимые значения поля");
    await expect(problem).toContainText('"private"');
    async function choose() {
      await problem.locator(".problem-row").click();
      await page.keyboard.press("Alt+Enter");
      const action = page
        .getByRole("dialog")
        .getByRole("button", {
          name: "Установить services.web.cgroup = 'private'",
        });
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await choose();
    await expect(problem).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(problem).toHaveCount(1);
    await choose();
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(() => fs.readFile(compose, "utf8"))
      .toBe(initial.replace("'privat'", "'private'"));
    await tree.filter({ hasText: /^chart$/ }).click();
    await tree.filter({ hasText: /^Chart\.yaml$/ }).click();
    const annotation = page
      .locator(".problems-list > div")
      .filter({ hasText: "annotations.artifacthub.io/prerelease" });
    await expect(annotation).toContainText('"false"');
    await annotation.locator(".problem-row").click();
    await page.keyboard.press("Alt+Enter");
    const action = page
      .getByRole("dialog")
      .getByRole("button", { name: /Установить .*prerelease = "false"/ });
    await expect(action).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(annotation).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(
        async () =>
          parse(await fs.readFile(chart, "utf8")).annotations[
            "artifacthub.io/prerelease"
          ],
      )
      .toBe("false");
    expect(await fs.readFile(chart, "utf8")).toContain('"false"  # catalog');
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});

test("Alt+Enter repairs a quoted Kubernetes port from the end of its line", async () => {
  const base = await fs.mkdtemp(path.resolve(".sreda/yaml-port-fix-"));
  const root = path.join(base, "project"), file = path.join(root, "pod.yaml");
  const original = ["apiVersion: v1", "kind: Pod", "metadata: {name: demo}", "spec:",
    "  containers:", "    - name: web", "      image: nginx", "      ports:",
    '        - containerPort: "8080"  # keep this comment',
    '        - containerPort: "70000"  # outside the port range', ""].join("\n");
  await fs.mkdir(root);
  await fs.writeFile(file, original);
  const env = { ...process.env, SREDA_WORKSPACE: root, SREDA_USER_DATA: path.join(base, "settings") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.SREDA_PACKAGED_EXE;
  const app = await electron.launch({ executablePath, args: executablePath ? [] : ["."],
    cwd: executablePath ? path.dirname(executablePath) : process.cwd(), env });
  try {
    const page = await app.firstWindow();
    await page.locator(".tree-item").filter({ hasText: /^pod\.yaml$/ }).click();
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const problems = page.locator(".problems-list > div");
    const validPort = problems.filter({ hasText: "spec.containers[0].ports[0].containerPort" });
    const invalidPort = problems.filter({ hasText: "spec.containers[0].ports[1].containerPort" });
    const dialog = page.getByRole("dialog");
    await expect(validPort).toBeVisible();
    await expect(invalidPort).toBeVisible();
    async function openFix(row: typeof validPort, line: number) {
      await row.locator(".problem-row").click();
      await expect(page.locator(".statusbar")).toContainText(`Ln ${line},`);
      await page.getByRole("textbox", { name: "Code editor" }).focus();
      await page.keyboard.press("End");
      await expect(page.locator(".statusbar")).toContainText(`Ln ${line}, Col ${original.split("\n")[line-1].length+1}`);
      await page.keyboard.press("Alt+Enter");
      await expect(dialog).toBeVisible();
    }
    await openFix(invalidPort, 10);
    await expect(dialog.getByText(/Укажите номер порта от 1 до 65535/)).toBeVisible();
    await expect(dialog.locator("button:has(svg.lucide-wrench)")).toHaveCount(0);
    await page.keyboard.press("Escape");
    const apply = async () => {
      await openFix(validPort, 9);
      await expect(dialog.getByRole("button", { name: /Установить .*containerPort = 8080/ })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(validPort).toHaveCount(0);
      await expect(invalidPort).toBeVisible();
    };
    await apply();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(validPort).toBeVisible();
    await apply();
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => fs.readFile(file, "utf8")).toBe(original.replace('"8080"', "8080"));
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.destroy())).catch(() => {});
    await app.close();
  }
});
