import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { schemaFile } from "../src/main/infrastructure";
import { yamlSchemaActions } from "../src/main/yaml-enum-actions";
import { codeActionRange } from "../src/shared/code-action-range";

function range(line: number, start: number, end: number) {
  return { start: { line, character: start }, end: { line, character: end } };
}

test("Alt+Enter uses the closest diagnostic when the caret is just outside it", () => {
  const first = range(2, 3, 6), second = range(2, 15, 19), otherLine = range(3, 1, 3);
  assert.deepEqual(codeActionRange(range(2, 6, 6), [first, second, otherLine]), first);
  assert.deepEqual(codeActionRange(range(2, 23, 23), [first, second, otherLine]), second);
  assert.deepEqual(codeActionRange(range(2, 5, 5), [first, second]), range(2, 5, 5));
  assert.deepEqual(codeActionRange(range(2, 0, 2), [first, second]), range(2, 0, 2));
  assert.deepEqual(codeActionRange(range(2, 23, 23), [otherLine]), range(2, 23, 23));
});

test("Compose supplies enum actions when the YAML server supplies only the diagnostic", () => {
  const uri = pathToFileURL(path.resolve("compose.yaml")).href;
  const text = "services:\n  web:\n    image: nginx\n    cgroup: 'privat' # retain\n";
  const target = range(3, 12, 20);
  const diagnostic = {message: "Value is not accepted.", range:target,
    data:{schemaUri:[pathToFileURL(schemaFile("compose")).href], values:["host", "private"]}};
  const options = yamlSchemaActions(uri, text, [diagnostic], []);
  assert.deepEqual(options.map(option=>[option.sredaPreview,option.isPreferred]), [["'host'",false],["'private'",true]]);
  assert.deepEqual(options[1].edit.changes[uri], [{range:target,newText:"'private'"}]);
  const editorAction = {title:"private",kind:"quickfix",edit:{changes:{[uri]:[{range:target,newText:"private"}]}}};
  assert.deepEqual(yamlSchemaActions(uri, text, [diagnostic], [editorAction]), options);
  assert.deepEqual(yamlSchemaActions(uri, text, [{...diagnostic,data:{...diagnostic.data,schemaUri:["file:///other.json"]}}], []), []);
});

test("Kubernetes scalar fixes preserve the value and respect range and port constraints", () => {
  const uri = pathToFileURL(path.resolve("deployment.yaml")).href;
  const prefix = "apiVersion: v1\nkind: Pod\nmetadata: {name: demo}\nspec:\n  containers:\n    - name: web\n      image: nginx\n";
  const check = (body: string, value: string, type: string) => {
    const text = prefix + body;
    const row = text.split("\n").findIndex(line=>line.endsWith(value + " # keep"));
    const start = text.split("\n")[row].indexOf(value);
    const diagnostic = {message:`Incorrect type. Expected "${type}".`, range:range(row,start,start+value.length),
      data:{schemaUri:[pathToFileURL(schemaFile("kubernetes")).href]}};
    return yamlSchemaActions(uri,text,[diagnostic],[]).map(action=>action.edit.changes[uri][0].newText);
  };
  for (const value of ['"8080"', '"08080"', '"65536"', '"0"', '"http"', '&shared "8080"'])
    assert.deepEqual(check(`      ports:\n        - containerPort: ${value} # keep\n`,value,"integer"),
      value === '"8080"' ? ["8080"] : []);
  assert.deepEqual(check("      env:\n        - name: ENABLED\n          value: false # keep\n","false","string"),['"false"']);
  assert.deepEqual(check("      stdin: 'true' # keep\n","'true'","boolean"),["true"]);
});
