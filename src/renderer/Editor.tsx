import { useEffect, useRef } from "react";
import { savedSharedArrayEdit, sharedArraySample } from "../shared/cpp-shared-array";
import { dotnetProjectRange } from "../shared/dotnet-project-help";
import { pipEdit } from "../shared/pip-help";
import { goModuleEdit } from "../shared/go-module-help";
import { monaco, hasLanguageService, languageId, editorFontFamily } from "./monaco";
import { vocabulary } from "./editor-vocabulary";
import { usesStructuredSuggestions } from "./text-config-vocabulary";
import { requestInlineAssistant } from "./inline-assistant";
import type { Diagnostic, FileContent } from "../shared/types";
import type { GoTestTarget } from "./go-test-targets";
import { springPropertyRange } from "../shared/spring-property-fix";
import { fastapiPrefixEdit } from "../shared/fastapi-prefix-fix";
import { clangFormatValue } from "../shared/clang-format-fix";
import { goCommaPosition } from "../shared/go-comma-fix";
import { styluaFix } from "../shared/stylua-syntax";
import { cmakeIndexEdit } from "../shared/cmake-policies";
import { cmakeLinkEdit } from "../shared/cmake-link-fix";
import {chronoSample} from "../shared/cpp-chrono";
import {optionalVariant} from "../shared/cpp-optional-variant";
import {standardHeaderAt,standardHeaderExplanation} from "../shared/cpp-standard-header";
import { cmakeConfigureEdit } from "../shared/cmake-configure";
import { savedMakeEdit } from "../shared/make-diagnostics";
import { savedNinjaEdit } from "../shared/ninja-diagnostics";
import { headerAddRange } from "../shared/aspnet-header-fix";
import { mavenValueRange } from "../shared/maven-model";
import { junitTestRange } from "../shared/junit-test-fix";
import {emptyArrayRange} from "../shared/dotnet-analyzer-fix";
import { diagnosticHelp } from "../shared/diagnostic-help";
import {
  documentLanguage,
  languageNames,
  type LanguageId,
} from "../shared/languages";

export interface EditorHandle {
  editor: monaco.editor.IStandaloneCodeEditor | null;
  pendingLocation?: {uri:string;lineNumber:number;column:number};
}

