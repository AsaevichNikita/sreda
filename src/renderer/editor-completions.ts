import { monaco } from "./monaco";
import { infrastructureProfile } from "../shared/infrastructure";

import { vocabulary } from "./editor-vocabulary";
import { jsonConfigItems } from "./json-config";

export async function fallbackItems(
  model: monaco.editor.ITextModel,
  pos: monaco.Position,
  cancel: monaco.CancellationToken,
): Promise<monaco.languages.CompletionItem[]> {
  if (model.uri.scheme !== "file" || model.getValueLength() > 1000000)
    return [];
  const language = model.getLanguageId(),
    file = model.uri.fsPath,
    line = model.getLineContent(pos.lineNumber);
  if (language === "json") {
    const version = model.getVersionId();
    const items = await jsonConfigItems(model, pos);
    return cancel.isCancellationRequested || model.isDisposed() || model.getVersionId() !== version ? [] : items;
  }
  const before = line.slice(0, pos.column - 1),
    after = line.slice(pos.column - 1);
  const text = model.getValue(),
    offset = model.getOffsetAt(pos);
  let v = vocabulary(file, language, before, after, text, offset);
  if (
    !v &&
    (language === "alloy" ||
      (language === "yaml" && infrastructureProfile(file, text) === "loki"))
  ) {
    const { catalogVocabulary } = await import("./monitoring-completions");
    v = catalogVocabulary(language, before, after, text, offset);
  }
  if (!v || cancel.isCancellationRequested) return [];
  const prefix = v.prefix.toLowerCase(),
    range = new monaco.Range(
      pos.lineNumber,
      pos.column - v.prefix.length,
      pos.lineNumber,
      pos.column +
        (v.suffix ?? (v.names.some((n) => n.includes(".")) ? /^[\w.-]*/ : /^[\w-]*/)).exec(
          after,
        )![0].length,
    );
  return v.names
    .filter((n) => n.toLowerCase().startsWith(prefix))
    .map((label) => ({
      label,
      detail: v.source,
      range,
      insertText: v.insert?.(label) ?? label,
      sortText: "z" + label,
      kind: monaco.languages.CompletionItemKind.Keyword,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    }));
}

export function registerEditorCompletions() {
  monaco.languages.registerCompletionItemProvider(
    [
      "plaintext",
      "groovy",
      "kotlin",
      "xml",
      "alloy",
      "ini",
      "makefile",
      "cmake",
      "powershell",
      "bat",
      "json",
    ],
    {
      triggerCharacters: [".", "<", "@", "$", '"'],
      async provideCompletionItems(model, pos, _context, cancel) {
        return { suggestions: await fallbackItems(model, pos, cancel) };
      },
    },
  );
}
