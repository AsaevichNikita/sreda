import { fileURLToPath, pathToFileURL } from "node:url";
import { LanguageManager } from "../../src/main/language";
import type { ToolRegistry } from "../../src/main/tools";
import { inspectWorkspace } from "../../src/main/workspace";
import type { LanguageId } from "../../src/shared/languages";

/** Wait for diagnostics for this exact buffer revision, including a published empty result. */
export async function editorProbe(root: string, tools: ToolRegistry, publisher?: string) {
  const documentKey = (file: string) => process.platform === "win32" ? file.toLowerCase() : file;
  let version = 0;
  const last = new Map<string, { text: string; items: any[] }>();
  const opened = new Set<string>();
  const pending = new Map<
    string,
    { version: number; resolve: (items: any[]) => void; reject: (reason: Error) => void }
  >();
  const manager = new LanguageManager(
    await inspectWorkspace(root),
    tools,
    (event) => {
      if (
        event.type !== "lsp" ||
        event.method !== "textDocument/publishDiagnostics" ||
        (publisher && publisher !== event.server)
      )
        return;
      const wait = pending.get(documentKey(fileURLToPath(event.params.uri)));
      if (wait && wait.version === event.params.version) {
        if (event.params.analysisError) wait.reject(new Error(event.params.analysisError));
        else wait.resolve(event.params.diagnostics);
      }
    },
  );
  return {
    async publish(file: string, languageId: LanguageId, text: string) {
      const uri = pathToFileURL(file).href,
        key = documentKey(file), first = !opened.has(key);
      if (pending.has(key))
        throw new Error("Concurrent edits to the same audit buffer");
      const cached = last.get(key);
      if (cached?.text === text) return cached.items;
      last.delete(key);
      const doc = { uri, version: ++version };
      opened.add(key);
      let timer: ReturnType<typeof setTimeout>;
      const answer = new Promise<any[]>((resolve, reject) => {
        pending.set(key, { version: doc.version, resolve, reject });
        timer = setTimeout(
          () =>
            reject(
              new Error("No versioned diagnostic publication for " + file),
            ),
          30000,
        );
      });
      try {
        const [, items] = await Promise.all([
          manager.notify(
            first ? "textDocument/didOpen" : "textDocument/didChange",
            first
              ? { textDocument: { ...doc, languageId, text } }
              : {
                  textDocument: doc,
                  contentChanges: [{ text }],
                  ...(["c", "cpp"].includes(languageId) && {
                    wantDiagnostics: true,
                  }),
                },
          ),
          answer,
        ]);
        last.set(key, { text, items });
        return items;
      } finally {
        clearTimeout(timer!);
        pending.delete(key);
      }
    },
    actions(file: string, issue: any) {
      return manager.request("textDocument/codeAction", {
        textDocument: { uri: pathToFileURL(file).href },
        range: issue.range,
        context: { only: ["quickfix"], diagnostics: [issue] },
      });
    },
    async closeFile(file: string) {
      const key = documentKey(file);
      last.delete(key);
      if (opened.delete(key))
        await manager.notify("textDocument/didClose", {
          textDocument: { uri: pathToFileURL(file).href },
        });
    },
    close() {
      manager.close();
    },
  };
}
