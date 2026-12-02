import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { stringify, parse } from "yaml";
import fixtures from "../../scripts/diagnostics/ansible-cases.json" with { type: "json" };
import inputs from "../../scripts/diagnostics/ansible-inputs.json" with { type: "json" };
import {
  ansibleModules,
  ansibleCode,
  ansibleExample,
} from "../../src/shared/ansible";

type Pair = { before: Record<string, unknown>; after: Record<string, unknown> };
const cases = Object.entries<Pair>(fixtures);
const play = (batch: [string, Pair][], current: Set<string>) => [
  {
    name: "Local validation",
    hosts: "localhost",
    gather_facts: false,
    tasks: batch.map(([id, pair]) => ({
      name: id,
      ["ansible.builtin." + id.split("/")[0]]: current.has(id)
        ? pair.after
        : pair.before,
    })),
  },
];

test("Ansible module arguments in an imported Java project have explanations and keyboard corrections", async () => {
  test.setTimeout(900_000);
  const base = await fs.mkdtemp(path.resolve(".sreda/ansible-ui-")),
    root = path.join(base, "example");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "App.java"),
    "class App { public static void main(String[] args) {} }\n",
  );
  const file = path.join(root, "rollout.yaml"),
    note = "# Keep the playbook comment\n";
  await fs.writeFile(file, note);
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
    const page = await app.firstWindow();
    const tree = page
      .locator(".tree-item")
      .filter({ hasText: /^rollout\.yaml$/ });
    await tree.click();
    await page.getByRole("button", { name: /^Проблемы/ }).click();
    const editor = page.getByRole("textbox", { name: "Code editor" });
    const openRevision = async (source: string) => {
      await page.locator(".tab-close").click();
      await expect(page.locator(".tab-close")).toHaveCount(0);
      await fs.writeFile(file, note + source);
      await tree.click();
      await expect(page.locator(".editor-tab.selected")).toHaveText(
        "rollout.yaml",
      );
    };
    const checked: string[] = [],
      keyboard: string[] = [];
    for (let i = 0; i < cases.length; i += 10) {
      const batch = cases.slice(i, i + 10),
        fixed = new Set<string>();
      await openRevision(stringify(play(batch, fixed)));
      for (const [id, pair] of batch)
        await test.step(id, async () => {
          const [module, kind, key] = id.split("/");
          const rule = ansibleModules[module].rules.find(
            (r) => ansibleCode(module, r) === id,
          )!;
          const ctx = {
            source: "Ansible",
            code: id,
            message: "",
            reference: {
              provider: "ansible-core",
              url: "",
              code: id,
              summary: "",
            },
          };
          const sample = ansibleExample(ctx, "ru")!;
          expect(sample.explanation).toContain(key);
          const row = page
            .locator(".problems-list > div")
            .filter({
              has: page.getByText(sample.explanation, { exact: true }),
            });
          await expect(row).toHaveCount(1);
          const details = row
            .locator("details")
            .filter({ hasText: "Пример исправления" });
          await expect(details.locator("pre").first()).toHaveText(
            sample.before,
          );
          await expect(details.locator("pre").last()).toHaveText(sample.after);
          await expect(
            row.getByRole("button", { name: /Официальная документация/ }),
          ).toHaveCount(1);
          if (kind === "choice" || kind === "bool") {
            await row.locator(".problem-row").click();
            await editor.focus();
            await page.keyboard.press("Alt+Enter");
            const dialog = page.getByRole("dialog");
            const buttons = dialog.locator("button:has(svg.lucide-wrench)");
            await expect(buttons.first()).toBeVisible();
            const target = dialog.getByRole("button", {
              name: new RegExp(
                "^Установить " +
                  key +
                  " = ['\"]?" +
                  String(pair.after[key]) +
                  "['\"]?$",
              ),
            });
            await expect(target).toHaveCount(1);
            const limit = await dialog.locator("button").count();
            for (
              let n = 0;
              n < limit &&
              !(await target.evaluate((b) => b === document.activeElement));
              n++
            )
              await page.keyboard.press("Tab");
            await expect(target).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveCount(0);
            await expect(row).toHaveCount(0);
            if (keyboard.length === 0) {
              await page.keyboard.press("ControlOrMeta+z");
              await expect(row).toHaveCount(1);
              await page.keyboard.press("ControlOrMeta+Shift+z");
              await expect(row).toHaveCount(0);
            }
            fixed.add(id);
            await page.keyboard.press("ControlOrMeta+s");
            await expect
              .poll(async () => parse(await fs.readFile(file, "utf8")))
              .toEqual(play(batch, fixed));
            expect(await fs.readFile(file, "utf8")).toContain(note.trim());
            keyboard.push(id);
          }
          expect(rule.kind).toBe(kind);
        });
      // Leave a known bad value in a separate task while the corrected revision loads.
      // Its presence proves the server has published fresh diagnostics before we credit the batch.
      const witness: [string, Pair] = cases.find(
        ([id]) => !batch.some(([key]) => id === key),
      )!;
      await openRevision(
        stringify(play([...batch, witness], new Set(batch.map(([id]) => id)))),
      );
      const [witnessId] = witness;
      const [witnessModule] = witnessId.split("/");
      const witnessRule = ansibleModules[witnessModule].rules.find(
        (r) => ansibleCode(witnessModule, r) === witnessId,
      )!;
      const witnessMessage = ansibleExample(
        {
          source: "Ansible",
          code: witnessId,
          message: "",
          reference: {
            provider: "ansible-core",
            url: "",
            code: witnessRule.keys[0],
            summary: "",
          },
        },
        "ru",
      )!.explanation;
      await expect(page.getByText(witnessMessage, { exact: true })).toHaveCount(
        1,
      );
      await expect(
        page
          .locator(".problems-list > div")
          .filter({ hasText: "ansible.builtin." }),
      ).toHaveCount(1);
      checked.push(...batch.map(([id]) => id));
    }
    if (executablePath) {
      const version = await app.evaluate(({ app }) => app.getVersion());
      const hashes = Object.fromEntries(
        await Promise.all(
          inputs.map(async (p) => [
            p,
            createHash("sha256")
              .update(await fs.readFile(p))
              .digest("hex"),
          ]),
        ),
      );
      const receipt = path.join(base, "receipt.json");
      await fs.writeFile(
        receipt,
        JSON.stringify(
          { version, inputs: hashes, checked, keyboard },
          null,
          2,
        ) + "\n",
      );
      const dest = path.resolve(".sreda/diagnostic-audit");
      await fs.mkdir(dest, { recursive: true });
      await fs.rename(receipt, path.join(dest, "ansible-ui.json"));
    }
  } finally {
    await app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
      )
      .catch(() => {});
    await app.close();
  }
});
