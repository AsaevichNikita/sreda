import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { shellSyntaxActions } from "../shared/shell-syntax";
import { shellPortabilityActions } from "../shared/shell-portability";
import { FramedConnection } from "./rpc";
import { prepareAnalysisDatabase } from "./analysis-database";
import { languageSpec } from "./language-spec";
import { fileLanguage, type LanguageId } from "../shared/languages";
import { schemaForDocument, identifyLanguage, helmValuesSchema } from "./infrastructure";
import { checkRuff, pythonQuickFixes, ruffDiagnostics } from "./python-fixes";
import { javaQuickFixes } from "./java-fixes";
import { goCommaFix } from "../shared/go-comma-fix";
import { JenkinsSession } from "./jenkins";
import { LocalDiagnosticSession } from "./local-diagnostics";
import { logstashCompletions, logstashIssues } from "./logstash";
import { logstashSource } from "../shared/logstash-rules";
import {alloyIssues} from "./alloy-diagnostics";
import {alloySource} from "../shared/alloy-help";
import { clangFixTitle } from "../shared/cpp-warnings";
import { cppClassFix } from "./cpp-class-fix";
import { cppCallFix } from "./cpp-call-fix";
import { cppHeaderFix } from "./cpp-header-fix";
import { cppBindingFix } from "./cpp-binding-fix";
import { cppSpecialMemberFix } from "./cpp-special-member-fix";
import { cppConstantFix } from "./cpp-constant-fix";
import { cppConceptFix } from "./cpp-concept-fix";
import { cppCoroutineFix } from "./cpp-coroutine-fix";
import { cppCastFix } from "./cpp-cast-fix";
import { cppOwnerFix } from "./cpp-owner-fix";
import { chronoFixes } from "../shared/cpp-chrono-fix";
import {clangCandidateNote,optionalVariantFixes} from "../shared/cpp-optional-variant";
import { cDeclarationFix } from "./c-declaration-fix";
import { keepUnusedInclude } from "./keep-unused-include";
import { projectHeaderFixes } from "./project-header-fixes";
import { stdioFix } from "./stdio-fix";
import { diagnosticLocations } from "./diagnostic-locations";
import { tidyFix } from "./tidy-fix";
import { completeTidyAction } from "./tidy-library-fix";
import { completeArrayOwnerAction } from "./tidy-array-owner-fix";
import { cppStandardHeaderFix } from "./cpp-standard-header-fix";
import { cppTemplateFix, spaceConceptPlaceholder } from "./cpp-template-fix";
import { cFlowFix } from "./c-flow-fix";
import { cArrayFix } from "./c-array-fix";
import { preprocessorFix } from "./preprocessor-fix";
import { version as appVersion } from "../../package.json";
import { diagnosticReference, nativeDiagnosticUrl } from "./diagnostic-catalog";
import { schemaReferences } from "./schema-diagnostics";
import { yamlSchemaActions } from "./yaml-enum-actions";
import { composeActions, composeMarkers, needsDockerContext } from "./compose-service-diagnostics";
import {usesDockerDesktop} from "./docker-desktop-context";
import { workloadActions, workloadMarkers } from "./kubernetes-workload";
import {kustomizeActions,kustomizeMarkers} from "./kustomize-diagnostics";
import { ansibleActions, ansibleCompletions, ansibleMarkers } from "./ansible-arguments";
import { yamlCompletionInComment, yamlSchemaCompletions } from "./yaml-completions";
import { KubernetesCompletionSchemas } from "./kubernetes-completion-schemas";
import {lokiActions, lokiMarkers} from "./loki-diagnostics";
import type { ToolRegistry } from "./tools";
import type { IDEEvent, Workspace } from "../shared/types";

function documentKey(uri: string) {
  const file = fileURLToPath(uri);
  return process.platform === "win32" ? file.toLowerCase() : file;
}

