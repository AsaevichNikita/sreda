import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import JsonWorker from "monaco-editor/language/json/json.worker.js?worker";
import TypeScriptWorker from "monaco-editor/language/typescript/ts.worker.js?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker.js?worker";
import CssWorker from "monaco-editor/language/css/css.worker.js?worker";
import presetSchema from "../../resources/schemas/cmake-presets.json";
import type { IDEApi } from "../shared/types";
import { fileLanguage, languageNames, type LanguageId } from "../shared/languages";
import {pathReference, type PathReference} from "../shared/path-reference";
import { fallbackItems } from "./editor-completions";
export const hasLanguageService = (file: string, language?: string) =>
  !!fileLanguage(file) || !!(language && language in languageNames);
export const serverName = (file: string, language?: LanguageId) =>
  ({
    c: "clangd",
    cpp: "clangd",
    python: "Pyright",
    go: "gopls",
    java: "JDTLS",
    csharp: "C#",
    lua: "LuaLS",
    yaml: "YAML",
    dockerfile: "Dockerfile",
    shell: "Bash",
    helm: "Helm",
    jenkins: "Jenkins Declarative",
    logstash: "Logstash Pipeline",
    alloy: "Grafana Alloy",
  })[language ?? fileLanguage(file) ?? "yaml"];
export const displayLanguage = (file: string) =>
  fileLanguage(file) ? languageNames[fileLanguage(file)!] : languageId(file);

