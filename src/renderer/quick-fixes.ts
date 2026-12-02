import { hasLanguageService, monaco } from "./monaco";
import {savedChronoFixes} from "../shared/cpp-chrono-fix";
import {savedOptionalVariantFixes} from "../shared/cpp-optional-variant";
import { dotnetProjectFix } from "../shared/dotnet-project-help";
import { pipFix } from "../shared/pip-help";
import { goModuleEdit } from "../shared/go-module-help";
import { manifestFix } from "../shared/manifest-edit";
import type { Diagnostic, IDEApi } from "../shared/types";
import { springPropertyFix } from "../shared/spring-property-fix";
import { junitTestFix } from "../shared/junit-test-fix";
import { emptyArrayFix } from "../shared/dotnet-analyzer-fix";
import { fastapiPrefixFix } from "../shared/fastapi-prefix-fix";
import { clangFormatFix } from "../shared/clang-format-fix";
import { goCommaFix } from "../shared/go-comma-fix";
import { styluaFix } from "../shared/stylua-syntax";
import { cmakeIndexFix } from "../shared/cmake-policies";
import { cmakeLinkEdit } from "../shared/cmake-link-fix";
import { cmakeConfigureEdit } from "../shared/cmake-configure";
import { savedMakeEdit } from "../shared/make-diagnostics";
import { savedNinjaEdit } from "../shared/ninja-diagnostics";
import { headerAddFixes } from "../shared/aspnet-header-fix";
import { mavenValueFixes } from "../shared/maven-model";
import { implicitStandardHeader, standardHeaderAt } from "../shared/cpp-standard-header";
import { cppIncludeAction } from "../shared/cpp-include-edit";
import { savedSharedArrayEdit } from "../shared/cpp-shared-array";
import { codeActionRange } from "../shared/code-action-range";

export interface QuickFixes {
  uri: string;
  versions: Map<string, number>;
  actions: any[];
}

function textEditKey(action: any) {
  if (!action.edit?.changes || action.edit.documentChanges?.length) return;
  return JSON.stringify([
    action.title,
    Object.entries(action.edit.changes).map(([uri, edits]) => [
      monaco.Uri.file(monaco.Uri.parse(uri).fsPath).toString(),
      (edits as any[]).map(({ range, newText }) => [
        range.start.line,
        range.start.character,
        range.end.line,
        range.end.character,
        newText,
      ]),
    ]),
  ]);
}

