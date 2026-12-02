export const callee = [
  "name: Validate",
  "on:",
  "  workflow_call:",
  "    inputs:",
  "      region: {type: string, required: true}",
  "      replicas: {type: number}",
  "    secrets:",
  "      report_token: {required: true}",
  "jobs:",
  "  run:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: echo ok",
].join("\n")+"\n";
export const caller = [
  "name: Integration","on: push","jobs:","  check:",
  "    uses: ./.github/workflows/shared.yml","    with:",
  '      region: "eu" # target region',"      replicas: 2",
  "    secrets:","      report_token: ${{ secrets.CI_TOKEN }} # from caller",
].join("\n")+"\n";
const run="jobs:\n  run:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n";
export const ordinaryWorkflow="on: push\n"+run;
const dispatch="name: Manual\non:\n  workflow_dispatch:\n    inputs:\n";
const input=(line)=>dispatch+"      mode: "+line+"\n"+run;
const change=(id,code,doc,old,bad,fix)=>({id,code,before:doc.replace(old,()=>bad),after:doc,fix});
export const callCases=[
  change("required-input","call-input-missing",caller,'      region: "eu" # target region\n',""),
  change("required-secret","call-secret-missing",caller,"    secrets:\n      report_token: ${{ secrets.CI_TOKEN }} # from caller\n",""),
  change("unknown-input","call-input-name",caller,"      replicas:",'      replicass:',"replicas"),
  change("unknown-secret","call-secret-name",caller,"      report_token:","      report_tokeen:","report_token"),
  change("input-type","call-argument",caller,"replicas: 2","replicas: true"),
  change("number-text","call-argument",caller,"replicas: 2","replicas: two-replicas"),
  {id:"string-boolean",code:"call-argument",before:caller.replace('"eu"',"'true'"),
    after:caller.replace('"eu"',()=>"\"\${{ 'true' }}\""),fix:"\"\${{ 'true' }}\""},
  change("unknown-file","call-file",caller,"shared.yml","absent.yml"),
  change("missing-call-trigger","call-event",caller,"shared.yml","simple.yml"),
  change("local-ref","call-ref",caller,"shared.yml","shared.yml@main","./.github/workflows/shared.yml"),
  change("caller-runs-on","call-job-key",caller,"    with:","    runs-on: ubuntu-latest\n    with:"),
  change("default-and-required","call-default-required",callee,"replicas: {type: number}","replicas: {type: number, default: 2, required: true}"),
  change("number-default","call-default-type",callee,"replicas: {type: number}","replicas: {type: number, default: many}"),
  change("type-spelling","call-input-type",callee,"type: number","type: numbr","number"),
  change("choice-missing","dispatch-options",input("{type: choice, options: [stage, prod]}"),", options: [stage, prod]",""),
  change("choice-default","dispatch-choice",input("{type: choice, options: [stage, prod], default: stage}"),"default: stage","default: stagee","stage"),
  change("options-on-string","dispatch-options-type",input("{type: string}"),"type: string","type: string, options: [stage]"),
  change("dispatch-default-boolean","dispatch-default",input("{type: boolean, default: true}"),"default: true","default: sometimes"),
  change("dispatch-default-number","dispatch-default",input("{type: number, default: 2}"),"default: 2","default: two"),
];