self.MonacoEnvironment = {
  getWorker: (_moduleId, label) => {
    if (label === "json") return new JsonWorker();
    if (label === "typescript" || label === "javascript") return new TypeScriptWorker();
    if (["html","handlebars","razor"].includes(label)) return new HtmlWorker();
    if (["css","scss","less"].includes(label)) return new CssWorker();
    return new EditorWorker();
  },
};
export { monaco };
export function formatSnapshot(model: monaco.editor.ITextModel) {
  return model.id + "/" + model.getAlternativeVersionId();
}
export const isCpp = (file: string) =>
  /\.(c|cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(file);
export const languageId = (file: string) => {
  const detected = fileLanguage(file);
  if (detected) return detected;
  const extension = file.split(".").pop()?.toLowerCase();
  if (isCpp(file)) return extension === "c" ? "c" : "cpp";
  return (
    (
      {
        py: "python",
        java: "java",
        cs: "csharp",
        go: "go",
        lua: "lua",
        yaml: "yaml",
        yml: "yaml",
        json: "json",
        jsonc: "json",
        ini: "ini",
        cfg: "ini",
        toml: "ini",
        md: "markdown",
        js: "javascript",
        mjs: "javascript",
        cjs: "javascript",
        jsx: "javascript",
        ts: "typescript",
        tsx: "typescript",
        html: "html",
        htm: "html",
        css: "css",
        scss: "scss",
        less: "less",
        sh: "shell",
        ps1: "powershell",
        psm1: "powershell",
        psd1: "powershell",
        bat: "bat",
        cmd: "bat",
        txt: "plaintext",
        xml: "xml",
        csproj: "xml",
        props: "xml",
        targets: "xml",
        gradle: "groovy",
        groovy: "groovy",
        kts: "kotlin",
      } as Record<string, string>
    )[extension ?? ""] ?? "plaintext"
  );
};
const range = (r: any): monaco.IRange => ({
  startLineNumber: r.start.line + 1,
  startColumn: r.start.character + 1,
  endLineNumber: r.end.line + 1,
  endColumn: r.end.character + 1,
});
const position = (p: monaco.Position) => ({
  line: p.lineNumber - 1,
  character: p.column - 1,
});
const textDocument = (model: monaco.editor.ITextModel) => ({
  uri: model.uri.toString(),
});
const locations = (result:any):monaco.languages.Location[] =>
  (Array.isArray(result)?result:result?[result]:[]).map(item=>({
    uri:monaco.Uri.parse(item.targetUri??item.uri),
    range:range(item.targetSelectionRange??item.range),
  }));
export const markdown = (value: any): monaco.IMarkdownString[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap(markdown);
  return [
    {
      value:
        typeof value === "string"
          ? value
          : value.language
            ? `\`\`\`${value.language}\n${value.value}\n\`\`\``
            : (value.value ?? ""),
      isTrusted: false,
    },
  ];
};

function pathHelp(ref:PathReference, ru:boolean) {
  const environment=ref.scope===undefined?undefined:{
    container: ru?"Путь внутри контейнера или образа.":"Path inside the container or image.",
    "build-source": ru?"Путь в источнике, указанном в COPY --from.":"Path in the source specified by COPY --from.",
    volume: ru?"Путь относительно корня подключённого тома.":"Path relative to the root of the mounted volume.",
    node: ru?"Путь в файловой системе узла Kubernetes.":"Path on the Kubernetes node's filesystem.",
    remote: ru?"Путь на машине, где Ansible выполняет задачу.":"Path on the machine running the Ansible task.",
    runtime: ru?"Путь в файловой системе, где запущен сервис.":"Path on the filesystem where the service is running.",
    repository: ru?"Путь относительно корня репозитория, указанного в манифесте.":"Path relative to the repository root selected by the manifest.",
  }[ref.scope];
  if (environment) {
    if (ref.targetOS==="windows") return environment+(ru?" Формат Windows.":" Windows path syntax.");
    if (ref.targetOS==="posix") return environment+(ru?" Разделитель `/`.":" Uses `/` as the separator.");
    return environment;
  }
  if (ref.hostMount) return ru?"Источник монтирования на хосте Docker. Относительный путь задаётся от папки файла Compose.":
    "Mount source on the Docker host. A relative path starts at the Compose file's directory.";
  if (ref.base==="workflow") return ru?"Путь относительно рабочего каталога шага GitHub Actions.":
    "Path relative to the working directory of the GitHub Actions step.";
  if (ref.directory) return ru?"Путь относительно контекста сборки.":"Path relative to the build context.";
  if (ref.base==="workspace") return ru?"Файлы для дополнения берутся от корня проекта.":"Completions use files from the project root.";
  if (ref.base==="chart") return ru?"Путь относительно корня чарта.":"Path relative to the chart root.";
  return ru?"Путь относительно папки этого файла.":"Path relative to the directory containing this file.";
}

export function registerLanguages(api: IDEApi) {
  const pathLanguages=[...new Set([...monaco.languages.getLanguages().map(l=>l.id),...Object.keys(languageNames),"plaintext","helm","jenkins","shell","powershell","bat"])];
  const pathContext=(model:monaco.editor.ITextModel,cursor:monaco.Position)=> {
    if (model.uri.scheme!=="file" || model.getValueLength()>1_000_000) return;
    return pathReference(model.uri.fsPath,model.getValue(),model.getOffsetAt(cursor),model.getLanguageId());
  };
  monaco.languages.registerHoverProvider(["yaml","dockerfile"],{
    provideHover(model,cursor) {
      if (model.getLanguageId()==="yaml" && !/^\s*(?:-\s+|[^#]+:)/.test(model.getLineContent(cursor.lineNumber))) return;
      const ref=pathContext(model,cursor);
      if (ref?.start===undefined || ref.end===undefined || ref.start===ref.end) return;
      return {contents:[{value:pathHelp(ref,document.documentElement.lang==="ru")}],
        range:monaco.Range.fromPositions(model.getPositionAt(ref.start),model.getPositionAt(ref.end))};
    },
  });
  monaco.languages.registerCompletionItemProvider(pathLanguages,{
    triggerCharacters:["/","\\"],
    async provideCompletionItems(model,cursor,context,token) {
      if (model.uri.scheme!=="file" || model.getValueLength()>1_000_000) return;
      const line=model.getLineContent(cursor.lineNumber), column=cursor.column;
      if (!line.slice(0,column-1).trim()) return;
      const version=model.getVersionId(), at=model.getOffsetAt(cursor);
      const ref=pathContext(model,cursor);
      if (!ref || ref.scope || token.isCancellationRequested) return;
      const rest=line.slice(column-1);
      const valueTail=ref.end===undefined?undefined:rest.slice(0,ref.end-at);
      if (valueTail && /[{}$]/.test(valueTail)) return;
      const suffix=valueTail===undefined?/^[\p{L}\p{N}._-]*/u.exec(rest)![0]:valueTail.split(/[\\/]/,1)[0];
      const items=await api.completePath(model.uri.fsPath,ref).catch(()=>[]);
      if (token.isCancellationRequested || model.isDisposed() || model.getVersionId()!==version) return;
      const detail=pathHelp(ref,document.documentElement.lang==="ru");
      return {suggestions:items.map(item=>({
        label:item.name, insertText:item.directory && /^[\\/]/.test(rest.slice(suffix.length)) &&
          (ref.end===undefined || at+suffix.length<ref.end)?item.name:item.insert,
        detail,
        kind:item.directory?monaco.languages.CompletionItemKind.Folder:monaco.languages.CompletionItemKind.File,
        range:new monaco.Range(cursor.lineNumber,column-item.replace,cursor.lineNumber,column+suffix.length),
        sortText:"!"+item.name,
      }))};
    },
  });
  const json=monaco.json.jsonDefaults;
  for (const service of [monaco.typescript.typescriptDefaults, monaco.typescript.javascriptDefaults]) {
    service.setCompilerOptions({
      ...service.getCompilerOptions(),
      jsx: monaco.typescript.JsxEmit.ReactJSX,
      moduleDetection: 3, // TypeScript ModuleDetectionKind.Force keeps file-local names out of the DOM global scope.
    });
  }
  json.setDiagnosticsOptions({...json.diagnosticsOptions, schemas:[
    ...(json.diagnosticsOptions.schemas ?? []),
    {uri:"sreda://schemas/cmake-presets",fileMatch:["**/CMakePresets.json","**/CMakeUserPresets.json"],schema:presetSchema},
  ]});
  monaco.languages.register({ id: "jenkins" });
  monaco.languages.register({id:"alloy"});
  monaco.languages.setLanguageConfiguration("alloy", {
    comments:{lineComment:"//",blockComment:["/*","*/"]},
    brackets:[["{","}"],["[","]"],["(",")"]],
    autoClosingPairs:[{open:"{",close:"}"},{open:"[",close:"]"},{open:"(",close:")"},
      {open:'"',close:'"',notIn:["string","comment"]},{open:"`",close:"`",notIn:["string","comment"]}],
  });
  monaco.languages.setMonarchTokensProvider("alloy", {
    tokenizer:{
      root:[
        [/\/\/.*$/,"comment"],[/\/\*/,"comment","@comment"],
        [/"(?:\\.|[^"\\])*"/,"string"],[/`/,"string","@rawString"],
        [/\b(?:true|false|null)\b/,"constant"],[/\b\d+(?:\.\d+)?\b/,"number"],
        [/[\w.]+(?=\s*=)/,"key"],[/[{}[\]()]/,"@brackets"],[/[=<>!+*/-]+/,"operator"],
        [/[a-zA-Z_][\w.]*/,"identifier"],
      ],
      comment:[[/\*\//,"comment","@pop"],[/[^*]+/,"comment"],[/\*/,"comment"]],
      rawString:[[/`/,"string","@pop"],[/[^`]+/,"string"]],
    },
  });
  monaco.languages.register({ id: "logstash" });
  monaco.languages.setLanguageConfiguration("logstash",{
    comments:{lineComment:"#"},brackets:[["{","}"],["[","]"],["(",")"]],
    autoClosingPairs:[{open:"{",close:"}"},{open:"[",close:"]"},{open:"(",close:")"},
      {open:'"',close:'"',notIn:["string","comment"]},{open:"'",close:"'",notIn:["string","comment"]}],
  });
  monaco.languages.setMonarchTokensProvider("logstash",{
    tokenizer:{
      root:[
        [/#.*$/,"comment"],[/\b(?:input|filter|output|if|else|in|not|and|or|xor|nand)\b/,"keyword"],
        [/\b(?:true|false)\b/,"constant"],[/-?\d+(?:\.\d*)?/,"number"],
        [/[a-zA-Z0-9_-]+(?=\s*=>)/,"key"],[/=>|==|!=|<=|>=|=~|!~|[!<>]/,"operator"],
        [/[{}\[\]()]/,"@brackets"],[/"(?:\\.|[^"\\])*"/,"string"],[/'(?:\\.|[^'\\])*'/,"string"],
        [/\/(?:\\.|[^/\\\r\n])+?\//,"regexp"],
      ],
    },
  });
  monaco.languages.register({ id: "helm" });
  monaco.languages.setMonarchTokensProvider("helm", {
    tokenizer: {
      root: [
        [/\{\{[-]?/, { token: "delimiter", next: "@template" }],
        [/#.*$/, "comment"],
        [/[^:#]+(?=:)/, "tag"],
        [/"[^"\n]*"|'[^'\n]*'/, "string"],
        [/\b\d+\b/, "number"],
      ],
      template: [
        [/[-]?\}\}/, { token: "delimiter", next: "@pop" }],
        [/\.[A-Za-z][\w.]*/, "variable"],
        [
          /\b(if|else|end|range|with|include|define|template|quote|default|toYaml|nindent)\b/,
          "keyword",
        ],
        [/"[^"\n]*"/, "string"],
      ],
    },
  });
  const disposables: monaco.IDisposable[] = [];
  for (const language of [
    "c",
    "cpp",
    "python",
    "go",
    "java",
    "csharp",
    "lua",
    "yaml",
    "dockerfile",
    "shell",
    "helm",
    "jenkins",
    "logstash",
    "alloy",
    "xml",
    "plaintext",
  ]) {
    disposables.push(
      monaco.languages.registerCodeActionProvider(
        language,
        {
          provideCodeActions(model, selected, context) {
            const hasQuickFix = context.markers.some((marker) =>
              marker.source === "Ninja" || marker.source === "Make" || marker.source === "StyLua" || marker.source === "Maven" || marker.source === "CMake" || marker.source === "gofmt" || marker.source === "clang-format" || marker.source === "FastAPI" || marker.source === "Spring Boot" || marker.source === "JUnit Jupiter" ? !!marker.code : language !== "plaintext" && language !== "xml",
            );
            if (!hasQuickFix) return { actions: [], dispose() {} };
            return {
              actions: [
                {
                  title: "Sreda · Alt+Enter",
                  kind: "quickfix",
                  command: {
                    id: "sreda.quickFix",
                    title: "Sreda · Alt+Enter",
                    arguments: [
                      model.uri.toString(),
                      selected.startLineNumber,
                      selected.startColumn,
                    ],
                  },
                },
              ],
              dispose() {},
            };
          },
        },
        { providedCodeActionKinds: ["quickfix"] },
      ),
    );
    if (language === "jenkins" || language === "alloy" || language === "plaintext" || language === "xml") continue;
    // Keep a late semantic result for the active cursor. A second invocation can
    // then enrich the open list without asking a cold server to index twice.
    const completionCache = new WeakMap<monaco.editor.ITextModel, {
      version: number; offset: number; result: any;
    }>();
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        triggerCharacters: [".", ">", ":", '"', "<", "/"],
        async provideCompletionItems(model, cursor, _context, token) {
          const version = model.getVersionId();
          const offset = model.getOffsetAt(cursor);
          const cached = completionCache.get(model);
          const pending = cached?.version === version && cached.offset === offset
            ? Promise.resolve(cached.result)
            : api.lspRequest("textDocument/completion", {
            textDocument: textDocument(model),
            position: position(cursor),
          }).catch(()=>null);
          const local = await fallbackItems(model,cursor,token);
          // A cold SDK can take seconds to index an imported folder. Keep local members usable meanwhile.
          const indexing = Symbol("indexing");
          const first = local.length ? await Promise.race([pending,new Promise<typeof indexing>(r=>setTimeout(()=>r(indexing),220))]) : await pending;
          const result = first === indexing ? null : first;
          if (token.isCancellationRequested || model.isDisposed()) return;
          if (model.getVersionId()!==version) return {incomplete:true,suggestions:[]};
          if (first === indexing) void pending.then(late => {
            if (!late || model.isDisposed() || model.getVersionId() !== version) return;
            completionCache.set(model, { version, offset, result: late });
            const editor = monaco.editor.getEditors().find(e => e.getModel() === model && e.hasTextFocus());
            if (editor?.getPosition()?.equals(cursor) && editor.getDomNode()?.querySelector(".suggest-widget.visible"))
              editor.trigger("sreda", "editor.action.triggerSuggest", {});
          });
          const word = model.getWordUntilPosition(cursor);
          const defaultRange = new monaco.Range(
            cursor.lineNumber,
            word.startColumn,
            cursor.lineNumber,
            word.endColumn,
          );
          const nativeItems=Array.isArray(result)?result:(result?.items??[]);
          const labels=new Set(nativeItems.map((item:any)=>item.label));
          const suggestions=nativeItems.map((item: any) => ({
              _lsp: item,
              _uri: model.uri.toString(),
              label: item.label,
              kind: completionKind(item.kind),
              detail: item.detail,
              documentation: markdown(item.documentation)[0],
              sortText: item.sortText,
              filterText: item.filterText,
              insertText:
                item.textEdit?.newText ?? item.insertText ?? item.label,
              insertTextRules:
                item.insertTextFormat === 2
                  ? monaco.languages.CompletionItemInsertTextRule
                      .InsertAsSnippet
                  : undefined,
              range: item.textEdit
                ? range(item.textEdit.range ?? item.textEdit.replace)
                : defaultRange,
              additionalTextEdits: item.additionalTextEdits?.map(
                (edit: any) => ({
                  range: range(edit.range),
                  text: edit.newText,
                }),
              ),
            }));
          return {incomplete:result?.isIncomplete??!result,suggestions:[...suggestions,...local.filter(i=>!labels.has(i.label))]};
        },
        async resolveCompletionItem(completion: any) {
          if(!completion._lsp)return completion;
          const item = await api.lspRequest("completionItem/resolve", {
            uri: completion._uri,
            item: completion._lsp,
          }).catch(()=>null);
          if (!item) return completion;
          return {
            ...completion,
            detail: item.detail ?? completion.detail,
            documentation:
              markdown(item.documentation)[0] ?? completion.documentation,
            ...(item.textEdit
              ? {
                  insertText: item.textEdit.newText,
                  range: range(item.textEdit.range ?? item.textEdit.replace),
                }
              : {}),
            additionalTextEdits: (
              item.additionalTextEdits ?? completion._lsp.additionalTextEdits
            )?.map((edit: any) => ({
              range: range(edit.range),
              text: edit.newText,
            })),
          };
        },
      }),
    );
    disposables.push(
      monaco.languages.registerHoverProvider(language, {
        async provideHover(model, cursor) {
          const result = await api.lspRequest("textDocument/hover", {
            textDocument: textDocument(model),
            position: position(cursor),
          });
          return result
            ? {
                contents: markdown(result.contents),
                range: result.range ? range(result.range) : undefined,
              }
            : null;
        },
      }),
    );
    disposables.push(
      monaco.languages.registerDocumentSymbolProvider(language, {
        async provideDocumentSymbols(model,token) {
          const symbols = await api.lspRequest("textDocument/documentSymbol",{textDocument:textDocument(model)}).catch(()=>[]);
          if(token.isCancellationRequested || model.isDisposed())return [];
          function convert(item:any):monaco.languages.DocumentSymbol {
            const extent=item.range??item.location.range;
            return {name:item.name,detail:item.detail??item.containerName??"",kind:item.kind-1,tags:item.tags??[],
              range:range(extent),selectionRange:range(item.selectionRange??extent),children:item.children?.map(convert)};
          }
          return (symbols??[]).map(convert);
        },
      }),
    );
    disposables.push(
      monaco.languages.registerDefinitionProvider(language, {
        async provideDefinition(model, cursor) {
          const result = await api.lspRequest("textDocument/definition", {
            textDocument: textDocument(model),
            position: position(cursor),
          });
          return locations(result);
        },
      }),
    );
    disposables.push(
      monaco.languages.registerImplementationProvider(language,{
        async provideImplementation(model,cursor){
          return locations(await api.lspRequest("textDocument/implementation",{
            textDocument:textDocument(model),position:position(cursor),
          }));
        },
      }),
    );
    disposables.push(
      monaco.languages.registerReferenceProvider(language, {
        async provideReferences(model, cursor, context) {
          const result = await api.lspRequest("textDocument/references", {
            textDocument: textDocument(model),
            position: position(cursor),
            context,
          });
          return (result ?? []).map((item: any) => ({
            uri: monaco.Uri.parse(item.uri),
            range: range(item.range),
          }));
        },
      }),
    );
    disposables.push(
      monaco.languages.registerDocumentFormattingEditProvider(language, {
        async provideDocumentFormattingEdits(model, options) {
          if (["c", "cpp", "python", "lua", "go"].includes(language)) {
            const version = model.getVersionId(), content = model.getValue();
            const text = await api.format(model.uri.fsPath, content, formatSnapshot(model));
            return model.isDisposed() || model.getVersionId() !== version || text === content ? [] : [{
                range: model.getFullModelRange(),
                text,
            }];
          }
          const result = await api.lspRequest("textDocument/formatting", {
            textDocument: textDocument(model),
            options: {
              tabSize: options.tabSize,
              insertSpaces: options.insertSpaces,
            },
          });
          return (result ?? []).map((edit: any) => ({
            range: range(edit.range),
            text: edit.newText,
          }));
        },
      }),
    );
    disposables.push(
      monaco.languages.registerSignatureHelpProvider(language, {
        signatureHelpTriggerCharacters: ["(", ","],
        async provideSignatureHelp(model, cursor) {
          const result = await api.lspRequest("textDocument/signatureHelp", {
            textDocument: textDocument(model),
            position: position(cursor),
          });
          if (!result) return null;
          return {
            value: {
              activeSignature: result.activeSignature ?? 0,
              activeParameter: result.activeParameter ?? 0,
              signatures: result.signatures.map((item: any) => ({
                ...item,
                documentation: markdown(item.documentation)[0],
                parameters: (item.parameters ?? []).map((p: any) => ({
                  ...p,
                  documentation: markdown(p.documentation)[0],
                })),
              })),
            },
            dispose() {},
          };
        },
      }),
    );
  }
  return () => disposables.forEach((item) => item.dispose());
}
function completionKind(kind: number) {
  const kinds = [
    monaco.languages.CompletionItemKind.Text,
    monaco.languages.CompletionItemKind.Method,
    monaco.languages.CompletionItemKind.Function,
    monaco.languages.CompletionItemKind.Constructor,
    monaco.languages.CompletionItemKind.Field,
    monaco.languages.CompletionItemKind.Variable,
    monaco.languages.CompletionItemKind.Class,
    monaco.languages.CompletionItemKind.Interface,
    monaco.languages.CompletionItemKind.Module,
    monaco.languages.CompletionItemKind.Property,
    monaco.languages.CompletionItemKind.Unit,
    monaco.languages.CompletionItemKind.Value,
    monaco.languages.CompletionItemKind.Enum,
    monaco.languages.CompletionItemKind.Keyword,
    monaco.languages.CompletionItemKind.Snippet,
    monaco.languages.CompletionItemKind.Color,
    monaco.languages.CompletionItemKind.File,
    monaco.languages.CompletionItemKind.Reference,
    monaco.languages.CompletionItemKind.Folder,
    monaco.languages.CompletionItemKind.EnumMember,
    monaco.languages.CompletionItemKind.Constant,
    monaco.languages.CompletionItemKind.Struct,
  ];
  return kinds[kind - 1] ?? monaco.languages.CompletionItemKind.Text;
}

export function defineThemes() {
  monaco.editor.defineTheme("sreda-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "82AC70" },
      { token: "keyword", foreground: "60A7E0" },
      { token: "keyword.control", foreground: "C586C0" },
      { token: "string", foreground: "CE9178" },
      { token: "number", foreground: "B5CEA8" },
      { token: "type", foreground: "4EC9B0" },
      { token: "type.identifier", foreground: "4EC9B0" },
      { token: "tag", foreground: "569CD6" },
      { token: "attribute.name", foreground: "9CDCFE" },
      { token: "attribute.value", foreground: "CE9178" },
    ],
    colors: {
      "editor.background": "#1e1e1e",
      "diffEditor.insertedLineBackground": "#44b77c13",
      "diffEditor.removedLineBackground": "#f6667312",
      "diffEditor.insertedTextBackground": "#44b77c14",
      "diffEditor.removedTextBackground": "#f6667316",
      "diffEditorGutter.insertedLineBackground": "#294a37",
      "diffEditorGutter.removedLineBackground": "#552f33",
      "editor.foreground": "#d4d4d4",
      "editorLineNumber.foreground": "#858585",
      "editorLineNumber.activeForeground": "#d4d4d4",
      "editor.lineHighlightBackground": "#252525",
      "editor.selectionBackground": "#264f78",
      "editorGutter.background": "#1e1e1e",
      "editorWidget.background": "#252526",
      "editorWidget.border": "#49494e",
      "editorSuggestWidget.selectedBackground": "#254661",
      "editorSuggestWidget.selectedForeground": "#e4e4e4",
      "editorSuggestWidget.selectedIconForeground": "#e4e4e4",
      "editorSuggestWidget.highlightForeground": "#82caff",
      "editorSuggestWidget.focusHighlightForeground": "#82caff",
      "focusBorder": "#82caff",
      "menu.background": "#2d2d30",
      "menu.foreground": "#e4e4e4",
      "menu.border": "#5b5b60",
      "menu.separatorBackground": "#49494e",
      "menu.selectionBorder": "#82caff",
      "list.hoverBackground": "#38383c",
      "list.hoverForeground": "#ffffff",
    },
  });
  monaco.editor.defineTheme("sreda-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "0000FF" },
      { token: "keyword.control", foreground: "8F0884" },
      { token: "string", foreground: "A31515" },
      { token: "number", foreground: "006842" },
      { token: "comment", foreground: "006D00" },
      { token: "type", foreground: "17657B" },
      { token: "type.identifier", foreground: "17657B" },
      { token: "tag", foreground: "800000" },
      { token: "attribute.name", foreground: "9A1D24" },
      { token: "attribute.value", foreground: "0000FF" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "diffEditor.insertedLineBackground": "#21834715",
      "diffEditor.removedLineBackground": "#d12c4114",
      "diffEditor.insertedTextBackground": "#2183471c",
      "diffEditor.removedTextBackground": "#d12c411b",
      "diffEditorGutter.insertedLineBackground": "#c3e1cf",
      "diffEditorGutter.removedLineBackground": "#f2ccd1",
      "editor.foreground": "#202124",
      "editorLineNumber.foreground": "#64686e",
      "editorLineNumber.activeForeground": "#303238",
      "editor.lineHighlightBackground": "#f4f4f6",
      "editorGutter.background": "#ffffff",
      "editor.selectionBackground": "#add6ff",
      "editorWidget.background": "#f5f5f7",
      "editorWidget.border": "#bbc1c8",
      "editorSuggestWidget.selectedBackground": "#d9edfc",
      "editorSuggestWidget.selectedForeground": "#202124",
      "editorSuggestWidget.selectedIconForeground": "#005e9a",
      "editorSuggestWidget.highlightForeground": "#005e9a",
      "editorSuggestWidget.focusHighlightForeground": "#005e9a",
      "focusBorder": "#005e9a",
      "menu.background": "#ffffff",
      "menu.foreground": "#202124",
      "menu.border": "#909399",
      "menu.separatorBackground": "#cdd1d6",
      "menu.selectionBorder": "#005e9a",
      "list.hoverBackground": "#e8ebee",
      "list.hoverForeground": "#202124",
    },
  });
}
