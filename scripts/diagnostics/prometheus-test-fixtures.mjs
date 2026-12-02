export const rules="groups:\n  - name: system\n    rules:\n      - alert: SystemDown\n        expr: up == 0\n";
export const base=[
  "rule_files: ['rules/health.yml']","evaluation_interval: 1m","group_eval_order: [system]","tests:",
  "  - name: exporter","    interval: 1m","    input_series:","      - series: 'up{job=\"api\"}'",
  "        values: '1 0 1'","    alert_rule_test:","      - eval_time: 1m","        alertname: SystemDown",
  "        exp_alerts:","          - exp_labels: {job: api}","    promql_expr_test:","      - expr: up",
  "        eval_time: 2m","        exp_samples:","          - labels: 'up{job=\"api\"}'","            value: 1","",
].join("\n");
function example(id,code,good,bad,fix){
  if(!base.includes(good))throw new Error(id);
  return {id,code,before:base.replace(good,bad),after:base,fix};
}
function histogram(id,code,good,bad,fix){
  const series=value=>base.replace("    alert_rule_test:", "      - series: latency\n        values: '"+value+"'\n    alert_rule_test:");
  return {id,code,before:series(bad),after:series(good),fix};
}
export const cases=[
  histogram("hist-duplicate","hist-duplicate","{{schema:1}}","{{schema:1 schema:2}}"),
  histogram("hist-field","hist-descriptor","{{schema:1}}","{{schmea:1}}","schema"),
  histogram("hist-counter-hint","hist-descriptor","{{counter_reset_hint:reset}}","{{counter_reset_hint:rest}}","reset"),
  histogram("hist-buckets","hist-buckets","{{buckets:[1 2]}}","{{buckets:[1, 2]}}","[1 2]"),
  histogram("hist-negative-buckets","hist-buckets","{{n_buckets:[3 4]}}","{{n_buckets:[3,4]}}","[3 4]"),
  example("duplicate-order","order","[system]","[system, system]","[system]"),
  example("alert-name-empty","alert-name","alertname: SystemDown","alertname: ''"),
  example("alert-label","alert-result","exp_labels: {job: api}","exp_labels: {job: web}"),
  example("alert-time","alert-result","- eval_time: 1m","- eval_time: 0m"),
  example("sample-value","sample-result","value: 1","value: 2"),
  example("sample-label","sample-result","- labels: 'up{job=\"api\"}'","- labels: 'up{job=\"wrong\"}'"),
  example("matrix","instant","expr: up","expr: up[1m]"),
  example("string","instant","expr: up","expr: '\"text\"'"),
  example("bad-fn","function","expr: up","expr: rounnd(up)"),
  example("bad-hist-type","hist-type","value: 1","histogram: '1'","value: 1"),
  example("hist-count","hist-count","value: 1","histogram: '1 2'"),
  example("labels-regex","sample-label","- labels: 'up{job=\"api\"}'","- labels: 'up{job=~\"api\"}'","="),
  example("exp-label-invalid","sample-label","- labels: 'up{job=\"api\"}'","- labels: 'up{job=api}'",'="api"'),
  example("input-repetition","series-values","'1 0 1'","'1 0 1xZ'"),
  example("input-stale","series-values","'1 0 1'","'1 missing 1'"),
  example("bad-series","series-labels","series: 'up{job=\"api\"}'","series: 'up{job=api}'",'="api"'),
  example("invalid-glob","glob","rules/health.yml","rules/[health.yml"),
  example("evaluation-unit","duration","evaluation_interval: 1m","evaluation_interval: 1min","1m"),
  example("group-unit","duration","    interval: 1m","    interval: 1min","1m"),
  example("assertion-unit","duration","eval_time: 2m","eval_time: 2min","2m"),
  ...[["evaluation_interval","evaluaton_interval"],["group_eval_order","group_evla_order"],["interval","intervla"],
    ["input_series","input_seres"],["alert_rule_test","alert_rule_tset"],["promql_expr_test","promql_exp_test"],
    ["alertname","alername"],["exp_alerts","exp_alrts"],["exp_labels","exp_lables"],["exp_samples","exp_sampels"],
    ["values","valus"]].map(([good,bad])=>example("field-"+good,"field",
      (good==="interval"?"    ":"")+good+":",(good==="interval"?"    ":"")+bad+":",good)),
  example("field-labels","field","- labels:","- labls:","labels"),
  {id:"unmatched-rule-files",code:"unmatched",before:base.replace("rules/health.yml","rules/no-match*.yml").replace("- exp_labels: {job: api}","[]"),after:base,warning:true},
];
export const proofFiles=["scripts/diagnostics/prometheus-test-fixtures.mjs","src/main/prometheus-tests.ts","src/shared/prometheus-test-help.ts","tests/e2e/prometheus-tests.spec.ts"];
