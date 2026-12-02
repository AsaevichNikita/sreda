const root="stages: [build, test, deploy]\ncompile:\n  stage: build\n  script: echo build\n";
const check="test-job:\n  stage: test\n  script: echo test\n";
const deploy="deploy-job:\n  stage: deploy\n  script: echo deploy\n";
const packed=(id,code,before,after,options={})=>({id,code,before,after,...options});
const option=(id,code,invalid,valid,options={})=>packed(id,code,root+check+invalid,root+check+valid,options);
const depth=(count)=>Array.from({length:count},(_,i)=>".base"+i+":\n  "+(i?"extends: .base"+(i-1):"script: echo inherited")+"\n").join("");

export const cases=[
  option("stage-typo","stage-missing","release:\n  script: echo deploy\n  stage: depoly\n","release:\n  script: echo deploy\n  stage: deploy\n",{fix:"deploy",native:true}),
  packed("implicit-stage","stage-missing","stages: [build, release]\nrelease:\n  script: echo ready\n",
    "stages: [build, release]\nrelease:\n  stage: release\n  script: echo ready\n",{native:true}),
  option("short-need","needs-missing","  needs: ['complie'] # preserve quotes\n","  needs: ['compile'] # preserve quotes\n",{fix:"compile",native:true}),
  option("map-need","needs-missing","  needs:\n    - job: complie\n      artifacts: false\n","  needs:\n    - job: compile\n      artifacts: false\n",{fix:"compile",native:true}),
  option("hidden-need","needs-missing","  needs: [.compile]\n.compile:\n  script: echo hidden\n","  needs: [compile]\n.compile:\n  script: echo hidden\n"),
  option("later-need","needs-later","  needs: [deploy-job]\n"+deploy,"  needs: [compile]\n"+deploy,{native:true,related:".gitlab-ci.yml"}),
  option("rule-need","needs-missing","  rules:\n    - when: always\n      needs: [complie]\n",
    "  rules:\n    - when: always\n      needs: [compile]\n",{fix:"compile"}),
  option("artifact-name","dependencies-missing","  dependencies: [complie]\n","  dependencies: [compile]\n",{fix:"compile"}),
  option("future-artifact","dependencies-stage","  dependencies: [deploy-job]\n"+deploy,"  dependencies: [compile]\n"+deploy,{related:".gitlab-ci.yml"}),
  option("sibling-artifact","dependencies-stage","  dependencies: [second]\nsecond:\n  stage: test\n  script: echo sibling\n",
    "  needs: [{job: second, artifacts: true}]\nsecond:\n  stage: test\n  script: echo sibling\n"),
  option("artifact-subset","dependencies-subset","  needs: []\n  dependencies: [compile]\n","  needs: [compile]\n  dependencies: [compile]\n"),
  option("extends-name","extends-missing","  extends: .complie\n.compile:\n  variables: {MODE: dev}\n",
    "  extends: \".compile\"\n.compile:\n  variables: {MODE: dev}\n",{fix:".compile",native:true}),
  packed("extends-loop","extends-cycle",".left: {extends: .right, script: echo left}\n.right: {extends: .left, script: echo right}\nrun: {extends: .left}\n",
    ".left: {extends: .right, script: echo left}\n.right: {script: echo right}\nrun: {extends: .left}\n",{native:true}),
  packed("extends-limit","extends-depth",depth(12)+"compile: {extends: .base11}\n",depth(10)+"compile: {extends: .base9}\n"),
  packed("missing-local","local-include","include: {local: '/ci/biuld.yml'}\n"+root,"include: {local: '/ci/build.yml'}\n"+root,
    {files:{"ci/build.yml":".template: {script: echo ok}\n"},fix:"/ci/build.yml",native:true}),
  packed("included-target","needs-later","include: {local: 'ci/build.yml'}\n"+root+check+"  needs: [deploy-job]\n",
    "include: {local: 'ci/build.yml'}\n"+root+check+"  needs: [compile]\n",{files:{"ci/build.yml":deploy},related:"ci/build.yml",native:true}),
  packed("included-source","stage-missing","include: {local: 'ci/build.yml'}\n"+root,"include: {local: 'ci/build.yml'}\n"+root,
    {files:{"ci/build.yml":"remote-job: {stage: depoly, script: echo imported}\n"},afterFile:"remote-job: {stage: deploy, script: echo imported}\n",
      source:"ci/build.yml",fix:"deploy",native:true}),
];
export const controls=[
  root+check+"  needs: [{job: omitted, optional: true}]\n",
  "include: {project: platform/config, file: build.yml}\n"+root+check+"  needs: [remote-build]\n",
  "stages: [[build], [test, deploy]]\ncompile: {stage: build, script: echo build}\n"+check+"  needs: [compile]\n",
  root+check+"  needs: [peer]\npeer: {stage: test, script: echo peer}\n",
  root+check+"  needs: ['fan: [linux]']\nfan:\n  stage: build\n  parallel: {matrix: [{OS: [linux, macos]}]}\n  script: echo matrix\n",
  root+check+"  needs: [{project: group/remote, job: package, ref: main, artifacts: true}]\n",
  "include:\n  - local: ci/conditional.yml\n    rules: [{when: never}]\n"+root+check+"  extends: .maybe\n",
  "include: {local: ci/build.yml}\n"+root+check+"  extends: .template\n  needs: [compile]\n",
];
