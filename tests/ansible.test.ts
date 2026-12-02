import test from "node:test";
import assert from "node:assert/strict";
import {
  ansibleCompletions,
  ansibleMarkers,
  ansibleActions,
} from "../src/main/ansible-arguments";

const file = "/workspace/java/src/main/resources/rollout.yaml";
const wrap = (task: string) =>
  "- hosts: localhost\n  tasks:\n    - " + task + "\n";
test("Ansible task arguments respect defaults, templates and explicit collection context", () => {
  for (const text of [
    "- hosts: localhost\n  module_defaults:\n    ansible.builtin.copy:\n      dest: /tmp/report\n  tasks:\n    - ansible.builtin.copy:\n        content: sample\n",
    wrap(
      'ansible.builtin.apt:\n        update_cache: "{{ refresh | default(omit) }}"',
    ),
    "- hosts: localhost\n  collections: [local.tools]\n  tasks:\n    - apt:\n        update_cache: maybe\n",
    "- hosts: localhost\n  vars:\n    apt:\n      update_cache: maybe\n",
    wrap(
      "ansible.builtin.copy:\n        src: sample\n      args:\n        dest: /tmp/report",
    ),
    "apiVersion: v1\nkind: ConfigMap\ndata:\n  update_cache: maybe\n",
  ])
    assert.deepEqual(ansibleMarkers(file, { text }), []);
  const text = wrap(
    "block:\n        - ansible.builtin.apt:\n            update_cache: maybe",
  );
  assert.deepEqual(
    ansibleMarkers(file, { text }).map((d) => d.code),
    ["apt/bool/update_cache"],
  );
});
test("completion uses the specific Ansible module, and a repair only replaces the invalid scalar", () => {
  const text = wrap("ansible.builtin.apt:\n        update_c");
  const items = ansibleCompletions(file, text, { line: 3, character: 16 });
  assert.ok(items.some((i) => i.label === "update_cache"));
  assert.ok(!items.some((i) => i.label === "status_code"));
  const src = wrap("ansible.builtin.apt:\n        state: 'presnt' # keep");
  const actions = ansibleActions("file://" + file, file, { text: src }, 3, 3);
  const pick = actions.find((a) => a.isPreferred)!;
  assert.equal(pick.sredaPreview, "'present'");
  const edit = pick.edit.changes["file://" + file][0],
    line = src.split("\n")[3];
  assert.equal(
    line.slice(0, edit.range.start.character) +
      edit.newText +
      line.slice(edit.range.end.character),
    "        state: 'present' # keep",
  );
});

test("nested list fields complete in place and same-line mount repairs show their positions",()=>{
  const completion=wrap("community.docker.docker_container:\n        name: edge\n        mounts:\n          - tar");
  const items=ansibleCompletions(file,completion,{line:5,character:15});
  const target=items.find(item=>item.label==="target");
  assert.equal(target?.textEdit.newText,"target: ");
  assert.ok(target?.documentation.endsWith("#parameter-mounts/target"));
  assert.ok(!items.some(item=>item.label==="restart_policy"));

  const text=wrap("community.docker.docker_container:\n        name: edge\n"+
    "        mounts: [{target: /first, type: bindx}, {target: /second, type: tmpfsx}]");
  const row=text.split("\n")[4];
  const character=row.indexOf("tmpfsx");
  const uri="file://"+file;
  const repairs=ansibleActions(uri,file,{text},4,4);
  assert.equal(repairs.filter(repair=>repair.isPreferred).length,2);
  const repair=repairs.find(item=>item.title==="Set type = tmpfs · 5:"+(character+1));
  assert.equal(repair?.sredaPreview,"tmpfs");
  assert.equal(repair?.edit.changes[uri][0].range.start.character,character);

  const templated=wrap('community.docker.docker_container:\n        name: edge\n'+
    '        mounts: ["{{ common_mount }}", {target: /second, type: bind, source: /srv/second}]');
  assert.deepEqual(ansibleMarkers(file,{text:templated}),[]);
});

test("container checks accept variable arguments and keep inline comments outside repairs",()=>{
  const template=wrap('community.docker.docker_container:\n        name: edge\n'+
    '        mounts: [{target: /app, type: bind, source: "{{ app_dir }}"}]\n'+
    '        env: {FEATURE: "{{ enabled | string }}", SWITCH: "off"}\n'+
    '        volumes: ["C:\\\\Users\\\\demo:/host:ro"]\n'+
    '        healthcheck: {timeout: 1m30s}');
  assert.deepEqual(ansibleMarkers(file,{text:template}),[]);
  const source=wrap("community.docker.docker_container:\n        name: edge\n"+
    "        env:\n          SWITCH: off # Keep this flag");
  const uri="file://"+file,[action]=ansibleActions(uri,file,{text:source},5,5);
  const [{range,newText}]=action.edit.changes[uri];
  const line=source.split("\n")[5];
  assert.equal(line.slice(0,range.start.character)+newText+line.slice(range.end.character),
    '          SWITCH: "off" # Keep this flag');
});
