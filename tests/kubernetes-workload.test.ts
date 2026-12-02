import assert from "node:assert/strict";
import test from "node:test";
import {parseAllDocuments} from "yaml";
import cases from "../scripts/diagnostics/kubernetes-workload-cases.json";
import {workloadActions,workloadMarkers} from "../src/main/kubernetes-workload";

const file = "java-project/local.yaml", uri = "file:///java-project/local.yaml";
const markers = (text:string) => workloadMarkers(file,{text});
const example = (id:string) => cases.find(c=>c.id===id)!;

test("each manifest edit preserves unrelated documents, comments and CRLF",()=>{
  for (const entry of cases) {
    const doc = {text:entry.before}, findings = workloadMarkers(file,doc);
    assert.deepEqual(findings.map(d=>d.code),[entry.code],entry.id);
    const {range} = findings[0];
    const action = workloadActions(uri,file,doc,range.start.line,range.end.line,range).find(a=>a.sredaTitle.ru===entry.choice);
    assert.ok(action,entry.id);
    const [edit] = action.edit.changes[uri];
    const lines = doc.text.split("\n");
    const offset = (p:{line:number;character:number})=>lines.slice(0,p.line).reduce((n,line)=>n+line.length+1,0)+p.character;
    const fixed = doc.text.slice(0,offset(edit.range.start)) + edit.newText + doc.text.slice(offset(edit.range.end));
    assert.equal(fixed,entry.after,entry.id);
    assert.ok(parseAllDocuments(fixed).every(d=>!d.errors.length),entry.id);
    assert.deepEqual(markers(fixed),[],entry.id);
  }
});

test("Kubernetes constraints respect the API group, resource, sibling fields and YAML aliases",()=>{
  const restart = example("restart").before;
  const internal = example("internal-service").before;
  const valid = [
    restart.replace("apps/v1","custom.example/v1"),
    restart.replace("kind: Deployment","kind: BatchWork"),
    internal.replace("  ports:","  type: NodePort\r\n  ports:"),
    internal.replace("31234","0"),
    example("percent").before.replace("'125%'","125"),
    example("livenessProbe").before.replace("livenessProbe","readinessProbe"),
    example("mount").before.replace("          volumeMounts:","          securityContext: {privileged: true}\r\n          volumeMounts:"),
    restart.replace("OnFailure","'{{ .Values.restartPolicy }}'"),
    example("pod-label").before.replace("matchLabels: {app: web}","matchLabels: &matching {app: web}").replace("labels: {app: blue}","labels: *matching"),
    "services:\n  api:\n    image: test\n    labels: {app: blue}\n",
  ];
  for (const yaml of valid) assert.deepEqual(markers(yaml),[],yaml);
  assert.deepEqual(workloadMarkers("notes.txt",{text:internal}),[]);
  assert.deepEqual(markers(restart+"---\n"+internal).map(d=>d.code),["restart","cluster-nodeport"]);
});
