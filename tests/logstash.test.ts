import assert from "node:assert/strict";
import test from "node:test";
import {documentLanguage} from "../src/shared/languages";
import {logstashCompletions, logstashIssues} from "../src/main/logstash";

test("Logstash completion follows the current section and plugin", () => {
  const complete = (before: string, after = "") => {
    const lines = before.split("\n");
    return logstashCompletions(before + after, { line: lines.length - 1, character: lines.at(-1)!.length });
  };
  assert.equal(complete("input {\n  be")[0]?.label, "beats");
  assert.ok(!complete("output {\n  be").some(item => item.label === "beats"));
  assert.equal(complete("input {\n  beats {\n    po")[0]?.textEdit.newText, "port => ");
  assert.equal(complete("input {\n  beats {\n    po", "rt => 5044")[0]?.textEdit.newText, "port");
  assert.equal(complete("input {\n  beats {\n    ssl_enabled => tr")[0]?.textEdit.newText, "true");
  assert.deepEqual(complete("input {\n  proprietary {\n    po"), []);
});

test("Logstash pipeline recognition follows the file, not the workspace language",()=>{
  const source="input { stdin {} }\noutput { stdout {} }\n";
  assert.equal(documentLanguage("mixed-project/ingest.conf",source),"logstash");
  assert.equal(documentLanguage("mixed-project/logstash/pipeline/ingest.conf",""),"logstash");
  assert.equal(documentLanguage("mixed-project/nginx.conf","server { listen 80; }"),undefined);
});

test("nested field references, regex literals, multiline strings and variable values remain valid",()=>{
  const source=[
    "input { tcp { port => '\${PORT}' codec => json {} } }",
    "filter {",
    "  if !([@metadata][event/type] in ['skip', 'ignore']) and [url/path] =~ /https?:\\/\\// {",
    "    mutate { add_field => { 'context' => 'a # literal",
    "newline with }, and =>' } }",
    "  } else { mutate { add_tag => ['fallback'] } } # end condition",
    "}",
    "output { custom_output { custom_setting => true } }",
  ].join("\r\n");
  assert.deepEqual(logstashIssues(source),[]);
});

test("an unknown standard setting warns at its name and a fix preserves nearby data",()=>{
  const source="input { stdin { enable_metricx => false } }\n";
  const [issue]=logstashIssues(source);
  assert.equal(issue.code,"unknown/input/stdin/enable_metricx");
  assert.equal(issue.severity,2);
  const [edit]=issue.fix!.edits;
  const fixed=source.slice(0,edit.range.start.character)+edit.newText+source.slice(edit.range.end.character);
  assert.equal(fixed,"input { stdin { enable_metric => false } }\n");
  assert.deepEqual(logstashIssues(fixed),[]);
});
