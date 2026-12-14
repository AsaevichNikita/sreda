import { monaco } from "./monaco";
import { replacement, type AssistantRequest } from "../shared/assistant";

let requestConfiguredProvider: ((editor: monaco.editor.IStandaloneCodeEditor) => void) | undefined;
export function requestInlineAssistant(editor: monaco.editor.IStandaloneCodeEditor) {
  if (requestConfiguredProvider) requestConfiguredProvider(editor);
  else void editor.getAction("editor.action.inlineSuggest.trigger")?.run();
}

export function enableInlineAssistant(
  connection: Pick<AssistantRequest, "provider" | "endpoint" | "key" | "model" | "mcp">,
  onError: (e: unknown) => void,
) {
  let active = "",
    disposed = false,
    retryAfter = 0;
  let generation = 0;
  let dismissed:
    | { model: monaco.editor.ITextModel; version: number; offset: number }
    | undefined;
  const dismiss = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    const editor = monaco.editor.getEditors().find((e) => e.hasTextFocus());
    const model = editor?.getModel(),
      position = editor?.getPosition();
    if (!model || !position) return;
    generation++;
    dismissed = {
      model,
      version: model.getVersionId(),
      offset: model.getOffsetAt(position),
    };
    cache = undefined;
    if (active) void window.sreda.cancelAssistant(active).catch(() => {});
  };
  window.addEventListener("keydown", dismiss, true);
  let cache:
    | {
        model: monaco.editor.ITextModel;
        version: number;
        offset: number;
        text: string;
      }
    | undefined;
  const implementation: monaco.languages.InlineCompletionsProvider = {
    async provideInlineCompletions(model, position, context, token) {
      if (
        disposed ||
        model.uri.scheme !== "file" ||
        context.selectedSuggestionInfo
      )
        return;
      const explicit =
        context.triggerKind ===
        monaco.languages.InlineCompletionTriggerKind.Explicit;
      if (!explicit && Date.now() < retryAfter) return;
      const offset = model.getOffsetAt(position),
        version = model.getVersionId();
      const requestGeneration = generation;
      if (explicit) dismissed = undefined;
      else if (
        dismissed?.model === model &&
        dismissed.version === version &&
        dismissed.offset === offset
      )
        return;
      const item = (text: string) => ({
        items: [
          { insertText: text, range: monaco.Range.fromPositions(position) },
        ],
      });
      if (
        cache?.model === model &&
        cache.version === version &&
        cache.offset === offset
      )
        return item(cache.text);
      if (!explicit) await new Promise((resolve) => setTimeout(resolve, 700));
      if (
        disposed ||
        generation !== requestGeneration ||
        token.isCancellationRequested ||
        model.isDisposed() ||
        model.getVersionId() !== version
      )
        return;
      const prefix = model.getValueInRange(
        monaco.Range.fromPositions(
          model.getPositionAt(Math.max(0, offset - 2000)),
          position,
        ),
      );
      if (!prefix.trim() && !explicit) return;
      const suffix = model.getValueInRange(
        monaco.Range.fromPositions(position, model.getPositionAt(offset + 500)),
      );
      const id = crypto.randomUUID();
      active = id;
      const sub = token.onCancellationRequested(
        () => void window.sreda.cancelAssistant(id).catch(() => {}),
      );
      try {
        const response = await window.sreda.askAssistant({
          ...connection,
          id,
          inline: true,
          edit: false,
          history: [],
          question: JSON.stringify({
            language: model.getLanguageId(),
            filename: model.uri.path.split("/").pop(),
            prefix,
            suffix,
          }),
        });
        if (
          disposed ||
          generation !== requestGeneration ||
          token.isCancellationRequested ||
          model.isDisposed() ||
          model.getVersionId() !== version ||
          !response.complete
        )
          return;
        const text = replacement(response.answer) ?? response.answer;
        if (
          !text.trim() ||
          text.length > 4000 ||
          text.startsWith("```") ||
          suffix.startsWith(text)
        )
          return;
        cache = { model, version, offset, text };
        return item(text);
      } catch (e) {
        if (
          !disposed &&
          generation === requestGeneration &&
          !token.isCancellationRequested &&
          active === id &&
          !String(e).includes("AI_CANCELLED")
        ) {
          retryAfter = Date.now() + 30000;
          onError(e);
        }
        return;
      } finally {
        sub.dispose();
        if (active === id) active = "";
      }
    },
    disposeInlineCompletions() {},
  };
  const register = () => monaco.languages.registerInlineCompletionsProvider("*", { ...implementation });
  let provider = register();
  const request = (editor: monaco.editor.IStandaloneCodeEditor) => {
    if (dismissed) {
      // Monaco caches even an empty answer by position, version and provider
      // identity. A cancelled request must be retryable without editing text.
      provider.dispose();
      dismissed = undefined;
      provider = register();
    }
    void editor.getAction("editor.action.inlineSuggest.trigger")?.run();
  };
  requestConfiguredProvider = request;
  return () => {
    disposed = true;
    window.removeEventListener("keydown", dismiss, true);
    provider.dispose();
    if (requestConfiguredProvider === request) requestConfiguredProvider = undefined;
    cache = undefined;
    if (active) void window.sreda.cancelAssistant(active).catch(() => {});
  };
}