export class LanguageService {
  private child: ChildProcessWithoutNullStreams | null = null;
  private connection: FramedConnection | null = null;
  private starting: Promise<void> | null = null;
  private documents = new Map<string, any>();
  private diagnostics = new Map<string, any[]>();
  private diagnosticVersions = new Map<string, number>();
  private ruffTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private ruffDiagnostics = new Map<string, any[]>();
  private epoch = 0;
  capabilities: any = {};
  constructor(
    private workspace: Workspace,
    private tools: ToolRegistry,
    private emit: (event: IDEEvent) => void,
    private language: LanguageId = "cpp",
    private kubernetesSchemas = new KubernetesCompletionSchemas(workspace.root),
  ) {}
  async start(): Promise<void> {
    if (this.starting) return this.starting;
    if (this.connection) return;
    const epoch = this.epoch;
    this.starting = this.initialize(epoch).finally(() => {
      this.starting = null;
    });
    return this.starting;
  }
  private async initialize(epoch: number) {
    const spec = await languageSpec(this.language, this.workspace, this.tools);
    const env = { ...(await this.tools.environment()), ...spec.env };
    if (epoch !== this.epoch) throw new Error("Language server was closed");
    const child = spawn(spec.command, spec.args, {
      cwd: this.workspace.root,
      env,
      windowsHide: true,
    });
    this.child = child;
    const folders = [
      {
        uri: pathToFileURL(this.workspace.root).href,
        name: this.workspace.name,
      },
    ];
    const connection = new FramedConnection(
      child.stdout,
      child.stdin,
      "lsp",
      async (method, params) => {
        if (method === "custom/schema/request") {
          const uri = Array.isArray(params) ? params[0] : params;
          return schemaForDocument(this.workspace.root, uri, this.documents.get(documentKey(uri))?.text ?? "");
        }
        if (method === "workspace/configuration")
          return (params?.items ?? []).map((item: any) =>
            item.section
              ? (item.section
                  .split(".")
                  .reduce(
                    (value: any, key: string) => value?.[key],
                    spec.settings,
                  ) ?? null)
              : (spec.settings ?? {}),
          );
        if (method === "workspace/workspaceFolders") return folders;
        return null;
      },
    );
    this.connection = connection;
    child.on("error", (error) => connection.close(error));
    child.on("exit", () => {
      connection.close();
      if (this.connection === connection) this.connection = null;
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (text) =>
      this.emit({
        type: "output",
        channel: "language",
        text: `[${spec.name}] ${text}`,
      }),
    );
    connection.on("notification", (message) => {
      if (epoch !== this.epoch) return;
      if (message.method === "textDocument/publishDiagnostics") {
        const key = documentKey(message.params.uri);
        const open = this.documents.get(key);
        if (open && message.params.version != null && open.version !== message.params.version) return;
        if (typeof message.params.version === "number") this.diagnosticVersions.set(documentKey(message.params.uri),message.params.version);
        else this.diagnosticVersions.delete(documentKey(message.params.uri));
        const diagnostics = message.params.diagnostics ?? [];
        this.diagnostics.set(key, diagnostics);
        const preambleWarning = (d: any) => d.source === "clang" && d.code === "-Wempty-translation-unit" &&
          d.range?.start.line === 0 && d.range.start.character === 0 && d.range.end.line === 0 && d.range.end.character === 0;
        if (open?.languageId === "c" && open.version === message.params.version &&
            this.capabilities.documentSymbolProvider && diagnostics.some(preambleWarning)) {
          // clangd/clangd#2358: an empty preamble can be reported as an empty C source.
          const {uri} = message.params;
          const deliver = (symbols: any) => {
            if (epoch !== this.epoch || this.documents.get(key) !== open || this.diagnostics.get(key) !== diagnostics) return;
            // Functions, variables, structs and enumerations in the parsed file prove it has a declaration.
            const nonempty = Array.isArray(symbols) && symbols.some(s => [10,12,13,23].includes(s.kind) &&
              (s.range || s.location?.uri === uri));
            if (nonempty) this.diagnostics.set(key, diagnostics.filter((d: any) => !preambleWarning(d)));
            this.publish(spec.name,message.params);
          };
          void connection.request("textDocument/documentSymbol",{textDocument:{uri}},1500)
            .then(deliver,() => deliver([]));
          return;
        }
        if (this.language==="yaml" && open && needsDockerContext(fileURLToPath(message.params.uri),open)) {
          void usesDockerDesktop().then(desktop=>{
            if (epoch===this.epoch && this.documents.get(key)===open && this.diagnostics.get(key)===diagnostics)
              this.publish(spec.name,message.params,spec.name,desktop);
          });
        } else this.publish(spec.name, message.params);
        return;
      }
      if (
        message.method === "window/logMessage" ||
        message.method === "window/showMessage"
      )
        this.emit({
          type: "output",
          channel: "language",
          text: `[${spec.name}] ${message.params?.message}\n`,
        });
      this.emit({
        type: "lsp",
        server: spec.name,
        method: message.method,
        params: message.params,
      });
    });
    try {
      const result = await connection.request(
        "initialize",
        {
          processId: process.pid,
          rootUri: folders[0].uri,
          workspaceFolders: folders,
          initializationOptions: spec.initializationOptions,
          capabilities: {
            textDocument: {
              completion: {
                completionItem: {
                  snippetSupport: true,
                  insertReplaceSupport: true,
                  resolveSupport: {
                    properties: [
                      "documentation",
                      "detail",
                      "additionalTextEdits",
                    ],
                  },
                },
              },
              hover: { contentFormat: ["markdown", "plaintext"] },
              definition: { linkSupport: true },
              implementation: { linkSupport:true },
              documentSymbol: { hierarchicalDocumentSymbolSupport: true },
              synchronization: { didSave: true },
              publishDiagnostics: {
                ...(this.language === "cpp" && { codeActionsInline:true }),
                dataSupport: true,
                codeDescriptionSupport: true,
                relatedInformation: true,
              },
              codeAction: {
                dataSupport: true,
                resolveSupport: { properties: ["edit"] },
                codeActionLiteralSupport: {
                  codeActionKind: {
                    valueSet: ["quickfix", "source.organizeImports"],
                  },
                },
              },
            },
            workspace: { configuration: true, workspaceFolders: true },
          },
          clientInfo: { name: "Sreda", version: appVersion },
        },
        120000,
      );
      this.capabilities = result?.capabilities ?? {};
      connection.notify("initialized", {});
      if (this.language === "yaml")
        connection.notify("yaml/registerCustomSchemaRequest", {});
      if (spec.settings)
        connection.notify("workspace/didChangeConfiguration", {
          settings: spec.settings,
        });
      for (const document of this.documents.values()) {
        connection.notify("textDocument/didOpen", { textDocument: document });
        if (this.language === "python") this.scheduleRuff(documentKey(document.uri));
      }
    } catch (error) {
      this.close();
      throw error;
    }
  }
  async request(method: string, params: any) {
    if (method === "completionItem/resolve" && (params.data?.sredaAnsible || params.data?.sredaYamlSchema)) return params;
    if ((this.language === "yaml" || this.language === "helm") && method === "textDocument/completion") {
      const uri = params.textDocument.uri, key = documentKey(uri), doc = this.documents.get(key);
      if (doc && yamlCompletionInComment(doc.text, params.position)) return { items: [], isIncomplete: false };
      const file = fileURLToPath(uri);
      const helm = this.language === "helm";
      const values = doc && !helm ? await helmValuesSchema(this.workspace.root, file) : undefined;
      let schema = doc && yamlSchemaCompletions(file, doc.text, params.position, helm, values);
      if (schema?.lookupCustom) {
        const resources = await this.kubernetesSchemas.get();
        if (doc !== this.documents.get(key)) return [];
        schema = yamlSchemaCompletions(file, doc.text, params.position, helm, values, resources);
      }
      const ansible = doc && this.language === "yaml" ? ansibleCompletions(file, doc.text, params.position) : [];
      if (schema?.exclusive) return { items: schema.items, isIncomplete: false };
      const local = [...ansible, ...(schema?.items ?? [])];
      if (local.length) {
        const native = this.start().then(() => this.connection!.request(method, params)).catch(() => null);
        const result = await Promise.race([native, new Promise<null>(resolve => setTimeout(resolve, 150))]);
        if (doc !== this.documents.get(key)) return [];
        const unique = new Map<string, any>();
        for (const item of [...local, ...(Array.isArray(result) ? result : result?.items ?? [])]) {
          if (!unique.has(item.label)) unique.set(item.label, item);
        }
        return { isIncomplete: result?.isIncomplete ?? false, items: [...unique.values()] };
      }
    }
    await this.start();
    if(method==="textDocument/implementation" && !this.capabilities.implementationProvider)return [];
    if(method==="textDocument/documentSymbol" && !this.capabilities.documentSymbolProvider)return [];
    if (method === "textDocument/codeAction") {
      const uri = params.textDocument.uri;
      const key = documentKey(uri);
      const start = params.range.start.line, end = params.range.end.line;
      const inRange = (item:any) => item.range.start.line <= end && item.range.end.line >= start;
      const onLines = (this.diagnostics.get(key) ?? []).filter(inRange);
      const atCursor = this.language === "cpp" || this.language === "yaml" ? onLines.filter(d =>
        (d.range.end.line !== start || d.range.end.character >= params.range.start.character) &&
        (d.range.start.line !== end || d.range.start.character <= params.range.end.character)) : [];
      const diagnostics = atCursor.length ? atCursor : onLines;
      const document = this.documents.get(key);
      const publishedVersion = this.diagnosticVersions.get(key);
      const stale = this.language === "cpp" && publishedVersion != null && publishedVersion !== document?.version;
      const inline = [];
      const keepIncludes = [];
      const preferredCppFixes = [];
      const invalidArrows = new Set<string>();
      const standardIncludes = new Map<string, NonNullable<ReturnType<typeof cppStandardHeaderFix>>>();
      if (this.language === "cpp" && document && publishedVersion === document.version &&
          (!params.context?.only || params.context.only.some((kind:string) => kind === "quickfix" || !kind))) {
        const lines = document.text.split(/\r?\n/);
        for (const diagnostic of diagnostics) {
          const native = this.inlineFixes(diagnostic);
          const owner = document.languageId === "cpp" && cppOwnerFix(uri,lines,diagnostic);
          if (owner) preferredCppFixes.push(owner);
          if (document.languageId === "cpp") preferredCppFixes.push(...chronoFixes(uri,lines,diagnostic),...optionalVariantFixes(uri,lines,diagnostic));
          const keep = keepUnusedInclude(uri,lines,diagnostic);
          if (keep?.isPreferred) keepIncludes.push(keep);
          else if (keep) inline.push(keep);
          const tidy = tidyFix(uri,lines,diagnostic,document.languageId);
          if (tidy) (tidy.isPreferred ? preferredCppFixes : inline).push(tidy);
          const include = document.languageId === "cpp" && cppStandardHeaderFix(uri,lines,diagnostic);
          if (include) standardIncludes.set(include.sredaPreview.replace(/ \/\/ IWYU pragma: keep$/,""),include);
          const concept = document.languageId === "cpp" && cppConceptFix(uri,lines,diagnostic);
          if (concept) {
            inline.push(concept);
            if (diagnostic.code === "requires_expr_missing_arrow")
              invalidArrows.add(diagnostic.range.start.line + ":" + diagnostic.range.start.character);
          }
          if (native.length) inline.push(...native);
          else {
            const fix = stdioFix(uri,lines,diagnostic) ?? preprocessorFix(uri, lines, diagnostic) ?? cppClassFix(uri, lines, diagnostic) ??
              cppTemplateFix(uri, lines, diagnostic) ?? cppCallFix(uri, lines, diagnostic) ??
              (document.languageId === "cpp" ? cppHeaderFix(uri, lines, diagnostic) ?? cppBindingFix(uri, lines, diagnostic) ??
                cppSpecialMemberFix(uri,lines,diagnostic) ?? cppConstantFix(uri,lines,diagnostic) ?? cppCoroutineFix(uri,lines,diagnostic) ?? cppCastFix(uri,lines,diagnostic) : undefined) ??
              (document.languageId === "c" ? cDeclarationFix(uri,lines,diagnostic) : undefined) ??
              cFlowFix(uri, lines, diagnostic) ?? cArrayFix(uri, lines, diagnostic);
            if (fix) inline.push(fix);
          }
        }
      }
      const context = {
        ...params.context,
        diagnostics: stale ? [] : diagnostics.length
          ? (this.language === "cpp" ? diagnostics.map(({codeActions,...d})=>d) : diagnostics)
          : (params.context?.diagnostics ?? []).filter((d:any) => d.source !== "Ruff"),
      };
      const text = this.documents.get(key)?.text ?? "";
      const local = this.language === "cpp" && document && publishedVersion === document.version &&
          (!params.context?.only || params.context.only.includes("quickfix")) ?
        projectHeaderFixes(this.workspace.root,uri,text,diagnostics) :
        this.language === "yaml" && document && (!params.context?.only || params.context.only.includes("quickfix"))
          ? [...ansibleActions(uri,fileURLToPath(uri),document,start,end),...composeActions(uri,fileURLToPath(uri),document,start,end,
              needsDockerContext(fileURLToPath(uri),document) && await usesDockerDesktop()),
            ...kustomizeActions(uri,fileURLToPath(uri),document,start,end),...workloadActions(uri,fileURLToPath(uri),document,start,end,params.range),
            ...lokiActions(uri,fileURLToPath(uri),document,start,end)] :
        this.language === "shell" && document && publishedVersion === document.version &&
          (!params.context?.only || params.context.only.includes("quickfix")) ?
          [...shellSyntaxActions(uri,text,diagnostics),...shellPortabilityActions(uri,text,diagnostics)] :
        this.language === "java" ? javaQuickFixes(uri,text,context.diagnostics,start,end) :
        this.language === "go" && document && publishedVersion === document.version ? diagnostics.flatMap(d =>
          goCommaFix(uri, d.range.start.line, text.split(/\r?\n/)[d.range.start.line] ?? "", d.message) ?? []) :
        this.language === "python" ? pythonQuickFixes(uri,text,[...context.diagnostics,...(this.ruffDiagnostics.get(key) ?? []).filter(inRange)],start,end,this.tools) : [];
      const native = this.capabilities.codeActionProvider ? this.connection!.request(method,
        { ...params, context }, this.language === "java" ? 120000 : 30000) : [];
      const [extra,server] = await Promise.allSettled([local,native]);
      let actions = [...(extra.status === "fulfilled" ? extra.value ?? [] : []),
        ...(server.status === "fulfilled" ? server.value ?? [] : [])];
      if (this.documents.get(key) === document) {
        const existing = new Set(actions.map((a:any)=>JSON.stringify([a.title,a.edit])));
        for (const fix of inline) {
          const key = JSON.stringify([fix.title,fix.edit]);
          if (!existing.has(key)) { actions.push(fix); existing.add(key); }
        }
      }
      if (this.language === "yaml") {
        if (this.documents.get(key) !== document) return [];
        if (document && (publishedVersion == null || publishedVersion === document.version) &&
            (!params.context?.only || params.context.only.includes("quickfix")))
          actions = yamlSchemaActions(uri,text,diagnostics,actions);
      }
      if (!actions.length && server.status === "rejected") throw server.reason;
      if (!actions.length && extra.status === "rejected") throw extra.reason;
      if (this.language === "cpp" && (stale || this.documents.get(key) !== document)) return [];
      actions.unshift(...keepIncludes);
      actions.unshift(...preferredCppFixes);
      if (standardIncludes.size) {
        // clangd's index may offer the same header under a different title after warm-up.
        for (let i = actions.length - 1; i >= 0; i--) {
          const changes = actions[i].edit?.changes, edits = changes?.[uri];
          if (!changes || Object.keys(changes).length !== 1 || edits?.length !== 1 ||
              actions[i].command || actions[i].edit.documentChanges) continue;
          const { range, newText } = edits[0];
          if (range?.start.line === range?.end.line && range?.start.character === range?.end.character &&
              typeof newText === "string" && standardIncludes.has(newText.trim())) actions.splice(i,1);
        }
        actions.unshift(...standardIncludes.values());
      }
      if (this.language === "cpp" && document && publishedVersion === document.version) {
        const lines = document.text.split(/\r?\n/);
        const tidyDiagnostics = diagnostics.filter(d => d.source === "clang-tidy");
        for (let i = 0; tidyDiagnostics.length && i < actions.length; i++) {
          const action = actions[i];
          const owner = tidyDiagnostics.find(d => this.inlineFixes(d).some(f =>
            f.title === action.title && JSON.stringify(f.edit) === JSON.stringify(action.edit)));
          if (owner) actions[i] = owner.code === "bugprone-unique-ptr-array-mismatch"
            ? completeArrayOwnerAction(uri,lines,owner,action) : completeTidyAction(uri,lines,owner,action);
        }
        // In a compound requirement, noexcept(true) already has its noexcept
        // specifier. Clang's recovery insertion would produce noexcept->(true).
        for (let i = actions.length-1; invalidArrows.size && i >= 0; i--) {
          const edits = actions[i].edit?.changes?.[uri], edit = edits?.[0];
          if (edits?.length === 1 && edit.newText === "->" && !actions[i].command &&
              Object.keys(actions[i].edit.changes).length === 1 && !actions[i].edit.documentChanges &&
              edit.range.start.line === edit.range.end.line && edit.range.start.character === edit.range.end.character &&
              invalidArrows.has(edit.range.start.line + ":" + edit.range.start.character)) actions.splice(i,1);
        }
        for (let i = 0; i < actions.length; i++) actions[i] = spaceConceptPlaceholder(actions[i], uri, lines, diagnostics);
      }
      return this.language === "cpp" ? actions.map((a:any) =>
        typeof a.title === "string" && !a.sredaTitle ? {...a,sredaTitle:{ru:clangFixTitle(a.title),en:a.title}} : a) : actions;
    }
    const providers: Record<string, string> = {
      "textDocument/codeAction": "codeActionProvider",
      "textDocument/signatureHelp": "signatureHelpProvider",
      "textDocument/formatting": "documentFormattingProvider",
    };
    if (providers[method] && !this.capabilities[providers[method]])
      return method === "textDocument/signatureHelp" ? null : [];
    if (
      method === "completionItem/resolve" &&
      !this.capabilities.completionProvider?.resolveProvider
    )
      return params;
    if (
      method === "codeAction/resolve" &&
      !this.capabilities.codeActionProvider?.resolveProvider
    )
      return params;
    return this.connection!.request(
      method,
      params,
      this.language === "java" ? 120000 : 30000,
    );
  }
  private inlineFixes(diagnostic: any): any[] {
    return Array.isArray(diagnostic.codeActions) ? diagnostic.codeActions.filter((a:any) =>
      typeof a?.title === "string" && a.title.trim() && a.edit && !a.disabled && (!a.kind || a.kind === "quickfix")) : [];
  }
  private publish(server: string, params: any, origin = server, desktop=false) {
    const key = documentKey(params.uri), file = fileURLToPath(params.uri);
    const nativeVersion = this.diagnosticVersions.get(key);
    const open = this.documents.get(key);
    const native = open && nativeVersion != null && nativeVersion !== open.version
      ? [] : this.diagnostics.get(key) ?? [];
    const raw = [...native, ...(this.ruffDiagnostics.get(key) ?? [])];
    const fields = this.language === "yaml" ? schemaReferences(file,this.documents.get(key)?.text ?? "",raw) : undefined;
    const diagnostics = raw.map(item => {
      const {codeActions, ...marker} = item;
      return {
        ...marker, source: marker.source || server, documentLanguage: open?.languageId,
        reference: fields?.get(item) ?? diagnosticReference(item.source || server, item.code, item.message, file),
        nativeFixes: this.language === "cpp" ? [...new Set(this.inlineFixes(item).map(f=>f.title))] : undefined,
        relatedNotes: item.relatedInformation?.map((info:any) => item.source==="clang" ? clangCandidateNote(info) : info.message).filter((message:unknown) => typeof message === "string" && message.length),
        relatedLocations: diagnosticLocations(this.workspace.root,item.relatedInformation),
        sourceDocumentation: nativeDiagnosticUrl(item.codeDescription?.href),
      };
    });
    if (this.language === "yaml" && open && (params.version == null || params.version === open.version))
      diagnostics.push(...ansibleMarkers(file,open),...composeMarkers(file,open,desktop),...workloadMarkers(file,open),
        ...kustomizeMarkers(file,open),...lokiMarkers(file,open));
    this.emit({type:"lsp",server:origin,method:"textDocument/publishDiagnostics",params:{...params, diagnostics}});
  }
  private scheduleRuff(key: string) {
    clearTimeout(this.ruffTimers.get(key));
    this.ruffTimers.delete(key);
    this.ruffDiagnostics.delete(key);
    const document = this.documents.get(key);
    if (!document) return;
    const epoch = this.epoch;
    const timer = setTimeout(async () => {
      this.ruffTimers.delete(key);
      let issues: any[] = [], failure: unknown;
      try { issues = await checkRuff(document.uri, document.text, this.tools); }
      catch (error) { failure = error; }
      if (epoch !== this.epoch || this.documents.get(key) !== document) return;
      this.ruffDiagnostics.set(key, ruffDiagnostics(document.text,issues));
      this.publish("Pyright", {uri:document.uri, version:document.version,
        ...(failure ? {analysisError: String(failure)} : {})}, "Ruff");
    }, 300);
    this.ruffTimers.set(key,timer);
  }
  async notify(method: string, params: any) {
    if (method === "textDocument/didSave" && (this.language === "yaml" || this.language === "helm")) this.kubernetesSchemas.invalidate();
    if (method === "textDocument/didSave" && !this.connection) return;
    await this.start().catch(error => {
      if (this.language !== "helm" || error?.message !== "TOOL_MISSING:helm_ls") throw error;
      if (method === "textDocument/didOpen")
        this.emit({ type: "output", channel: "language", text: "[Helm] TOOL_MISSING:helm_ls\n" });
    });
    const key = documentKey(params.textDocument.uri);
    if (method === "textDocument/didOpen")
      this.documents.set(key, params.textDocument);
    if (method === "textDocument/didChange") {
      const document = this.documents.get(key);
      if (document)
        this.documents.set(key, {
          ...document,
          version: params.textDocument.version,
          text: params.contentChanges[0].text,
        });
    }
    if (method === "textDocument/didClose") {
      this.documents.delete(key);
      this.diagnostics.delete(key);
      this.diagnosticVersions.delete(key);
    }
    this.connection?.notify(method, params);
    if (this.language === "python" && method !== "textDocument/didSave") this.scheduleRuff(key);
  }
  close() {
    ++this.epoch;
    this.ruffTimers.forEach(clearTimeout);
    this.ruffTimers.clear();
    this.ruffDiagnostics.clear();
    this.diagnostics.clear();
    this.diagnosticVersions.clear();
    this.connection?.close();
    this.child?.kill();
    this.connection = null;
    this.child = null;
  }
  async reloadOpenDocuments() {
    const epoch = this.epoch;
    if (this.starting) await this.starting;
    if (this.epoch !== epoch) return;
    this.close();
    if (this.documents.size) await this.start();
  }
}

export class LanguageManager {
  private readonly kubernetesSchemas: KubernetesCompletionSchemas;
  private sessions = new Map<LanguageId, LanguageService | LocalDiagnosticSession>();
  private documentUris = new Map<string, string>();
  private documentLanguages = new Map<string, LanguageId>();
  private notifications = new Map<string, Promise<void>>();
  private protocolUri(uri: string) {
    let file = fileURLToPath(uri);
    if (process.platform === "win32")
      file = file.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
    return pathToFileURL(file).href;
  }
  private uriKey(uri: string) {
    const file = fileURLToPath(uri);
    return process.platform === "win32" ? file.toLowerCase() : file;
  }
  constructor(
    private workspace: Workspace,
    private tools: ToolRegistry,
    private emit: (event: IDEEvent) => void,
  ) {
    this.kubernetesSchemas = new KubernetesCompletionSchemas(workspace.root);
  }
  session(language: LanguageId) {
    const key = language === "c" ? "cpp" : language;
    let session = this.sessions.get(key);
    if (!session) {
      session = key === "jenkins" ? new JenkinsSession(this.emit) : key === "logstash" ?
        new LocalDiagnosticSession(logstashSource,logstashIssues,this.emit,logstashCompletions) :
        key === "alloy" ? new LocalDiagnosticSession(alloySource,alloyIssues,this.emit) :
        new LanguageService(this.workspace, this.tools, this.emit, key, this.kubernetesSchemas);
      this.sessions.set(key, session);
    }
    return session;
  }
  private forUri(uri: string) {
    const language =
      uri &&
      (this.documentLanguages.get(this.uriKey(uri)) ??
        fileLanguage(fileURLToPath(uri)));
    if (!language) throw new Error("Unsupported file language");
    return this.session(language);
  }
  async request(method: string, params: any) {
    const documentUri = params.textDocument?.uri ?? params.uri;
    if (documentUri) await this.notifications.get(this.uriKey(documentUri));
    if (params.textDocument?.uri)
      params = {
        ...params,
        textDocument: {
          ...params.textDocument,
          uri:
            this.documentUris.get(this.uriKey(params.textDocument.uri)) ??
            params.textDocument.uri,
        },
      };
    return this.forUri(params.textDocument?.uri ?? params.uri).request(
      method,
      method.endsWith("/resolve") ? params.item : params,
    );
  }
  notify(method: string, params: any): Promise<void> {
    const key = this.uriKey(params.textDocument.uri);
    const previous = this.notifications.get(key) ?? Promise.resolve();
    // Identification and server startup are asynchronous. Preserve didOpen ->
    // didChange ordering even when the user types before initialization ends.
    const pending = previous
      .catch(() => {})
      .then(() => this.notifyOrdered(method, params));
    this.notifications.set(key, pending);
    return pending.finally(() => {
      if (this.notifications.get(key) === pending)
        this.notifications.delete(key);
    });
  }
  private async notifyOrdered(method: string, params: any) {
    params = {
      ...params,
      textDocument: {
        ...params.textDocument,
        uri: this.protocolUri(params.textDocument.uri),
      },
    };
    const key = this.uriKey(params.textDocument.uri);
    if (method === "textDocument/didOpen") {
      const language = await identifyLanguage(
        this.workspace.root,
        fileURLToPath(params.textDocument.uri),
        params.textDocument.text,
      );
      if (language) {
        this.documentLanguages.set(key, language);
        params.textDocument.languageId =
          language === "shell" ? "shellscript" : language;
      }
    }
    if (method === "textDocument/didOpen")
      this.documentUris.set(key, params.textDocument.uri);
    else
      params = {
        ...params,
        textDocument: {
          ...params.textDocument,
          uri: this.documentUris.get(key) ?? params.textDocument.uri,
        },
      };
    const session = this.forUri(params.textDocument.uri);
    if (method === "textDocument/didClose") {
      this.documentUris.delete(key);
      this.documentLanguages.delete(key);
    }
    return session.notify(method, params);
  }
  async refreshCompilationDatabase() {
    try {
      await prepareAnalysisDatabase(this.workspace,async ()=>{
        const session = this.sessions.get("cpp");
        if (session instanceof LanguageService) await session.reloadOpenDocuments();
      });
    } catch (error) {
      this.emit({type:"output",channel:"language",text:String(error)+"\n"});
    }
  }
  reloadClangTidy() {
    const session = this.sessions.get("cpp");
    if (session instanceof LanguageService) {
      void session.reloadOpenDocuments().catch(error => this.emit({
        type:"output",channel:"language",text:String(error) + "\n",
      }));
    }
  }
  restart() {
    // Only external servers depend on the configured tool paths.
    this.sessions.forEach((session) => {
      if (session instanceof LanguageService) session.close();
    });
  }
  close() {
    this.sessions.forEach((session) => session.close());
    this.sessions.clear();
    this.documentUris.clear();
    this.documentLanguages.clear();
    this.notifications.clear();
  }
}
