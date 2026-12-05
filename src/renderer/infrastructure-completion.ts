import { monaco } from "./monaco";
import { infrastructureProfile } from "../shared/infrastructure";
import { jenkinsCompletionScope } from "./editor-vocabulary";

const allowed: Record<string, string[]> = {
  pipeline: ["agent", "environment", "post", "stages"],
  stage: ["agent", "environment", "post", "stages", "steps"],
  stages: ["stage"],
  parallel: ["stage"],
  matrix: ["stages"],
  steps: ["sh", "withCredentials"],
  root: ["pipeline", "stage", "sh", "withCredentials"],
  scripted: ["stage", "sh", "withCredentials"],
};

const snippets: Record<
  string,
  { label: string; body: string; description: string }[]
> = {
  jenkins: [
    {label:"stages", body:"stages {\n\t${1}\n}", description:"Pipeline stages"},
    {
      label: "pipeline",
      body: "pipeline {\n\tagent any\n\tstages {\n\t\tstage('${1:Build}') {\n\t\t\tsteps {\n\t\t\t\t${2:echo 'Build'}\n\t\t\t}\n\t\t}\n\t}\n}",
      description: "Declarative Jenkins Pipeline",
    },
    {
      label: "stage",
      body: "stage('${1:Build}') {\n\tsteps {\n\t\t${2:echo 'Build'}\n\t}\n}",
      description: "Pipeline stage",
    },
    { label: "steps", body: "steps {\n\t${1}\n}", description: "Stage steps" },
    {
      label: "agent",
      body: "agent ${1:any}",
      description: "Choose the execution agent",
    },
    {
      label: "environment",
      body: "environment {\n\t${1:NAME} = '${2:value}'\n}",
      description: "Environment variables",
    },
    {
      label: "post",
      body: "post {\n\talways {\n\t\t${1:echo 'Finished'}\n\t}\n}",
      description: "Post-build actions",
    },
    {
      label: "sh",
      body: "sh '${1:command}'",
      description: "Run a shell command on the agent",
    },
    {
      label: "withCredentials",
      body: "withCredentials([string(credentialsId: '${1:credential-id}', variable: '${2:TOKEN}')]) {\n\t${3}\n}",
      description: "Bind an existing Jenkins credential",
    },
  ],
};
export function registerInfrastructureCompletion() {
  for (const language of ["groovy", "jenkins", "plaintext"])
    monaco.languages.registerCompletionItemProvider(language, {
      provideCompletionItems(model, position) {
        const content = model.getValue();
        const profile = infrastructureProfile(model.uri.fsPath, content);
        if (profile !== "jenkins") return { suggestions: [] };
        const scope = jenkinsCompletionScope(content, model.getOffsetAt(position));
        if (!scope || !Object.hasOwn(allowed, scope)) return { suggestions: [] };
        const word = model.getWordUntilPosition(position);
        const line = model.getLineContent(position.lineNumber), before = line.slice(0, position.column - 1);
        const suffix = /^\w*/.exec(line.slice(position.column - 1))![0];
        const end = position.column + suffix.length;
        const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, end);
        if (allowed[scope].includes("agent") && /^\s*agent\s+\w*$/.test(before)) {
          const names = [["any", "any"], ["none", "none"], ["label", "label '${1:linux}'"],
            ["docker", "docker {\n\timage '${1:alpine}'\n}"], ["dockerfile", "dockerfile true"]];
          return {
            suggestions: names.map(([label, insertText]) => ({
              label, insertText, detail: "Jenkins · agent", kind: monaco.languages.CompletionItemKind.Value,
              range,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            })),
          };
        }
        return {
          suggestions: snippets[profile].filter(item => allowed[scope].includes(item.label)).map((item) => ({
            label: item.label,
            detail: item.description,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: line.slice(end - 1).trim() ? item.label : item.body,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      },
    });
}
