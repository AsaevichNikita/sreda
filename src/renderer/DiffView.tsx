import { useEffect, useRef, useState } from "react";
import { monaco, languageId } from "./monaco";
import type { Locale } from "../shared/types";

export function DiffView({
  path,
  original,
  modified,
  dark,
  staged,
  locale,
  onStage,
  onClose,
}: {
  path: string;
  original: string;
  modified: string;
  dark: boolean;
  staged: boolean;
  locale: Locale;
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
      minimap: { enabled: false },
      fontSize: 13,
      originalEditable: false,
    });
    editor.current = instance;
    const a = monaco.editor.createModel(original, languageId(path)),
      b = monaco.editor.createModel(modified, languageId(path));
    instance.setModel({ original: a, modified: b });
    const subscription = instance.onDidUpdateDiff(() =>
      setChanges(instance.getLineChanges() ?? []),
    );
    return () => {
      subscription.dispose();
      instance.dispose();
      a.dispose();
      b.dispose();
    };
  }, [path, original, modified]);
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
        {!staged && changes.length > 0 && (
          <>
            <select
              value={selected}
              onChange={(event) => setSelected(+event.target.value)}
            >
              {changes.map((change, index) => (
                <option key={index} value={index}>
                  {locale === "ru" ? "Изменение" : "Change"} {index + 1} ·{" "}
                  {change.modifiedStartLineNumber}
                </option>
              ))}
            </select>
            <button onClick={() => void stage()}>
              {locale === "ru" ? "В индекс этот фрагмент" : "Stage this hunk"}
            </button>
          </>
        )}
        <button onClick={onClose}>×</button>
      </div>
      <div ref={host} className="diff-editor" />
    </div>
  );
}
