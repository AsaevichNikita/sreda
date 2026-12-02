export const baseWorkflow=[
  "name: Verify","on: [push, pull_request]","permissions:","  contents: read","env:","  MODE: test","jobs:",
  "  build:","    runs-on: ubuntu-latest","    outputs:","      result: ${{ steps.compile.outputs.result }}",
  "    steps:","      - id: compile","        run: echo ok",
  "  verify:","    needs: build","    runs-on: ubuntu-latest","    steps:","      - run: echo ok",
].join("\n")+"\n";
const c=(id,code,from,bad,good=from)=>({id,code,from,bad,good});
const run="      - run: echo ok", events="on: [push, pull_request]";
export const fixes={"needs-ref":"build","step-ref":"compile","unknown-context":"github","status-function":"success"};
export const proofFiles=["scripts/diagnostics/actions-fixtures.mjs","scripts/diagnostics/actions-call-fixtures.mjs","src/shared/actions-workflow-help.ts","src/main/actions-inspection.ts","src/main/actions-call.ts","tests/e2e/actions-workflow.spec.ts"];
export const cases=[
  c("needs-ref","needs-ref","needs: build","needs: builld"),
  c("self","needs-cycle","needs: build","needs: verify"),
  c("cycle","needs-cycle","  build:\n","  build:\n    needs: verify\n"),
  c("double-needs","needs-repeat","needs: build","needs: [build, build]"),
  c("duplicate-step","step-repeat",run,run+"\n        id: task\n      - id: task\n        run: echo test"),
  c("bad-job-id","job-id","  verify:","  1verify:"),
  c("bad-step-id","step-id","id: compile","id: 4compile"),
  c("step-ref","property","steps.compile.outputs","steps.compiile.outputs"),
  c("unknown-context","context",run,run+"\n        if: githb.ref == 'ok'",run+"\n        if: github.ref == 'ok'"),
  c("status-function","function",run,run+"\n        if: sucess()",run+"\n        if: success()"),
  c("bad-step-context","availability","    needs: build","    needs: build\n    if: steps.compile.conclusion == 'success'"),
  c("filter-conflict","filter-conflict",events,"on:\n  push:\n    paths: ['src/**']\n    paths-ignore: ['docs/**']"),
  c("cron-frequency","cron-fast",events,"on:\n  schedule:\n    - cron: '* * * * *'","on:\n  schedule:\n    - cron: '*/5 * * * *'"),
  c("matrix-exclude-axis","matrix-axis","    needs: build","    needs: build\n    strategy: {matrix: {os: [linux], exclude: [{oss: linux}]}}"),
  c("matrix-exclude-value","matrix-value","    needs: build","    needs: build\n    strategy: {matrix: {os: [linux], exclude: [{os: windows}]}}"),
];
export function source(item,broken){
  if(!baseWorkflow.includes(item.from))throw Error("Invalid anchor for "+item.id);
  return baseWorkflow.replace(item.from,()=>broken?item.bad:item.good);
}

