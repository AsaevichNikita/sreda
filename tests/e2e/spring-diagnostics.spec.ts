import { test, expect, _electron as electron } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createLanguageTemplate } from "../../src/main/templates";

const configurations = [
  {
    name: "application.properties",
    source:
      "server.address=127.0.0.1\nserver.port=0\nspring.servlet.multipart.max-file-size=typo\n",
    corrected: "max-file-size=1MB",
    line: 3,
  },
  {
    name: "application.yaml",
    source:
      "server:\n  address: 127.0.0.1\n  port: 0\ncustom.label: typo\nspring:\n  servlet:\n    multipart:\n      max-file-size: typo # upload limit\n",
    corrected: 'max-file-size: "1MB" # upload limit',
    line: 8,
  },
];
for (const config of configurations)
  test(
    config.name + " origin, Alt+Enter and distinct live MVC warnings",
    async () => {
      test.setTimeout(180000);
      const base = await fs.mkdtemp(path.resolve(".sreda", "spring-ui-"));
      const root = await createLanguageTemplate(base, "web", "java-spring");
      // Reuse resolved audit dependencies when available. A clean checkout uses normal Maven resolution.
      const cache = path.resolve(".sreda/diagnostic-sources/spring-m2");
      if (
        await fs.stat(cache).then(
          (s) => s.isDirectory(),
          () => false,
        )
      ) {
        await fs.mkdir(path.join(root, ".sreda"), { recursive: true });
        await fs.symlink(
          cache,
          path.join(root, ".sreda", "m2"),
          process.platform === "win32" ? "junction" : "dir",
        );
      }
      const resources = path.join(root, "src/main/resources");
      const props = path.join(resources, config.name);
      if (config.name !== "application.properties")
        await fs.rename(path.join(resources, "application.properties"), props);
      await fs.writeFile(props, config.source);
      await fs.writeFile(
        path.join(root, "src/main/java/local/sreda/Application.java"),
        `package local.sreda;
import java.net.URI;
import java.net.http.*;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;
@SpringBootApplication @RestController
public class Application {
    @GetMapping("/items") public String items(@RequestParam("q") String query){return query;}
    public static void main(String[] args) throws Exception {
        try (var app=SpringApplication.run(Application.class,args)) {
            var uri="http://127.0.0.1:"+app.getEnvironment().getProperty("local.server.port")+"/items";
            var client=HttpClient.newHttpClient();
            for(var request: new HttpRequest[]{
                HttpRequest.newBuilder(URI.create(uri)).GET().build(),
                HttpRequest.newBuilder(URI.create(uri)).POST(HttpRequest.BodyPublishers.noBody()).build(),
                HttpRequest.newBuilder(URI.create(uri+"?q=done")).GET().build()}) {
                System.out.println("SREDA_HTTP "+client.send(request,HttpResponse.BodyHandlers.ofString()).statusCode());
            }
        }
    }
}`,
      );
      const env = {
        ...process.env,
        SREDA_WORKSPACE: root,
        SREDA_USER_DATA: path.join(base, "settings"),
      };
      delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
      const exe = process.env.SREDA_PACKAGED_EXE;
      const app = await electron.launch({
        executablePath: exe,
        args: exe ? [] : ["."],
        cwd: exe ? path.dirname(exe) : process.cwd(),
        env,
      });
      try {
        const page = await app.firstWindow();
        const run = page.getByRole("button", {
          name: "Запустить",
          exact: true,
        });
        await expect(
          page.getByRole("combobox", { name: "Цель сборки" }),
        ).toHaveValue("local.sreda.Application", { timeout: 30000 });
        await run.click();
        await expect(page.locator(".output-log")).toContainText(
          "APPLICATION FAILED TO START",
          { timeout: 90000 },
        );
        await page.getByRole("button", { name: /^Проблемы/ }).click();
        const problem = page.locator(".problems-list > div").filter({
          has: page.locator(".problem-row", {
            hasText:
              "Failed to bind properties under 'spring.servlet.multipart.max-file-size'",
          }),
        });
        await expect(problem).toContainText(config.name + ":" + config.line, {
          timeout: 10000,
        });
        await expect(problem).toContainText("2MB");
        await problem.getByText("Отчёт Spring Boot").click();
        await expect(problem.locator("pre")).toContainText("Origin:");
        await problem.locator(".problem-row").click();
        await expect(
          page.getByRole("textbox", { name: "Code editor" }),
        ).toBeFocused();
        await expect(page.locator(".statusbar")).toContainText(
          "Ln " + config.line + ",",
        );
        await expect(
          page.locator(".monaco-editor .squiggly-error").first(),
        ).toBeVisible();
        await page.keyboard.press("Alt+Enter");
        const fix = page.getByRole("dialog").getByRole("button", {
          name: /Подставить значение по умолчанию.*max-file-size/,
        });
        await expect(fix).toContainText("1MB");
        await expect(fix).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.locator(".view-lines")).toContainText(
          config.corrected,
        );
        const editor = page.getByRole("textbox", { name: "Code editor" });
        await expect(editor).toBeFocused();
        await page.keyboard.press("ControlOrMeta+Z");
        await expect(page.locator(".view-lines")).toContainText(
          config.source.split("\n")[config.line - 1].trim(),
        );
        await page.keyboard.press("Alt+Enter");
        await expect(fix).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.locator(".view-lines")).toContainText(
          config.corrected,
        );
        await run.click();
        await expect(page.locator(".output-log")).toContainText(
          "SREDA_HTTP 200",
          {
            timeout: 60000,
          },
        );
        await page.getByRole("button", { name: /^Проблемы/ }).click();
        await expect(page.locator(".problems-list")).toContainText(
          "Обработчик ожидает обязательный параметр запроса",
        );
        await expect(page.locator(".problems-list")).toContainText(
          "маршрут не принимает HTTP-метод запроса",
        );
        await expect(page.locator(".problems-list")).not.toContainText(
          "Failed to bind",
        );
        const expected = config.source.replace(
          /max-file-size[^\n]+/,
          config.corrected,
        );
        expect(
          (await fs.readFile(props, "utf8")).replaceAll("\r\n", "\n"),
        ).toBe(expected);
      } finally {
        await app.close();
      }
    },
  );