export function revealEditorLocation(handle: EditorHandle) {
  const {editor,pendingLocation} = handle;
  if (!editor || !pendingLocation || editor.getModel()?.uri.toString() !== pendingLocation.uri) return;
  handle.pendingLocation = undefined;
  editor.setPosition({lineNumber:pendingLocation.lineNumber,column:pendingLocation.column});
  editor.revealLineInCenter(pendingLocation.lineNumber);
  editor.focus();
}
export function Editor({
  goTargets, onGoTest,
  file,
  buildDiagnostics,
  locale,
  fontSize,
  dark,
  onChange,
  onCursor,
  onBreakpoint,
  breakpoints,
  debugLine,
  handle,
  onError,
  onOpen,
  onQuickFix,
}: {
  goTargets: GoTestTarget[];
  onGoTest: (line:number)=>void;
  file: (FileContent & {saved:string}) | undefined;
  buildDiagnostics: Diagnostic[];
  locale: "ru" | "en";
  fontSize: number;
  dark: boolean;
  onChange: (path: string, value: string, language?: LanguageId) => void;
  onCursor: (line: number, column: number) => void;
  onBreakpoint: (file: string, line: number) => void;
  breakpoints: Record<string, number[]>;
  debugLine?: { path: string; line: number };
  handle: EditorHandle;
  onError: (error: unknown) => void;
  onOpen: (path: string, line?: number, column?: number) => void;
  onQuickFix: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({
    goTargets, onGoTest,
    onChange,
    onCursor,
    onBreakpoint,
    onError,
    onOpen,
    onQuickFix,
    filePath: file?.path,
  });
  latest.current = {
    goTargets, onGoTest,
    onChange,
    onCursor,
    onBreakpoint,
    onError,
    onOpen,
    onQuickFix,
    filePath: file?.path,
  };
  const views = useRef(
    new Map<string, monaco.editor.ICodeEditorViewState | null>(),
  );
  const decorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(
    null,
  );
  useEffect(() => {
    const editor = monaco.editor.create(host.current!, {
      model: null,
      ariaLabel: "Code editor",
      theme: dark ? "sreda-dark" : "sreda-light",
      fontFamily: editorFontFamily,
      fontSize,
      lineHeight: Math.ceil(fontSize * 1.55),
      automaticLayout: true,
      minimap: { enabled: false },
      glyphMargin: true,
      padding: { top: 9 },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorBlinking: "smooth",
      bracketPairColorization: { enabled: false },
      tabSize: 4,
      renderLineHighlight: "all",
      fixedOverflowWidgets: true,
      quickSuggestions: { other: "on", strings: "on", comments: "off" },
      quickSuggestionsDelay: 100,
      suggest: { snippetsPreventQuickSuggestions: false },
    });
    handle.editor = editor;
    // Keep contextual completions responsive during indexing and inside words.
    // Yield to a list Monaco has already opened, including native completions.
    let suggestionTimer: number | undefined;
    const clearPendingSuggestion = () => window.clearTimeout(suggestionTimer);
    const cancelSuggestion = editor.onKeyDown(e => {
      if (e.keyCode === monaco.KeyCode.Escape) clearPendingSuggestion();
    });
    const contextualSuggestion = editor.onDidChangeModelContent(event => {
      clearPendingSuggestion();
      if (event.isUndoing || event.isRedoing || event.changes.length !== 1) return;
      const edit = event.changes[0], model = editor.getModel();
      if (!model || edit.rangeLength || !/^[\w.-]$/.test(edit.text)) return;
      const lineNumber = edit.range.startLineNumber, at = edit.range.startColumn;
      const line = model.getLineContent(lineNumber);
      if (model.getValueLength() > 1_000_000) return;
      suggestionTimer = window.setTimeout(() => {
        const cursor = editor.getPosition();
        if (!editor.hasTextFocus() || editor.getModel() !== model || model.getVersionId() !== event.versionId ||
            cursor?.lineNumber !== lineNumber || cursor.column !== at + 1) return;
        const displayed = editor.getDomNode()?.querySelector(".suggest-widget.visible");
        if (displayed && !displayed.querySelector(".codicon-symbol-text")) return;
        const content = model.getValue(), language = model.getLanguageId();
        const choices = vocabulary(model.uri.fsPath, language, line.slice(0, at),
          line.slice(at), content, model.getOffsetAt(cursor));
        const structured = ["yaml", "json", "helm", "alloy"].includes(language) && !/^\s*(?:#|\/\/|\/\*|\*)/.test(line);
        if (choices?.prefix && choices.names.some(n => n.toLowerCase().startsWith(choices.prefix.toLowerCase())) || !displayed && structured)
          void editor.getAction("editor.action.triggerSuggest")?.run();
      }, 160);
    });
    editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.Backslash, () => {
      requestInlineAssistant(editor);
    });
    const fixAction = editor.addAction({
      id: "sreda.quickFix",
      label: "Sreda · Alt+Enter",
      run: (_editor, uri?: string, line?: number, column?: number) => {
        if (uri && editor.getModel()?.uri.toString() !== uri) return;
        if (line) editor.setPosition({ lineNumber: line, column: column ?? 1 });
        latest.current.onQuickFix();
      },
    });
    editor.addCommand(monaco.KeyMod.Alt | monaco.KeyCode.Enter, () => {
      latest.current.onQuickFix();
    });
    decorations.current = editor.createDecorationsCollection();
    const change = editor.onDidChangeModelContent(() => {
      const model = editor.getModel();
      if (!model) return;
      const path = latest.current.filePath ?? model.uri.fsPath;
      const text = model.getValue();
      const oldId = model.getLanguageId();
      const detected =
        oldId === "helm" && /[\\/]templates[\\/]/.test(path)
          ? "helm"
          : documentLanguage(path, text);
      const nextId = detected ?? languageId(path);
      const doc = { uri: model.uri.toString(), version: model.getVersionId() };
      latest.current.onChange(path, text, detected);
      if (oldId !== nextId) {
        if (oldId in languageNames)
          void window.sreda
            .lspNotify("textDocument/didClose", {
              textDocument: { uri: doc.uri },
            })
            .catch(latest.current.onError);
        monaco.editor.setModelMarkers(model, "sreda-language", []);
        monaco.editor.setModelLanguage(model, nextId);
        if (detected)
          void window.sreda
            .lspNotify("textDocument/didOpen", {
              textDocument: { ...doc, languageId: detected, text },
            })
            .catch(latest.current.onError);
      } else if (detected)
        void window.sreda
          .lspNotify("textDocument/didChange", {
            textDocument: doc,
            contentChanges: [{ text }],
          })
          .catch(latest.current.onError);
    });
    const cursor = editor.onDidChangeCursorPosition((event) =>
      latest.current.onCursor(event.position.lineNumber, event.position.column),
    );
    const mouse = editor.onMouseDown((event) => {
      if (
        event.target.type ===
          monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        event.target.position &&
        editor.getModel()
      ) {
        const line=event.target.position.lineNumber;
        if(event.target.detail.glyphMarginLane===monaco.editor.GlyphMarginLane.Right &&
            latest.current.goTargets.some(t=>t.line===line)) {
          latest.current.onGoTest(line);
          return;
        }
        latest.current.onBreakpoint(
          latest.current.filePath ?? editor.getModel()!.uri.fsPath,
          event.target.position.lineNumber,
        );
      }
    });
    const opener = monaco.editor.registerEditorOpener({
      openCodeEditor(_source, resource, selection) {
        const line =
          selection &&
          ("startLineNumber" in selection
            ? selection.startLineNumber
            : selection.lineNumber);
        const column =
          selection &&
          ("startColumn" in selection
            ? selection.startColumn
            : selection.column);
        latest.current.onOpen(resource.fsPath, line || 1, column || 1);
        return true;
      },
    });
    return () => {
      change.dispose();
      cursor.dispose();
      mouse.dispose();
      clearPendingSuggestion();
      contextualSuggestion.dispose();
      cancelSuggestion.dispose();
      opener.dispose();
      fixAction.dispose();
      editor.dispose();
      handle.editor = null;
    };
  }, []);
  useEffect(() => {
    const editor = handle.editor;
    if (!editor) return;
    const old = editor.getModel();
    if (old) views.current.set(old.uri.toString(), editor.saveViewState());
    if (!file) {
      editor.setModel(null);
      return;
    }
    const uri = monaco.Uri.file(file.path);
    let model = monaco.editor.getModel(uri);
    if (!model) {
      model = monaco.editor.createModel(
        file.content,
        file.language ?? languageId(file.path),
        uri,
      );
      if (hasLanguageService(file.path, file.language))
        void window.sreda
          .lspNotify("textDocument/didOpen", {
            textDocument: {
              uri: uri.toString(),
              languageId: file.language ?? languageId(file.path),
              version: model.getVersionId(),
              text: file.content,
            },
          })
          .catch(latest.current.onError);
    }
    editor.setModel(model);
    const language = model.getLanguageId();
    const structured = usesStructuredSuggestions(file.path, language, model.getValue());
    editor.updateOptions({ wordBasedSuggestions: structured ? "off" : "matchingDocuments" });
    editor.restoreViewState(views.current.get(uri.toString()) ?? null);
    editor.focus();
    revealEditorLocation(handle);
    const position = editor.getPosition();
    if (position) latest.current.onCursor(position.lineNumber, position.column);
  }, [file?.path]);
  useEffect(() => {
    const model = handle.editor?.getModel();
    if (!model || !file) return;
    const uri = model.uri.toString();
    const markers: monaco.editor.IMarkerData[] = [];
    for (const issue of buildDiagnostics) {
      if (
        !issue.path ||
        monaco.Uri.file(issue.path).toString() !== uri
      )
        continue;
      if(issue.buildSourceStamp!==undefined && issue.line<=model.getLineCount() && issue.line>=1){
        const stamp=file.saved.replaceAll("\r\n","\n")===model.getValue(monaco.editor.EndOfLinePreference.LF)?file.stamp:undefined;
        const line = model.getLineContent(issue.line);
        const clangCode = issue.reference?.provider === "clang" ? issue.reference.code : undefined;
        const library = clangCode && (chronoSample(clangCode,issue.message,issue.relatedNotes,()=>line,issue.column-1) ??
          optionalVariant.sampleAt(clangCode,issue.message,issue.relatedNotes,()=>line,issue.column-1));
        const header = clangCode && standardHeaderAt(clangCode,issue.message,line,issue.column-1);
        const explanation = library ? library[locale] : header ? standardHeaderExplanation(header,locale) : undefined;
        if (explanation) {
          if (stamp === issue.buildSourceStamp && line === issue.reportedSourceLine) {
            markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:issue.column,
              endColumn:Math.min(model.getLineMaxColumn(issue.line),issue.column+1),severity:monaco.MarkerSeverity.Error,
              source:issue.source,code:String(issue.code),message:issue.message+"\n"+explanation});
          }
          continue;
        }
        const sharedArray=sharedArraySample(issue);
        if (sharedArray) {
          if (stamp===issue.buildSourceStamp && line===issue.reportedSourceLine) {
            const edit=savedSharedArrayEdit(issue,model.getLinesContent(),stamp);
            markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:issue.column,
              endColumn:Math.min(issue.column+2,model.getLineMaxColumn(issue.line)),severity:monaco.MarkerSeverity.Error,
              source:issue.source,code:edit?String(issue.code):undefined,message:issue.message+"\n"+sharedArray[locale]});
          }
          continue;
        }
        if (issue.source==="CMake Presets" || issue.source==="Helm CLI" || issue.source==="actionlint" || issue.source==="Sreda workflow" || issue.source==="promtool" || issue.source==="Prometheus Operator") {
          if (stamp===issue.buildSourceStamp && line===issue.reportedSourceLine)
            markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:issue.column,
              endColumn:issue.endColumn??issue.column+1,severity:issue.severity==="warning"?monaco.MarkerSeverity.Warning:monaco.MarkerSeverity.Error,source:issue.source,
              code:issue.presetEdit||issue.helmEdit||issue.workflowEdit||issue.promEdit||issue.dockerEdit?String(issue.code):undefined,message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
          continue;
        }
        if (issue.source === "Make" || issue.source === "Ninja") {
          if (stamp === issue.buildSourceStamp && line === issue.reportedSourceLine) {
            markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:issue.column,
              endColumn:issue.endColumn ?? issue.column, severity:issue.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
              source:issue.source,code:(savedNinjaEdit(issue,line,stamp) ?? savedMakeEdit(issue,line,stamp)) ? String(issue.code) : undefined,
              message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
          }
          continue;
        }
        const manifestRange = (issue.source==="pip" || issue.source==="Go modules") && stamp===issue.buildSourceStamp && issue.reportedSourceLine===line
          ? (issue.source==="pip" ? pipEdit(issue,line,stamp) : goModuleEdit(issue,line,stamp)) ?? {start:issue.column-1,end:Math.min(issue.column,line.length)} : undefined;
        const range=cmakeConfigureEdit(issue,line,stamp) ?? cmakeLinkEdit(issue,line,stamp) ?? manifestRange ?? dotnetProjectRange(issue,line,stamp) ?? mavenValueRange(issue,line,stamp) ?? headerAddRange(issue,line,stamp) ?? emptyArrayRange(issue,line,stamp);
        if(range)markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:range.start+1,endColumn:range.end+1,
          severity:issue.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,source:issue.source ?? ".NET build",code:String(issue.code),message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
        continue;
      }
      if (issue.source === "CMake" && issue.code === "CMP0121") {
        if (issue.line < 1 || issue.line > model.getLineCount()) continue;
        const edit = cmakeIndexEdit(issue, model.getLineContent(issue.line));
        if (edit) markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:edit.start+1,endColumn:edit.end+1,
          severity:issue.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
          source:issue.source,code:issue.code,message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
        continue;
      }
      if (issue.source === "StyLua") {
        if (issue.line < 1 || issue.line > model.getLineCount()) continue;
        const line = model.getLineContent(issue.line);
        if (line !== issue.reportedSourceLine) continue;
        const action = styluaFix(issue, line, uri);
        markers.push({ startLineNumber: issue.line, startColumn: issue.column,
          endLineNumber: issue.endLine ?? issue.line,
          endColumn: issue.code === "not-equal" && action ? issue.column + 2 : issue.endColumn ?? issue.column,
          severity: monaco.MarkerSeverity.Error, source: issue.source, code: action ? String(issue.code) : undefined,
          message: [issue.message, diagnosticHelp(issue, locale)?.explanation].filter(Boolean).join("\n") });
        continue;
      }
      if (issue.source === "gofmt" || issue.source === "FastAPI" || issue.source === "clang-format") {
        if (issue.line < 1 || issue.line > model.getLineCount()) continue;
        const line = model.getLineContent(issue.line);
        if (!issue.reportedSourceLine || issue.reportedSourceLine !== line.trim()) continue;
        const comma = issue.source === "gofmt" ? goCommaPosition(line,issue.message) : undefined;
        const edit = issue.source === "FastAPI" ? fastapiPrefixEdit(issue, line) :
          issue.source === "gofmt" ? (comma === undefined ? undefined : {start:Math.max(0,comma-1),end:comma}) : clangFormatValue(issue,line);
        markers.push({startLineNumber:issue.line, endLineNumber:issue.line,
          startColumn: edit ? edit.start+1 : issue.source === "gofmt" ? issue.column : model.getLineFirstNonWhitespaceColumn(issue.line),
          endColumn: edit ? edit.end+1 : issue.source === "gofmt" ? Math.min(issue.column+1,model.getLineMaxColumn(issue.line)) : model.getLineMaxColumn(issue.line),
          severity:monaco.MarkerSeverity.Error, source:issue.source, code:edit ? String(issue.code) : undefined,
          message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
        continue;
      }
      if(issue.source==="JUnit Jupiter"){
        const line=issue.line>=1 && issue.line<=model.getLineCount()?model.getLineContent(issue.line):undefined;
        const range=junitTestRange(issue,line);
        if(range) markers.push({startLineNumber:issue.line,endLineNumber:issue.line,startColumn:range.start+1,endColumn:range.end+1,
          severity:monaco.MarkerSeverity.Error,source:issue.source,code:issue.code==="repetition-count"?"repetition-count":undefined,
          message:[issue.message,diagnosticHelp(issue,locale)?.explanation].filter(Boolean).join("\n")});
        continue;
      }
      if(issue.source!=="Spring Boot") continue;
      const range = springPropertyRange(issue, file.content);
      if (!range) continue;
      const help = diagnosticHelp(issue, locale);
      const value = issue.reference?.propertyDefault;
      markers.push({
        startLineNumber: issue.line,
        endLineNumber: issue.line,
        startColumn: range.start + 1,
        endColumn: range.end + 1,
        severity: monaco.MarkerSeverity.Error,
        source: "Spring Boot",
        code:
          value !== undefined && value !== range.rejected
            ? issue.reference?.code
            : undefined,
        message:
          [issue.reference?.code, help?.explanation, help?.action]
            .filter(Boolean)
            .join("\n") || issue.message,
      });
    }
    if (!markers.length) return;
    monaco.editor.setModelMarkers(model, "sreda-runtime", markers);
    return () => {
      if (!model.isDisposed())
        monaco.editor.setModelMarkers(model, "sreda-runtime", []);
    };
  }, [file?.content, file?.path, file?.stamp, file?.saved, buildDiagnostics, locale]);
  useEffect(() => {
    handle.editor?.updateOptions({ fontSize, lineHeight: Math.ceil(fontSize * 1.55) });
  }, [fontSize]);
  useEffect(() => {
    monaco.editor.setTheme(dark ? "sreda-dark" : "sreda-light");
  }, [dark]);
  useEffect(() => {
    if (!file) return;
    const entries: monaco.editor.IModelDeltaDecoration[] = (
      breakpoints[file.path] ?? []
    ).map((line) => ({
      range: new monaco.Range(line, 1, line, 1),
      options: {
        glyphMarginClassName: "breakpoint-glyph",
        stickiness:
          monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        glyphMarginHoverMessage: { value: "Breakpoint" },
      },
    }));
    if (
      debugLine &&
      monaco.Uri.file(debugLine.path).toString() ===
        monaco.Uri.file(file.path).toString()
    )
      entries.push({
        range: new monaco.Range(debugLine.line, 1, debugLine.line, 1),
        options: {
          isWholeLine: true,
          className: "debug-current-line",
          glyphMarginClassName: "debug-current-glyph",
        },
      });
    for(const target of goTargets)entries.push({
      range:new monaco.Range(target.line,1,target.line,1),
      options:{glyphMargin:{position:monaco.editor.GlyphMarginLane.Right},glyphMarginClassName:"sreda-test-glyph",
        glyphMarginHoverMessage:{value:(locale==="ru"?"Запустить ":"Run ")+target.name+" (Ctrl+Shift+F10)"}},
    });
    decorations.current?.set(entries);
  }, [breakpoints, file?.path, file?.content, debugLine,goTargets,locale]);
  // Monaco attaches context menus beside the editor. Their shadow roots inherit theme tokens from this host.
  return <div className="editor-host monaco-component" ref={host} data-testid="code-editor" />;
}
