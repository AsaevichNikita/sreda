import { useEffect, useMemo, useRef, useState } from "react";
import { enableInlineAssistant } from "./inline-assistant";
import type { ChatTurn } from "../shared/assistant";
import { describeTopology, replacement } from "../shared/assistant";
import type { DevOpsSnapshot } from "../shared/devops";

type Buffer = { path: string; language?: string; content: string };
export type Proposal = { path: string; original: string; modified: string };
type Message = ChatTurn & { proposal?: Proposal };

function problem(error: unknown, ru: boolean, local: boolean) {
  const code = String(error).match(/AI_[A-Z_0-9]+/)?.[0];
  switch (code) {
    case "AI_LOCAL_RUNTIME":
      return ru
        ? "Windows не нашла библиотеку локального ИИ. Установите Microsoft Visual C++ Redistributable x64 и перезапустите Sreda."
        : "Windows could not load a local AI library. Install Microsoft Visual C++ Redistributable x64 and restart Sreda.";
    case "AI_LOCAL_MISSING":
      return ru
        ? "Файлы локального ИИ не найдены. Установите полную сборку Sreda или выберите свой API."
        : "Local AI files are missing. Install the full Sreda package or choose a custom API.";
    case "AI_LOCAL_MEMORY":
      return ru
        ? "Локальному ИИ не хватает оперативной памяти. Закройте лишние приложения и повторите запрос."
        : "Local AI needs more memory. Close unused apps and try again.";
    case "AI_LOCAL_BUSY":
    case "AI_BUSY":
      return ru
        ? "Дождитесь окончания текущего запроса или отмените его."
        : "Wait for the current request to finish or cancel it.";
    case "AI_LOCAL_START":
      return ru
        ? "Локальный ИИ не запустился. Перезапустите Sreda. Если ошибка повторится, переустановите приложение."
        : "Local AI could not start. Restart Sreda. If this keeps happening, reinstall the app.";
    case "AI_HTTP_401":
    case "AI_HTTP_403":
      return ru
        ? "Проверьте API-ключ и право доступа к выбранной модели."
        : "Check the API key and permission to use this model.";
    case "AI_HTTP_404":
      return ru
        ? "Проверьте имя установленной модели и базовый URL API (обычно заканчивается на /v1)."
        : "Check the installed model name and API base URL (usually ending in /v1).";
    case "AI_HTTP_429":
      return ru
        ? "Провайдер ограничил запросы. Проверьте квоту или повторите позже."
        : "Provider rate limit reached. Check the quota or try again later.";
    case "AI_SIZE":
    case "AI_HTTP_400":
    case "AI_HTTP_413":
      if (local)
        return ru
          ? "Запрос слишком большой для локального ИИ. Сократите текст, уберите вложения или начните новый чат."
          : "This request is too large for local AI. Shorten it, remove attachments or start a new chat.";
      return ru
        ? "Уменьшите вопрос или вложения и проверьте настройки модели."
        : "Shorten the request or attachments and check the model settings.";
    case "AI_ENDPOINT":
      if (local)
        return ru
          ? "Проверьте адрес MCP. Используйте HTTPS или HTTP на localhost."
          : "Check the MCP URL. Use HTTPS or HTTP on localhost.";
      return ru
        ? "Укажите HTTPS-адрес API или локальный HTTP-адрес на localhost."
        : "Use an HTTPS API URL or HTTP on localhost.";
    case "AI_TIMEOUT":
      return ru
        ? "Время ожидания ответа истекло. Сократите запрос или уберите вложения и повторите."
        : "The request timed out. Shorten it or remove attachments and try again.";
    case "AI_MCP":
      return ru
        ? "Не удалось прочитать ресурс MCP. Проверьте адрес Streamable HTTP и точный URI текстового ресурса."
        : "Could not read the MCP resource. Check the Streamable HTTP endpoint and text resource URI.";
    case "AI_RESPONSE":
      if (local)
        return ru
          ? "Локальный ИИ вернул пустой ответ. Переформулируйте запрос и повторите."
          : "Local AI returned an empty reply. Rephrase your request and try again.";
      return ru
        ? "Сервис вернул ответ без текста. Проверьте поддержку Chat Completions."
        : "The response had no text. Check Chat Completions compatibility.";
    case "AI_CANCELLED":
      return ru ? "Запрос отменён." : "Request cancelled.";
    default:
      if (local)
        return ru
          ? "Локальный ИИ не ответил. Повторите запрос или перезапустите Sreda."
          : "Local AI did not respond. Retry the request or restart Sreda.";
      return ru
        ? "Не удалось получить ответ. Проверьте адрес сервиса, имя модели и подключение."
        : "No reply received. Check the service URL, model name and connection.";
  }
}

