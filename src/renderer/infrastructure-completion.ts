import { monaco } from "./monaco";
import { infrastructureProfile } from "../shared/infrastructure";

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
  logstash: [
    {
      label: "input",
      body: "input {\n\t${1:beats { port => 5044 }}\n}",
      description: "Logstash inputs",
    },
    {
      label: "filter",
      body: "filter {\n\t${1}\n}",
      description: "Logstash filters",
    },
    {
      label: "output",
      body: "output {\n\t${1:stdout { codec => rubydebug }}\n}",
      description: "Logstash outputs",
    },
    {
      label: "grok",
      body: 'grok {\n\tmatch => { "message" => "${1:%{COMBINEDAPACHELOG}}" }\n}',
      description: "Extract fields with a grok pattern",
    },
    {
      label: "mutate",
      body: 'mutate {\n\tadd_field => { "${1:name}" => "${2:value}" }\n}',
      description: "Transform event fields",
    },
    {
      label: "elasticsearch",
      body: 'elasticsearch {\n\thosts => ["${1:http://elasticsearch:9200}"]\n\tindex => "${2:logs}-%{+YYYY.MM.dd}"\n}',
      description: "Elasticsearch output",
    },
  ],
};
export function registerInfrastructureCompletion() {
  for (const language of ["groovy", "jenkins", "logstash", "plaintext"])
    monaco.languages.registerCompletionItemProvider(language, {
      provideCompletionItems(model, position) {
        const profile = infrastructureProfile(
          model.uri.fsPath,
          model.getValue(),
        );
        const word = model.getWordUntilPosition(position);
        return {
          suggestions: (snippets[profile ?? ""] ?? []).map((item) => ({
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
