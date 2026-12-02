export interface ManifestEdit {
  start: number;
  end: number;
  replacement: string;
  ru: string;
  en: string;
}

export function manifestFix(
  edit: ManifestEdit | undefined,
  line: string,
  row: number,
  uri: string,
) {
  if (!edit) return;
  return {
    kind: "quickfix",
    isPreferred: true,
    title: edit.en,
    sredaTitle: { en: edit.en, ru: edit.ru },
    sredaPreview:
      line.slice(0, edit.start) + edit.replacement + line.slice(edit.end),
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row - 1, character: edit.start },
              end: { line: row - 1, character: edit.end },
            },
            newText: edit.replacement,
          },
        ],
      },
    },
  };
}
