import type { IDEEvent } from "../shared/types";
type Position = {line:number;character:number};
type Range = {start:Position;end:Position};
type LocalDiagnostic = {code:string;message:string;range:Range;severity?:number;
  fix?:{ru:string;en:string;edits:{range:Range;newText:string}[]}};

export class LocalDiagnosticSession {
  private documents = new Map<
    string,
    { text: string; version: number; result?: Promise<LocalDiagnostic[]> }
  >();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(
    private readonly source:string,
    private readonly analyze:(text:string)=>LocalDiagnostic[]|Promise<LocalDiagnostic[]>,
    private readonly emit:(event:IDEEvent)=>void,
    private readonly complete?: (text: string, position: Position) => unknown[],
  ) {}

  private async publish(uri: string) {
    const doc = this.documents.get(uri);
    const issues = doc ? await (doc.result ??= Promise.resolve(this.analyze(doc.text))) : [];
    if (this.documents.get(uri) !== doc) return [];
    this.emit({
      type: "lsp",
      server: this.source,
      method: "textDocument/publishDiagnostics",
      params: {
        uri,
        version: doc?.version,
        diagnostics: issues.map(({ fix, severity, ...d }) => ({
          ...d,
          source: this.source,
          severity: severity ?? 1,
        })),
      },
    });
    return issues;
  }
  async notify(method: string, params: any) {
    const { uri, version } = params.textDocument;
    if (method === "textDocument/didSave") return;
    clearTimeout(this.timers.get(uri));
    this.timers.delete(uri);
    if (method === "textDocument/didClose") {
      this.documents.delete(uri);
      await this.publish(uri);
    } else if (
      method === "textDocument/didOpen" ||
      method === "textDocument/didChange"
    ) {
      this.documents.set(uri, {
        text: params.textDocument.text ?? params.contentChanges.at(-1).text,
        version,
      });
      if (method === "textDocument/didOpen") await this.publish(uri);
      else
        this.timers.set(
          uri,
          setTimeout(() => {
            this.timers.delete(uri);
            void this.publish(uri).catch((error) =>
              this.emit({
                type: "output",
                channel: "language",
                text: String(error) + "\n",
              }),
            );
          }, 150),
        );
    }
  }
  async request(method: string, params: any) {
    if (method === "textDocument/completion" && this.complete) {
      const doc = this.documents.get(params.textDocument.uri);
      return doc ? this.complete(doc.text, params.position) : [];
    }
    if (method !== "textDocument/codeAction") return null;
    const uri = params.textDocument.uri;
    const doc = this.documents.get(uri);
    if (!doc) return [];
    const issues = await (doc.result ??= Promise.resolve(this.analyze(doc.text)));
    if (this.documents.get(uri) !== doc) return [];
    const selected = issues.filter(
      (i) =>
        i.fix &&
        i.range.start.line <= params.range.end.line &&
        i.range.end.line >= params.range.start.line,
    );
    return [...new Set(selected.map((i) => i.fix!))].map((f) => ({
      title: f.en,
      sredaTitle: { ru: f.ru, en: f.en },
      kind: "quickfix",
      edit: {
        documentChanges: [
          { textDocument: { uri, version: doc.version }, edits: f.edits },
        ],
      },
    }));
  }
  close() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.documents.clear();
  }
}
