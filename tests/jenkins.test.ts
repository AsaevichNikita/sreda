import assert from "node:assert/strict";
import test from "node:test";
import { jenkinsIssues } from "../src/main/jenkins";
import { documentLanguage } from "../src/shared/languages";

test("Jenkins identity follows file and content in any project", () => {
  assert.equal(
    documentLanguage("project/Jenkinsfile.pr", "node {}"),
    "jenkins",
  );
  assert.equal(
    documentLanguage("project/publish.groovy", "pipeline { agent any }"),
    "jenkins",
  );
  assert.equal(
    documentLanguage("build.gradle", "plugins { id 'java' }"),
    undefined,
  );
});

test("Scripted pipelines, plug-in calls and quoted examples stay opaque", async () => {
  for (const text of [
    "node { stage('Deploy') { sh 'release' } }",
    "// pipeline { stages {} }\nprintln 'pipeline { stages {} }'",
    "pipeline { agent any; stages { stage('A') { steps { myPlugin { stages {} }; script { def name = 'stages {}' } } } } }",
    "pipeline { agent any; stages { stage('A') { post { customCondition { echo 'hello' } }; steps { echo 'ok' } } } }",
    "pipeline { agent any; stages {",
  ])
    assert.deepEqual(await jenkinsIssues(text), [], text);
});

test("Groovy UTF-16 offsets, CRLF and trailing comments survive the steps edit", async () => {
  const line = "pipeline { agent any; stages { stage('🚀') { echo '👋'";
  const src = line + " // hello\r\n} } }";
  const [issue] = await jenkinsIssues(src);
  assert.equal(issue.code, "ModelParser.UnknownStageSection");
  assert.equal(issue.range.start.character, line.indexOf("echo"));
  assert(issue.fix);
  let fixed = src;
  for (const edit of [...issue.fix.edits].reverse())
    fixed =
      fixed.slice(0, edit.range.start.character) +
      edit.newText +
      fixed.slice(edit.range.end.character);
  assert.match(fixed, /steps \{ echo '👋' \} \/\/ hello\r\n/);
  assert.deepEqual(await jenkinsIssues(fixed), []);
});

test("Fixes preserve comments and decline ambiguous moves", async () => {
  const source = (inside: string) =>
    "pipeline { agent any; stages { stage('A') { " + inside + " } } }";
  const mixed = await jenkinsIssues(
    source("echo 'a'; when { branch 'main' }; sh 'build'"),
  );
  assert(mixed.length > 0 && mixed.every((d) => !d.fix));
  const [empty] = await jenkinsIssues(
    source("steps { echo 'x' }; when { /* decision pending */ }"),
  );
  assert.equal(empty.code, "ModelValidatorImpl.EmptyWhen");
  assert.equal(empty.fix, undefined);
});
