import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import catalog from "../../resources/diagnostics/clang.json" with {type:"json"};
import { stdSourceSuite, stdHeaderSuite } from "./cpp-standard-header-fixtures";

const digest = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const receipt = async (name:string) => JSON.parse(await fs.readFile(".sreda/diagnostic-audit/"+name+".json","utf8"));
for (const suite of [stdSourceSuite,stdHeaderSuite]) {
  const [native, ui] = await Promise.all([receipt(suite.name),receipt(suite.name + "-ui")]);
  assert.equal(native.revision,catalog.version);
  assert.ok(native.version.includes(catalog.version) && ui.version);
  for (const file of suite.inputs) {
    assert.equal(native.inputs[file],digest(await fs.readFile(file)),file);
    assert.equal(ui.inputs[file],native.inputs[file],file);
  }
  for (const sample of suite.examples) {
    const checked = native.verified[sample.id], saved = ui.revisions[sample.id];
    assert.equal(checked.before,digest(sample.bad),sample.id);
    assert.equal(saved.before,checked.before);
    assert.equal(checked.after,digest(sample.good));
    assert.equal(checked.applied,checked.after);
    assert.equal(saved.after,checked.applied);
    assert.equal(checked.code,sample.code);
    assert.equal(checked.url,catalog.entries[sample.code as keyof typeof catalog.entries].url);
    assert.equal(checked.documentation,sample.documentation);
    assert.equal(checked.runtime,0);
    assert.equal(checked.line,saved.line);
    assert.equal(checked.line,sample.bad.split("\n").findIndex(line => line.trim() === sample.before) + 1);
    assert.ok(ui.keyboard.includes(sample.id) && ui.checked.includes(sample.id));
    assert.ok(saved.afterVersion > saved.beforeVersion && saved.afterSequence > saved.beforeSequence);
    if (sample.client) {
      assert.equal(checked.client,digest(sample.client));
      assert.equal(saved.client,checked.client);
    }
  }
  console.log(suite.name,ui.version,suite.examples.length);
}
