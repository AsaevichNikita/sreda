import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { createLanguageTemplate } from "../src/main/templates";
import { inspectWorkspace } from "../src/main/workspace";
import { ToolRegistry } from "../src/main/tools";
import { ProjectService } from "../src/main/project";
import type { IDEEvent } from "../src/shared/types";

for (const template of [
  "python-fastapi",
  "go-http",
  "java-spring",
  "java-spring-gradle",
  "csharp-web",
] as const)
  test(
    `real HTTP template ${template}: dependencies, start, health, stop`,
    { timeout: 600000 },
    async (context) => {
      const tools = new ToolRegistry(() => ({
        theme: "system",
        locale: "en",
        fontSize: 14,
        tools: {},
        recent: [],
      }));
      const parent = await fs.mkdtemp(path.join(os.tmpdir(), "sreda-web-"));
      const root = await createLanguageTemplate(parent, "websample", template);
      const events: IDEEvent[] = [];
      const project = new ProjectService(
        await inspectWorkspace(root),
        tools,
        (event) => events.push(event),
      );
      context.after(() => project.stop());
      const log = () =>
        events
          .filter((event) => event.type === "output")
          .map((event) => (event as any).text)
          .join("")
          .slice(-10000);
      const port = await new Promise<number>((resolve) => {
        const server = createServer().listen(0, "127.0.0.1", () => {
          const port = (server.address() as any).port;
          server.close(() => resolve(port));
        });
      });
      try {
        await project.configure();
        const args =
          template === "python-fastapi"
            ? ["--port", String(port)]
            : template === "go-http"
              ? ["-port", String(port)]
              : template.startsWith("java-spring")
                ? [`--server.port=${port}`]
                : ["--urls", `http://127.0.0.1:${port}`];
        await project.run(project.workspace.targets[0].name, args);
        let health: any;
        for (let attempt = 0; attempt < 200 && !health; attempt++) {
          try {
            health = await fetch(`http://127.0.0.1:${port}/health`).then(
              (response) => response.json(),
            );
          } catch {
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
          if (events.some((event) => event.type === "runExit")) break;
        }
        assert.deepEqual(health, { status: "ok" }, log());
        assert.deepEqual(
          await fetch(`http://127.0.0.1:${port}/`).then((response) =>
            response.json(),
          ),
          { message: "Hello from Sreda!" },
        );
        await project.stop();
        await assert.rejects(fetch(`http://127.0.0.1:${port}/health`));
      } catch (error) {
        throw new Error(`${error}\nProject: ${root}\n${log()}`, {
          cause: error,
        });
      }
    },
  );
