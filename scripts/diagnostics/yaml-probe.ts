import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stringify } from "yaml";
import { ToolRegistry } from "../../src/main/tools";
import { LanguageManager } from "../../src/main/language";
import { inspectWorkspace } from "../../src/main/workspace";

export async function yamlProbe(directory: string) {
  await fs.mkdir(directory, { recursive: true });
  const root = await fs.mkdtemp(path.join(directory, "manifests-"));
  const pending = new Map<string, (items: any[]) => void>();
  const tools = new ToolRegistry(() => ({
    theme: "system",
    locale: "en",
    fontSize: 14,
    tools: {},
    recent: [],
  }));
  const manager = new LanguageManager(
    await inspectWorkspace(root),
    tools,
    (event) => {
      if (
        event.type === "lsp" &&
        event.method === "textDocument/publishDiagnostics"
      )
        pending.get(event.params.uri)?.(event.params.diagnostics);
    },
  );
  let sequence = 0;
  async function validateText(
    text: string,
    name: string,
    inspect?: (
      items: any[],
      uri: string,
      actions: (issue: any) => Promise<any[]>,
    ) => Promise<void>,
  ) {
    const file = path.join(root, String(++sequence), name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const uri = pathToFileURL(file).href;
    let timer: ReturnType<typeof setTimeout>;
    const answer = new Promise<any[]>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("YAML server timed out on " + name)),
        120000,
      );
      pending.set(uri, resolve);
    });
    try {
      const [, issues] = await Promise.all([
        manager.notify("textDocument/didOpen", {
          textDocument: { uri, version: 1, languageId: "yaml", text },
        }),
        answer,
      ]);
      if (inspect)
        await inspect(issues, uri, (issue) =>
          manager.request("textDocument/codeAction", {
            textDocument: { uri },
            range: issue.range,
            context: { only: ["quickfix"], diagnostics: [issue] },
          }),
        );
      return issues;
    } finally {
      clearTimeout(timer!);
      pending.delete(uri);
      await manager.notify("textDocument/didClose", {
        textDocument: { uri },
      });
    }
  }
  return {
    close: () => manager.close(),
    validateText,
    validate: (doc: unknown, name = "case.yaml") =>
      validateText(stringify(doc), name),
  };
}
