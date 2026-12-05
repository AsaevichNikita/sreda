import { useEffect, useRef, useState } from "react";
import { monaco, languageId, editorFontFamily } from "./monaco";
import type { Locale } from "../shared/types";

export function DiffView({
  path,
  original,
  modified,
  dark,
  staged,
  locale,
  baseline,
  onStage,
  onAccept,
  onClose,
}: {
  path: string;
  original: string;
  modified: string;
  dark: boolean;
  staged: boolean;
  locale: Locale;
  baseline?: string;
  onAccept?: () => void;
  onStage: (patch: string) => Promise<void>;
  onClose: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const [changes, setChanges] = useState<monaco.editor.ILineChange[]>([]);
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    const instance = monaco.editor.createDiffEditor(host.current!, {
      theme: dark ? "sreda-dark" : "sreda-light",
      automaticLayout: true,
      readOnly: true,
      renderIndicators: true,
      ignoreTrimWhitespace: false,
      minimap: { enabled: false },
      fontFamily: editorFontFamily,
      fontSize: 13,
      bracketPairColorization: { enabled: false },
      originalEditable: false,
    });
    editor.current = instance;
    const a = monaco.editor.createModel(original, languageId(path)),
      b = monaco.editor.createModel(modified, languageId(path));
    instance.setModel({ original: a, modified: b });
    setSelected(0);
    setChanges([]);
    let first = true;
    const subscription = instance.onDidUpdateDiff(() => {
      const result = instance.getLineChanges() ?? [];
      setChanges(result);
      if (first && result.length) {
        first = false;
        instance.revealFirstDiff();
      }
    });
    return () => {
      subscription.dispose();
      instance.dispose();
      a.dispose();
      b.dispose();
    };
  }, [path, original, modified]);
  const added = changes.reduce(
    (sum, c) =>
      sum +
      (c.modifiedEndLineNumber
        ? c.modifiedEndLineNumber - c.modifiedStartLineNumber + 1
        : 0),
    0,
  );
  const removed = changes.reduce(
    (sum, c) =>
      sum +
      (c.originalEndLineNumber
        ? c.originalEndLineNumber - c.originalStartLineNumber + 1
        : 0),
    0,
  );
  const [beforeLabel, afterLabel] =
    baseline?.split(" → ") ??
    (staged
      ? ["HEAD", locale === "ru" ? "Индекс" : "Index"]
      : [
          locale === "ru" ? "Индекс" : "Index",
          locale === "ru" ? "Рабочая копия" : "Working tree",
        ]);
  function reveal(index: number) {
    setSelected(index);
    const change = changes[index];
    if (!change) return;
    editor.current
      ?.getOriginalEditor()
      .revealLineInCenter(Math.max(change.originalStartLineNumber, 1));
    editor.current
      ?.getModifiedEditor()
      .revealLineInCenter(Math.max(change.modifiedStartLineNumber, 1));
  }
  const stage = async () => {
    const change = changes[selected];
    if (!change) return;
    const before = original.split("\n"),
      after = modified.split("\n");
    const oldCount =
      change.originalEndLineNumber === 0
        ? 0
        : change.originalEndLineNumber - change.originalStartLineNumber + 1;
    const newCount =
      change.modifiedEndLineNumber === 0
        ? 0
        : change.modifiedEndLineNumber - change.modifiedStartLineNumber + 1;
    const quote = (value: string) =>
      JSON.stringify(value.replaceAll("\\", "/"));
    let patch = `diff --git ${quote(`a/${path}`)} ${quote(`b/${path}`)}\n--- ${quote(`a/${path}`)}\n+++ ${quote(`b/${path}`)}\n@@ -${change.originalStartLineNumber},${oldCount} +${change.modifiedStartLineNumber},${newCount} @@\n`;
    for (const [lines, start, count, prefix, text] of [
      [before, change.originalStartLineNumber, oldCount, "-", original],
      [after, change.modifiedStartLineNumber, newCount, "+", modified],
    ] as const) {
      for (let i = start - 1; i < start - 1 + count; i++) {
        patch += `${prefix}${lines[i]}\n`;
        if (i === lines.length - 1 && !text.endsWith("\n"))
          patch += "\\ No newline at end of file\n";
      }
    }
    await onStage(patch);
  };
  return (
    <div className="diff-view">
      <div className="diff-toolbar">
        <span>{path}</span>
        {original === modified && (
          <strong>{locale === "ru" ? "Изменений нет" : "No changes"}</strong>
        )}
        {changes.length > 0 && (
          <>
            <select
              value={selected}
              aria-label={
                locale === "ru" ? "Перейти к изменению" : "Go to change"
              }
              onChange={(event) => reveal(+event.target.value)}
            >
              {changes.map((change, index) => (
                <option key={index} value={index}>
                  {locale === "ru" ? "Изменение" : "Change"} {index + 1} ·{" "}
                  {change.modifiedStartLineNumber}
                </option>
              ))}
            </select>
            {!staged && (
              <button onClick={() => void stage()}>
                {locale === "ru" ? "В индекс этот фрагмент" : "Stage this hunk"}
              </button>
            )}
          </>
        )}
        {onAccept&&<button onClick={onAccept}>{locale==="ru"?"Применить в редактор":"Apply in editor"}</button>}
        <button onClick={onClose}>×</button>
      </div>
      <div className="diff-sides">
        <div className="diff-before">
          <b>−{removed}</b>
          {beforeLabel}
        </div>
        <div className="diff-after">
          <b>+{added}</b>
          {afterLabel}
        </div>
      </div>
      <div ref={host} className="diff-editor" />
    </div>
  );
}
