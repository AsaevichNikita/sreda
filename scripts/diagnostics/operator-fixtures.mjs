import {spawnSync} from "node:child_process";
import {writeFileSync} from "node:fs";
import {parseAllDocuments,stringify} from "yaml";
import {Ajv} from "ajv";
import schema from "../../resources/schemas/prometheus-operator.json" with {type:"json"};

const header="apiVersion: monitoring.coreos.com/v1\nkind: PrometheusRule\nmetadata: {name: api-alerts}\nspec:\n";
const group="  groups:\n    - name: apps\n      interval: 1m\n      partial_response_strategy: warn\n      rules:\n";
export const base=header+group+"        - alert: Outage\n          expr: up == 0 # сохранить\n          for: 3m\n";
const replace=(text,from,to)=>text.replace(from,()=>to);
const literal=(id,code,old,broken,correct,fix,layer="crd")=>({id,code,layer,before:replace(base,old,broken),after:replace(base,old,correct),fix});
const expr=(id,code,bad,good,fix)=>literal(id,code,"up == 0",bad,good,fix,"promtool");
export const cases=[
  literal("strategy","strategy","strategy: warn","strategy: wrn","strategy: warn","warn"),
  literal("abort","strategy","strategy: warn","strategy: abrt","strategy: abort","abort"),
  literal("expr-decimal","expr","up == 0","1.25",'"1.25"','"1.25"'),
  literal("expr-bool","expr","up == 0","true","vector(1)"),
  literal("expr-map","expr","up == 0","{query: up}","up"),
  literal("label-numeric","text","          for:", "          labels: {port: 9090}\n          for:",'          labels: {port: "9090"}\n          for:','"9090"'),
  literal("annotation-bool","text","          for:", "          annotations: {resolved: false}\n          for:",'          annotations: {resolved: "false"}\n          for:','"false"'),
  literal("group-tag","text","      interval:", "      labels: {team: 42}\n      interval:",'      labels: {team: "42"}\n      interval:','"42"'),
  literal("limit","limit","      interval:","      limit: '8'\n      interval:","      limit: 8\n      interval:","8"),
  literal("limit-fraction","limit","      interval:","      limit: 2.5\n      interval:","      limit: 2\n      interval:"),
  literal("interval","duration","interval: 1m","interval: 1min","interval: 1m","1m"),
  literal("alert-hold","duration","for: 3m","for: 3mins","for: 3m","3m"),
  literal("linger","duration","          for:","          keep_firing_for: 2secs\n          for:","          keep_firing_for: 2s\n          for:","2s"),
  literal("offset","duration","      interval:","      query_offset: 2hours\n      interval:","      query_offset: 2h\n      interval:","2h"),
  literal("zero","duration","for: 3m","for: 0",'for: "0"','"0"'),
  literal("order-units","duration","for: 3m","for: 2m1h","for: 1h2m"),
  literal("group-name","group","name: apps","name: ''","name: apps"),
  literal("rule-array","structure","      rules:\n        - alert: Outage","      rules:\n          alert: Outage","      rules:\n        - alert: Outage"),
  expr("matching","matching","1 + on(job) up","1 + up","1 + up"),
  expr("ignoring","matching","up / ignoring(job) 2","up / 2","up / 2"),
  expr("sum-count","aggregate-count","sum(up, down)","sum(up)"),
  expr("topk-count","aggregate-count","topk(2)","topk(2, up)"),
  expr("timestamp-name","timestamp-form","up @ sart()","up @ start()","up @ start()"),
  expr("timestamp-range","timestamp-range","up @ 1e300","up @ 1600000000"),
  expr("experimental","feature","info(up)","up"),
  expr("sample-operator","feature","limitk(1,up)","topk(1,up)"),
  expr("matcher-num","matcher","up{port=9090}",'up{port="9090"}','up{port="9090"}'),
  expr("matcher-regex","matcher",'up{job!=~"canary"}','up{job!~"canary"}','up{job!~"canary"}'),
  expr("spelling","function","raate(http_requests_total[5m])","rate(http_requests_total[5m])","rate"),
  expr("folded","function",">-\n            sum(\n              raate(http_requests_total[5m]))",">-\n            sum(\n              rate(http_requests_total[5m]))","rate"),
  expr("bool","scalar-compare","1 > 2","1 > bool 2","> bool"),
];
export const proofFiles=["src/main/prometheus-operator.ts","src/shared/prometheus-operator-help.ts","resources/schemas/prometheus-operator.json","scripts/diagnostics/operator-fixtures.mjs","tests/e2e/prometheus-operator.spec.ts"];
const validate=new Ajv({strict:false}).compile(schema.then.properties.spec);
// Independent oracle: validate the CRD value, then execute the installed promtool
// directly on the derived rule file. The IDE's projection and locator are not used.
export function oracle(text,file,tool){
  let total=0;
  for(const doc of parseAllDocuments(text,{version:"1.1"})){
    const resource=doc.toJS();if(resource?.kind!=="PrometheusRule" || resource.apiVersion!=="monitoring.coreos.com/v1")continue;
    if(!validate(resource.spec))return {layer:"crd",exit:1,log:JSON.stringify(validate.errors)};
    for(const group of resource.spec.groups??[]){
      delete group.partial_response_strategy;
      for(const rule of group.rules??[])rule.expr=String(rule.expr);
    }
    writeFileSync(file,stringify(resource.spec));
    const result=spawnSync(tool,["check","rules","--lint-fatal",file],{encoding:"utf8"});
    if(result.status!==0)return {layer:"promtool",exit:result.status,log:result.stderr};
    const count=/SUCCESS: (\d+) rules? found/.exec(result.stdout);if(!count)throw new Error(result.stdout);
    total+=Number(count[1]);
  }
  return {layer:"clean",exit:0,log:"rules="+total};
}
