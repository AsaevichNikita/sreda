import { monaco } from "./monaco";
import { infrastructureProfile } from "../shared/infrastructure";
import { inGroovyLiteralOrComment } from "./editor-vocabulary";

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
        if (profile !== "jenkins" || inGroovyLiteralOrComment(content, model.getOffsetAt(position)))
          return { suggestions: [] };
        const word = model.getWordUntilPosition(position);
        const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        if (/^\s*agent\s+\w*$/.test(before)) {
          const names = [["any", "any"], ["none", "none"], ["label", "label '${1:linux}'"],
            ["docker", "docker {\n\timage '${1:alpine}'\n}"], ["dockerfile", "dockerfile true"]];
          return {
            suggestions: names.map(([label, insertText]) => ({
              label, insertText, detail: "Jenkins · agent", kind: monaco.languages.CompletionItemKind.Value,
              range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber,
                position.column + /^\w*/.exec(model.getLineContent(position.lineNumber).slice(position.column - 1))![0].length),
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            })),
          };
        }
        return {
          suggestions: snippets[profile].map((item) => ({
            label: item.label,
            detail: item.description,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: item.body,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range: new monaco.Range(
              position.lineNumber,
              word.startColumn,
              position.lineNumber,
              word.endColumn,
            ),
          })),
        };
      },
    });
}
