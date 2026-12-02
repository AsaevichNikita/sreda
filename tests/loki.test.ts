import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {lokiActions, lokiIssues} from "../src/main/loki-diagnostics";
import {lokiOptions} from "../src/shared/loki-help";
import {lokiExample, lokiFixture} from "../scripts/diagnostics/loki-fixtures";

test("Loki configuration recognition uses the filename or the contents", () => {
  const text = "auth_enabled: flase # keep this comment\n";
  assert.equal(lokiIssues("loki-config.yaml", text)[0]?.replacement, "false");
  assert.deepEqual(lokiIssues("generic.yaml", text), []);
  assert.equal(lokiIssues("service.yaml", text + "schema_config: {}\n")[0]?.code, "auth_enabled");
  assert.deepEqual(lokiIssues("loki-config.yaml", "apiVersion: v1\nkind: Pod\n" + text), []);
});

test("Loki preserves compatible spellings, aliases, environment variables and comments", () => {
  const text = [
    'auth_enabled: ${LOKI_AUTH:-false}',
    'server:',
    '  http_listen_port: &port "3100"',
    '  grpc_listen_port: *port',
    '  http_server_read_timeout: "5sec" # keep this comment',
    '  http_server_idle_timeout: 1m30s',
    '  http_server_write_timeout: "0"',
    '  register_instrumentation: on',
    '',
  ].join("\n");
  assert.deepEqual(lokiIssues("loki.yml", text).map(item => [item.code, item.replacement]),
    [["server.http_listen_port", undefined], ["server.http_server_read_timeout", '"5s"']]);
  const {edits, textDocument} = lokiActions("file:///loki.yml", "loki.yml", {text, version:2}, 4, 4)[0].edit.documentChanges[0];
  assert.equal(textDocument.version, 2);
  assert.equal(edits[0].newText, '"5s"');
  assert.equal(text.split("\n")[edits[0].range.start.line].slice(edits[0].range.end.character), " # keep this comment");
});

test("Every native Loki fixture has a matching diagnostic and an exact replacement", () => {
  const source = fs.readFileSync(lokiExample, "utf8");
  for (const option of lokiOptions.values()) {
    const before = lokiFixture(source, [option], new Set([option.path]));
    const after = lokiFixture(source, [option], new Set());
    const [issue, ...additional] = lokiIssues("logging-service.yaml", before);
    assert.deepEqual(additional, [], option.path);
    assert.equal(issue?.code, option.path, option.path);
    assert.equal(issue?.replacement, option.good, option.path);
    assert.deepEqual(lokiIssues("logging-service.yaml", after), [], option.path);
  }
});