export async function requestQuickFixes(
  editor: monaco.editor.IStandaloneCodeEditor,
  api: IDEApi,
  buildDiagnostics: Diagnostic[] = [],
  savedStamp?: number,
): Promise<QuickFixes | null> {
  const model = editor.getModel(),
    selection = editor.getSelection();
  if (!model || !selection) return null;
  const uri = model.uri.toString();
  const versions = new Map(
    monaco.editor
      .getModels()
      .map((model) => [model.uri.toString(), model.getVersionId()]),
  );
  const localActions = buildDiagnostics
    .filter(
      (issue) =>
        issue.line >= selection.startLineNumber &&
        issue.line <= selection.endLineNumber &&
        issue.line <= model.getLineCount() &&
        issue.path &&
        monaco.Uri.file(issue.path).toString() === uri &&
        (issue.source === "CMake" ||
          issue.source === "gofmt" || issue.source === "StyLua" ||
          issue.source === "clang-format" ||
          issue.source === "FastAPI" ||
          issue.source === "Spring Boot" ||
          issue.source === "JUnit Jupiter" ||
          issue.buildSourceStamp !== undefined),
    )
    .flatMap<any>((issue) => {
      const line = model.getLineContent(issue.line);
      if (issue.source === "Hadolint" && issue.buildSourceStamp === savedStamp && issue.reportedSourceLine === line) {
        const action = manifestFix(issue.dockerEdit,line,issue.line,uri);
        return action ? [action] : [];
      }
      if ((issue.source==="CMake Presets" || issue.source==="Helm CLI" || issue.source==="actionlint" || issue.source==="Sreda workflow" || issue.source==="GitLab CI" || issue.source==="promtool" || issue.source==="Prometheus Operator") && issue.buildSourceStamp===savedStamp && issue.reportedSourceLine===line) {
        const action=manifestFix(issue.promEdit??issue.workflowEdit??issue.helmEdit??issue.presetEdit,line,issue.line,uri);
        return action?[action]:[];
      }
      if (issue.flowFix && issue.buildSourceStamp===savedStamp && issue.reportedSourceLine===line) {
        const {ru,en,edits}=issue.flowFix;
        const preview=edits.map(e=>{
          const {start,end}=e.range;
          return model.getLineContent(start.line+1).slice(0,start.character)+e.newText+model.getLineContent(end.line+1).slice(end.character);
        }).join("\n");
        return [{title:en,sredaTitle:{ru,en},kind:"quickfix",isPreferred:true,sredaPreview:preview,edit:{changes:{[uri]:edits}}}];
      }
      if (issue.source === "Make" || issue.source === "Ninja") {
        const edit = savedNinjaEdit(issue,line,savedStamp) ?? savedMakeEdit(issue,line,savedStamp);
        const action = manifestFix(edit,line,issue.line,uri);
        return action ? [action] : [];
      }
      if (issue.source === "Linker" || issue.cmakeReplacement) {
        const edit = issue.defEdit ?? issue.linkerScriptEdit;
        if (edit && issue.buildSourceStamp !== undefined && issue.buildSourceStamp === savedStamp && issue.reportedSourceLine === line) {
          const action = manifestFix(edit,line,issue.line,uri);
          return action ? [action] : [];
        }
        const action = manifestFix(cmakeConfigureEdit(issue, line, savedStamp) ?? cmakeLinkEdit(issue, line, savedStamp), line, issue.line, uri);
        return action ? [action] : [];
      }
      if (issue.source === "Go modules") {
        const action = manifestFix(goModuleEdit(issue,line,savedStamp),line,issue.line,uri);
        return action ? [action] : [];
      }
      if (issue.reference?.provider === "clang" && issue.buildSourceStamp !== undefined &&
          issue.buildSourceStamp === savedStamp && issue.reportedSourceLine === line) {
        const chrono = savedChronoFixes(uri,model.getLinesContent(),issue,savedStamp);
        if (chrono.length) return chrono;
        const optional=savedOptionalVariantFixes(uri,model.getLinesContent(),issue,savedStamp);
        if (optional.length) return optional;
        const edit=savedSharedArrayEdit(issue,model.getLinesContent(),savedStamp);
        if (edit) return [manifestFix(edit,line,issue.line,uri)];
        const implicit = implicitStandardHeader(issue.reference.code);
        const header = implicit ?? standardHeaderAt(issue.reference.code,issue.message,line,issue.column-1);
        if (header) {
          const action = cppIncludeAction(uri,model.getLinesContent(),issue.line-1,header.header,!!implicit);
          return action ? [action] : [];
        }
      }
      if (issue.source === "pip") {
        const action = pipFix(issue,line,savedStamp,uri);
        return action ? [action] : [];
      }
      if (issue.source === ".NET SDK" || issue.source === "NuGet") {
        const action = dotnetProjectFix(issue,line,savedStamp,uri);
        return action ? [action] : [];
      }
      if (issue.source === "StyLua") {
        const action = styluaFix(issue, line, uri);
        return action ? [action] : [];
      }
      if (issue.reference?.provider === "aspnet-analyzers")
        return headerAddFixes(issue, line, savedStamp, uri);
      if (issue.source==="Maven")
        return mavenValueFixes(issue,line,savedStamp,uri);
      const action =
        issue.source === "CMake"
          ? cmakeIndexFix(issue, model.getLineContent(issue.line), uri)
          : issue.source === "gofmt"
            ? model.getLineContent(issue.line).trim() ===
              issue.reportedSourceLine
              ? goCommaFix(
                  uri,
                  issue.line - 1,
                  model.getLineContent(issue.line),
                  issue.message,
                )
              : undefined
            : issue.source === "clang-format"
              ? clangFormatFix(issue, model.getLineContent(issue.line), uri)
              : issue.source === "FastAPI"
                ? fastapiPrefixFix(issue, model.getLineContent(issue.line), uri)
                : issue.source === "Spring Boot"
                  ? springPropertyFix(issue, model.getValue(), uri)
                  : issue.source === "JUnit Jupiter"
                    ? junitTestFix(issue, model.getValue(), uri)
                    : emptyArrayFix(
                        issue,
                        model.getLineContent(issue.line),
                        savedStamp,
                        uri,
                      );
      return action ? [action] : [];
    });
  const languageMarkers = monaco.editor
    .getModelMarkers({ resource: model.uri })
    .filter(
      (marker) =>
        marker.source !== "gofmt" && marker.source !== "StyLua" &&
        marker.source !== "CMake" && marker.source !== "Make" && marker.source !== "C/C++" &&
        marker.source !== "clang-format" &&
        marker.source !== "FastAPI" &&
        marker.source !== "Spring Boot" &&
        marker.source !== "JUnit Jupiter" &&
        marker.source !== ".NET build" && marker.source !== "Maven" &&
        marker.startLineNumber <= selection.endLineNumber &&
        marker.endLineNumber >= selection.startLineNumber,
    );
  const languageDiagnostics = languageMarkers.map((marker) => ({
    message: marker.message,
    source: marker.source,
    code: typeof marker.code === "object" ? marker.code.value : marker.code,
    severity: marker.severity === monaco.MarkerSeverity.Error ? 1 :
      marker.severity === monaco.MarkerSeverity.Warning ? 2 : 3,
    range: {
      start: { line: marker.startLineNumber - 1, character: marker.startColumn - 1 },
      end: { line: marker.endLineNumber - 1, character: marker.endColumn - 1 },
    },
  }));
  const range = codeActionRange({
    start: { line: selection.startLineNumber - 1, character: selection.startColumn - 1 },
    end: { line: selection.endLineNumber - 1, character: selection.endColumn - 1 },
  }, languageDiagnostics.map(item => item.range));
  const actions =
    (!localActions.length || languageMarkers.length) &&
    hasLanguageService(model.uri.fsPath, model.getLanguageId())
      ? await api
          .lspRequest("textDocument/codeAction", {
            textDocument: { uri },
            range,
            context: {
              only: ["quickfix", "source.organizeImports"],
              diagnostics: languageDiagnostics,
            },
          })
          .catch((error) => {
            if (localActions.length) return [];
            throw error;
          })
      : [];
  const seen = new Set<string>();
  return {
    uri,
    versions,
    actions: [...localActions, ...(actions ?? [])]
      .filter((action) => {
        const key = textEditKey(action);
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .filter(
        (action: any) =>
          (action.edit || action.data) &&
          (!action.kind ||
            action.kind.startsWith("quickfix") ||
            action.kind === "source.organizeImports"),
      )
      .sort(
        (a: any, b: any) => Number(!!a.disabled) - Number(!!b.disabled) ||
          Number(!!b.isPreferred) - Number(!!a.isPreferred),
      ),
  };
}

export async function applyQuickFix(
  session: QuickFixes,
  action: any,
  api: IDEApi,
) {
  const resolved = action.edit
    ? action
    : await api.lspRequest("codeAction/resolve", {
        uri: session.uri,
        item: action,
      });
  if (!resolved.edit) throw new Error("FIX_UNSUPPORTED");
  const changes = [
    ...Object.entries(resolved.edit.changes ?? {}).map(([uri, edits]) => ({
      textDocument: { uri },
      edits,
    })),
    ...(resolved.edit.documentChanges ?? []),
  ];
  const updates = new Map<
    monaco.editor.ITextModel,
    monaco.editor.IIdentifiedSingleEditOperation[]
  >();
  // Validate every target before changing any buffer. A delayed server reply must
  // never overwrite edits made after the user requested the fixes.
  for (const change of changes) {
    const model =
      change.textDocument &&
      monaco.editor.getModel(monaco.Uri.parse(change.textDocument.uri));
    if (!model) throw new Error("FIX_OPEN_FILES");
    if (session.versions.get(model.uri.toString()) !== model.getVersionId())
      throw new Error("FIX_STALE");
    const edits = (change.edits ?? []).map((edit: any) => ({
      range: new monaco.Range(
        edit.range.start.line + 1,
        edit.range.start.character + 1,
        edit.range.end.line + 1,
        edit.range.end.character + 1,
      ),
      text: edit.newText,
    }));
    updates.set(model, [...(updates.get(model) ?? []), ...edits]);
  }
  for (const [model, edits] of updates) {
    model.pushStackElement();
    model.pushEditOperations(null, edits, () => null);
    model.pushStackElement();
  }
  return [...updates.keys()];
}
