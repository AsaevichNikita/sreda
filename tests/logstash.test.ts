import assert from "node:assert/strict";
import test from "node:test";
import {documentLanguage} from "../src/shared/languages";
import {logstashIssues} from "../src/main/logstash";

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
