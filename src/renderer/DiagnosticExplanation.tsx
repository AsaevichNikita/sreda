import { diagnosticHelp, type HelpContext } from "../shared/diagnostic-help";
import { alternativeClassExample, diagnosticExample } from "../shared/diagnostic-example";

export function DiagnosticExplanation({
  context,
  locale,
  original = false,
  fallback,
  onError,
  onOpenLocation,
}: {
  context: HelpContext;
  locale: "ru" | "en";
  original?: boolean;
  fallback?: string;
  onError: (error: unknown) => void;
  onOpenLocation?: (path:string,line:number,column:number)=>Promise<void>;
}) {
  const help = diagnosticHelp(context, locale);
  const sample = diagnosticExample(context, locale);
  const alternative = alternativeClassExample(context, locale);
  const documentation = sample?.documentation ?? help?.documentation;
  const discussion = sample?.discussion ?? help?.discussion;
  const notes = context.relatedNotes?.length ? (
    <ul>
      {[...new Set(context.relatedNotes)].map((note) => (
        <li key={note}>{note}
          {onOpenLocation && context.relatedLocations?.filter(location=>location.message === note).map(location=>
            <button className="documentation-link diagnostic-location" key={JSON.stringify([location.path,location.line,location.column])}
              onClick={()=>void onOpenLocation(location.path,location.line,location.column).catch(onError)}>
              {location.relativePath}:{location.line}:{location.column}
            </button>)}
        </li>
      ))}
    </ul>
  ) : null;
  if (!help)
    return notes ? (
      <div className="diagnostic-explanation">
        {original && context.message}
        {notes}
      </div>
    ) : original ? (
      <div>{context.message}</div>
    ) : fallback ? (
      <p className="diagnostic-explanation">{fallback}</p>
    ) : null;
  return (
    <div className="diagnostic-explanation">
      <strong>{help.title}</strong>
      {(sample?.explanation || help.explanation) && <p>{sample?.explanation || help.explanation}</p>}
      {help.action && <p>{help.action}</p>}
      {sample && (
        <details>
          <summary>{locale === "ru" ? "Пример исправления" : "Correction example"}</summary>
          <p>{locale === "ru" ? "До исправления" : "Before"} {sample.file && <code>{sample.file}</code>}</p>
          <pre>{sample.before}</pre>
          <p>{locale === "ru" ? "После исправления" : "After"} {sample.afterFile && <code>{sample.afterFile}</code>}</p>
          <pre>{sample.after}</pre>
        </details>
      )}
      {alternative && (
        <details>
          <summary>{alternative.label}</summary>
          <p>{alternative.explanation}</p>
          <p>{locale === "ru" ? "До исправления" : "Before"}</p>
          <pre>{alternative.before}</pre>
          <p>{locale === "ru" ? "После исправления" : "After"}</p>
          <pre>{alternative.after}</pre>
        </details>
      )}
      {help.sourceExcerpt && (
        <p lang="en">
          {locale === "ru" && <strong>Из документации (EN) · </strong>}
          {help.sourceExcerpt}
        </p>
      )}
      {notes}
      {context.source === "Spring Boot" && context.code && context.nativeAdvice && (
        <details>
          <summary>{locale === "ru" ? "Отчёт Spring Boot" : "Spring Boot report"}</summary>
          <pre>{context.nativeAdvice.explanation + "\n\n" + context.nativeAdvice.action}</pre>
        </details>
      )}
      {documentation && (
        <button
          className="documentation-link"
          onClick={() =>
            void window.sreda
              .openDocumentation(documentation)
              .catch(onError)
          }
        >
          {locale === "ru"
            ? "Официальная документация"
            : "Official documentation"}{" "}
          ↗
        </button>
      )}
      {discussion && (
        <button
          className="documentation-link"
          onClick={() =>
            void window.sreda.openDocumentation(discussion).catch(onError)
          }
        >
          {locale === "ru"
            ? "Разбор на Stack Overflow"
            : "Stack Overflow discussion"}{" "}
          ↗
        </button>
      )}
      {original && (
        <details>
          <summary>
            {locale === "ru" ? "Технические детали" : "Technical details"}
          </summary>
          <pre>{context.message}</pre>
        </details>
      )}
    </div>
  );
}
