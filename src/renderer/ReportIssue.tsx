import { useEffect, useRef, useState } from "react";
import { MessageSquareWarning, X } from "lucide-react";
import { errorMessage } from "../shared/error-message";
import type { IDEApi, Locale } from "../shared/types";

export function ReportIssue({
  mode,
  locale,
}: {
  mode: "developer" | "devops";
  locale: Locale;
}) {
  const ru = locale === "ru",
    title = ru ? "Сообщить об ошибке" : "Report a problem";
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] =
    useState<Awaited<ReturnType<IDEApi["prepareIssueReport"]>>>();
  const [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const [created, setCreated] = useState<{ url: string; attached: boolean }>(),
    [web, setWeb] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const lock = useRef(false);
  async function prepare() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    setNote("");
    setCreated(undefined);
    setWeb(false);
    setReport(undefined);
    try {
      setReport(await window.sreda.prepareIssueReport(mode));
    } catch {
      setStatus(
        ru
          ? "Не удалось снять окно Sreda. Закройте диалог и попробуйте ещё раз."
          : "Could not capture the Sreda window. Close this dialog and try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
      setOpen(true);
    }
  }
  async function send(browser: boolean) {
    if (!report || lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try {
      if (browser) {
        await window.sreda.openIssueForm(report.id, note);
        setWeb(true);
        setStatus(
          ru
            ? "Снимок в буфере обмена. Вставьте его в текст обращения на GitHub и подтвердите отправку."
            : "Screenshot copied. Paste it into the GitHub form and confirm submission.",
        );
      } else {
        const result = await window.sreda.submitIssueReport(report.id, note);
        setCreated(result);
        setStatus(
          result.attached
            ? ru
              ? "Обращение со снимком отправлено."
              : "Report and screenshot sent."
            : ru
              ? "Обращение создано. Снимок ещё не прикреплён."
              : "Issue created. The screenshot is still pending.",
        );
      }
    } catch (error) {
      const code = errorMessage(error);
      if (code === "REPORT_BROWSER" || code === "REPORT_PERMISSION") {
        setWeb(true);
        setStatus(
          ru
            ? "Войдите на GitHub в браузере и отправьте обращение через форму."
            : "Sign in to GitHub in your browser and submit the form.",
        );
      } else if (code === "REPORT_NETWORK" || code === "REPORT_UNCERTAIN")
        setStatus(
          ru
            ? "GitHub не подтвердил отправку. Проверьте раздел Issues, прежде чем создавать новое обращение."
            : "GitHub did not confirm delivery. Check Issues before creating another report.",
        );
      else if (code === "REPORT_URL_LENGTH")
        setStatus(
          ru
            ? "Сократите описание для формы GitHub и повторите отправку."
            : "Shorten the description for the GitHub form and try again.",
        );
      else if (code === "REPORT_RATE")
        setStatus(
          ru
            ? "GitHub временно ограничил отправку. Попробуйте позже."
            : "GitHub is rate limiting submissions. Try again later.",
        );
      else
        setStatus(
          ru
            ? "Закройте окно отчёта, заново снимите окно IDE и повторите отправку."
            : "Close this report, capture the IDE window again and retry.",
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const browser = web || !report?.direct;
  return (
    <>
      <button
        type="button"
        className="icon-button"
        disabled={busy}
        aria-label={title}
        title={title}
        onClick={() => void prepare()}
      >
        <MessageSquareWarning size={16} />
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="report-dialog"
          aria-label={title}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          onClose={() => {
            setOpen(false);
            if (report)
              void window.sreda.dismissIssueReport(report.id).catch(() => {});
            setReport(undefined);
            setNote("");
          }}
        >
          <div className="modal-heading">
            <h2>{title}</h2>
            <button
              aria-label={ru ? "Закрыть" : "Close"}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              <X size={17} />
            </button>
          </div>
          {report && (
            <>
              <p>
                {ru
                  ? "Снимок и технические сведения будут опубликованы в GitHub Issues репозитория AsaevichNikita/sreda."
                  : "The screenshot and technical details will be published in AsaevichNikita/sreda on GitHub Issues."}
              </p>
              <img
                src={report.image}
                alt={ru ? "Снимок для отправки" : "Screenshot to attach"}
              />
              <label>
                {ru ? "Что произошло?" : "What happened?"}
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={note}
                  disabled={busy || !!created}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {browser && !web && (
                <p>
                  {ru
                    ? "Войдите в GitHub в браузере. В форме вставьте снимок из буфера обмена и нажмите Create."
                    : "Sign in to GitHub in your browser. Paste the screenshot from the clipboard into the form and select Create."}
                </p>
              )}
            </>
          )}
          <output aria-live="polite">{status}</output>
          <footer>
            {created && (
              <button
                onClick={() =>
                  void window.sreda
                    .openReportedIssue(created.url)
                    .catch(() => setStatus(created.url))
                }
              >
                {ru ? "Открыть обращение" : "Open issue"}
              </button>
            )}
            {report && !created?.attached && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => void send(browser)}
              >
                {busy
                  ? ru
                    ? "Отправка…"
                    : "Sending…"
                  : browser
                    ? ru
                      ? "Скопировать снимок и открыть GitHub"
                      : "Copy screenshot and open GitHub"
                    : created
                      ? ru
                        ? "Повторить вложение"
                        : "Retry attachment"
                      : ru
                        ? "Отправить в GitHub"
                        : "Send to GitHub"}
              </button>
            )}
            {created && !created.attached && !browser && (
              <button disabled={busy} onClick={() => void send(true)}>
                {ru ? "Прикрепить в браузере" : "Attach in browser"}
              </button>
            )}
          </footer>
        </dialog>
      )}
    </>
  );
}