export function AssistantChat({
  open,
  ru,
  file,
  map,
  onClose,
  onPreview,
}: {
  open: boolean;
  ru: boolean;
  file?: Buffer;
  map?: DevOpsSnapshot | null;
  onClose: () => void;
  onPreview: (proposal: Proposal) => void;
}) {
  const [endpoint, setEndpoint] = useState(
    () => localStorage.getItem("assistant.endpoint") ?? "",
  );
  const [model, setModel] = useState(
    () => localStorage.getItem("assistant.model") ?? "",
  );
  // Earlier versions stored the API URL and model only after a successful chat.
  const [local, setLocal] = useState(
    () => localStorage.getItem("assistant.provider") === "builtin" || !endpoint || !model,
  );
  const [mcp, setMcp] = useState(false),
    [mcpUrl, setMcpUrl] = useState(""),
    [uri, setUri] = useState("");
  const [key, setKey] = useState(""),
    [prompt, setPrompt] = useState(""),
    [attach, setAttach] = useState(false),
    [topology, setTopology] = useState(false),
    [edit, setEdit] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [inline, setInline] = useState(false);
  const connection = useMemo(() => {
    if (!local && (!endpoint.trim() || !model.trim())) return;
    if (mcp && (!mcpUrl.trim() || !uri.trim())) return;
    return {
      ...(local
        ? { provider: "builtin" as const, endpoint: "", model: "", key: "" }
        : { provider: "custom" as const, endpoint, model, key }),
      mcp: mcp ? { endpoint: mcpUrl, uri } : undefined,
    };
  }, [local, endpoint, model, key, mcp, mcpUrl, uri]);
  useEffect(() => {
    if (!inline || !connection) return;
    return enableInlineAssistant(connection, e => setError(problem(e, ru, local)));
  }, [inline, connection, ru, local]);

  function resetContext() {
    setMessages([]);
    setError("");
    setAttach(false);
    setEdit(false);
    setTopology(false);
    setMcp(false);
    setInline(false);
  }
  const requestId = useRef(""),
    end = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      const id = requestId.current;
      requestId.current = "";
      if (id) void window.sreda.cancelAssistant(id);
    },
    [],
  );
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "nearest" });
  }, [open, messages, error]);
  const name = file?.path.split(/[\\/]/).pop() ?? "";
  async function send() {
    if (requestId.current || !prompt.trim() || !connection) return;
    const id = crypto.randomUUID(),
      question = prompt.trim(),
      source = attach || edit ? file : undefined;
    requestId.current = id;
    setBusy(true);
    setError("");
    setPrompt("");
    setMessages([...messages, { role: "user", content: question }]);
    try {
      const result = await window.sreda.askAssistant({
        id,
        ...connection,
        question,
        history: messages.map(({ role, content }) => ({ role, content })),
        edit: !!source && edit,
        file: source
          ? { name, language: source.language ?? name, content: source.content }
          : undefined,
        topology: topology && map ? describeTopology(map) : undefined,
      });
      if (requestId.current !== id) return;
      if (!local) {
        localStorage.setItem("assistant.endpoint", endpoint);
        localStorage.setItem("assistant.model", model);
      }
      const code =
        source && edit && result.complete
          ? replacement(result.answer)
          : undefined;
      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: result.answer,
          proposal:
            source && code !== undefined
              ? {
                  path: source.path,
                  original: source.content,
                  modified:
                    code +
                    (source.content.endsWith("\n") && !code.endsWith("\n")
                      ? "\n"
                      : ""),
                }
              : undefined,
        },
      ]);
    } catch (e) {
      if (requestId.current === id) {
        setMessages(messages);
        setPrompt(question);
        setError(problem(e, ru, local));
      }
    } finally {
      if (requestId.current === id) {
        requestId.current = "";
        setBusy(false);
      }
    }
  }
  if (!open) return null;
  const localLabel = ru ? "Локальный ИИ" : "Local AI";
  const customLabel = ru ? "Свой API" : "Custom API";
  return (
    <aside className="assistant-chat" aria-label={ru ? "ИИ-чат" : "AI chat"}>
      <header>
        <strong>{ru ? "ИИ-чат" : "AI chat"}</strong>
        <button
          disabled={busy || !messages.length}
          onClick={() => {
            setMessages([]);
            setError("");
          }}
        >
          {ru ? "Новый чат" : "New chat"}
        </button>
        <button
          aria-label={ru ? "Закрыть чат" : "Close chat"}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <details>
        <summary>
          {local ? localLabel : customLabel} · {ru ? "Настройки" : "Settings"}
        </summary>
        <label>
          {ru ? "Обработка запросов" : "AI provider"}
          <select
            value={local ? "builtin" : "custom"}
            disabled={busy}
            onChange={(e) => {
              setLocal(e.target.value === "builtin");
              localStorage.setItem("assistant.provider", e.target.value);
              setKey("");
              resetContext();
            }}
          >
            <option value="builtin">{localLabel}</option>
            <option value="custom">{customLabel}</option>
          </select>
        </label>
        {!local && (
          <>
            <label>
              API URL
              <input
                value={endpoint}
                disabled={busy}
                onChange={(e) => {
                  setEndpoint(e.target.value);
                  setKey("");
                  resetContext();
                }}
                spellCheck={false}
                placeholder="http://127.0.0.1:11434/v1"
              />
            </label>
            <label>
              {ru ? "Модель" : "Model"}
              <input
                value={model}
                disabled={busy}
                onChange={(e) => {
                  setModel(e.target.value);
                  resetContext();
                }}
              />
            </label>
            <label>
              {ru ? "API-ключ (на сеанс)" : "API key (session only)"}
              <input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
          </>
        )}
        <label>
          <input
            type="checkbox"
            checked={mcp}
            onChange={(e) => setMcp(e.target.checked)}
          />
          {ru ? "Приложить внешний ресурс MCP" : "Attach external MCP resource"}
        </label>
        {mcp && (
          <>
            <label>
              MCP URL
              <input
                value={mcpUrl}
                onChange={(e) => setMcpUrl(e.target.value)}
                placeholder="http://localhost:3000/mcp"
              />
            </label>
            <label>
              Resource URI
              <input
                value={uri}
                onChange={(e) => setUri(e.target.value)}
                placeholder="docs://project/overview"
              />
            </label>
          </>
        )}
        <label><input type="checkbox" checked={inline} onChange={e=>setInline(e.target.checked)}/>
          {ru?"Дополнять код при наборе · Tab":"Suggest code while typing · Tab"}
        </label>
        {inline&&<small>{ru?"Модели отправляется текст около курсора и выбранный ресурс MCP. Alt+\\ запрашивает подсказку вручную.":"Sends text around the cursor and the selected MCP resource to the model. Alt+\\ requests a suggestion."}</small>}
      </details>
      <div className="assistant-transcript" role="log">
        {messages.map((m, i) => (
          <article key={i}>
            <strong>{m.role === "user" ? (ru ? "Вы" : "You") : (ru ? "Ассистент" : "Assistant")}</strong>
            <pre>{m.content}</pre>
            {m.proposal && (
              <button onClick={() => onPreview(m.proposal!)}>
                {ru ? "Посмотреть правку" : "Preview edit"}
              </button>
            )}
          </article>
        ))}
        {busy && (
          <p role="status">{ru ? "Готовлю ответ…" : "Preparing a reply…"}</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {file && (
          <label>
            <input
              type="checkbox"
              checked={attach || edit}
              disabled={edit}
              onChange={(e) => setAttach(e.target.checked)}
            />
            {ru ? "Приложить файл" : "Attach file"} · {name}
          </label>
        )}
        {file && (
          <label>
            <input
              type="checkbox"
              checked={edit}
              onChange={(e) => setEdit(e.target.checked)}
            />
            {ru ? "Предложить правку файла" : "Propose a file edit"}
          </label>
        )}
        {map && (
          <label>
            <input
              type="checkbox"
              checked={topology}
              onChange={(e) => setTopology(e.target.checked)}
            />
            {ru
              ? "Приложить ресурсы и связи карты"
              : "Attach map resources and links"}
          </label>
        )}
        <textarea
          required
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label={ru ? "Сообщение модели" : "Message to model"}
          placeholder={
            ru
              ? "Что написать или изменить?"
              : "What would you like to write or change?"
          }
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void send();
            }
          }}
        />
        {busy ? (
          <button
            type="button"
            onClick={() => void window.sreda.cancelAssistant(requestId.current)}
          >
            {ru ? "Отменить запрос" : "Cancel request"}
          </button>
        ) : (
          <button disabled={!prompt.trim() || !connection}>
            {ru ? "Отправить" : "Send"}
          </button>
        )}
      </form>
    </aside>
  );
}
