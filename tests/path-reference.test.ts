import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathReference} from "../src/shared/path-reference";
import {completePath,windowsPaths} from "../src/main/path-completion";
import {composeMarkers,composeActions} from "../src/main/compose-service-diagnostics";

function context(name:string,doc:string,language="yaml") {
  const at=doc.lastIndexOf("|");
  return pathReference(name,doc.slice(0,at)+doc.slice(at+1),at,language);
}
const mount=(entry:string)=>"services:\n  monitor:\n    volumes:\n      - "+entry+"\n";
test("mount mode repairs preserve the container path, read-only flag and host selection",()=>{
  for (const [entry,desktop,wanted] of [
    ["'/:/host:ro,rslave'",true,"'/:/host:ro,rprivate'"],
    ["'C:\\data:/host:ro,rshared'",true,"'C:\\data:/host:ro,rprivate'"],
    ["{type: bind, source: /, target: /host, bind: {propagation: slave}}",true,"rprivate"],
    ["'./files:/data:'",false,"'./files:/data'"],
  ] as const) {
    const doc={text:mount(entry)},markers=composeMarkers("stack.yml",doc,desktop);
    assert.equal(markers.length,1);
    const uri="file:///stack.yml",row=markers[0].range.start.line;
    assert.equal(composeActions(uri,"stack.yml",doc,row,row,desktop)[0].edit.changes[uri][0].newText,wanted);
    if (desktop) assert.deepEqual(composeMarkers("stack.yml",doc,false),[]);
  }
});
test("local bind sources, container paths and named volumes in imported Compose",()=>{
  assert.equal(context("stack.yml",mount("'./cfg/fi|:/etc/monitor:ro'"))?.prefix,"./cfg/fi");
  for (const s of ["'data|:/etc'","{type: volume, source: ./fi|, target: /mnt}"])
    assert.equal(context("stack.yml",mount(s)),undefined,s);
  for (const s of ["'./cfg:/etc/fi|:ro'","'./cfg:./inside/fi|:ro'","'C:\\cfg:/host/fi|'",
    "{type: bind, source: ./cfg, target: ./fi|}","'${DATA:-./cfg}:/etc/fi|:ro'","'/etc/fi|'"])
    assert.equal(context("stack.yml",mount(s))?.scope,"container",s);
  assert.equal(context("stack.yml",mount("'C:\\cf|g:/host/files:ro'"))?.hostMount,true);
  const windows=mount("'C:\\cfg:C:\\app\\fi|les:ro'").replace("    volumes:","    platform: windows/amd64\n    volumes:");
  const windowsMount=context("stack.yml",windows)!;
  assert.equal(windowsMount.targetOS,"windows");
  assert.equal(windowsMount.prefix,"C:\\app\\fi");
  assert.equal(windows.replace("|","").slice(windowsMount.start,windowsMount.end),"C:\\app\\files");
  assert.equal(context("stack.yml",mount("{source: ./fi|, target: /mnt, type: bind}"))?.prefix,"./fi");
  assert.equal(context("stack.yml","services:\n  api:\n    build: {context: ./api, dockerfile: docker/Fi|}\n")?.directory,"./api");
  assert.equal(context("deployment.yaml","apiVersion: v1\nkind: Pod\nspec:\n  volumes:\n    - hostPath: {path: ./fi|}\n")?.scope,"node");
});
test("file references respect their tool and its execution environment",()=>{
  const watch=(key:string)=>"services:\n  web:\n    develop:\n      watch:\n        - action: sync\n          "+key+": ./fi|\n";
  assert.equal(context("ops/stack.yml",watch("path"))?.base,"document");
  assert.equal(context("ops/stack.yml",watch("target"))?.scope,"container");
  assert.equal(context("ops/stack.yml",watch("ignore")),undefined);
  assert.equal(context("Dockerfile","COPY ./cfg/fi| /etc/","dockerfile")?.base,"workspace");
  assert.equal(context("Dockerfile","COPY ./cfg /etc/fi|","dockerfile")?.scope,"container");
  assert.equal(context("Dockerfile","COPY --from=builder ./fi| /etc/","dockerfile")?.scope,"build-source");
  assert.equal(context("Dockerfile",'COPY ["./cfg/fi|", "/etc/"]',"dockerfile")?.scope,undefined);
  assert.equal(context("Dockerfile",'COPY ["./cfg/fi", "/etc/fi|"]',"dockerfile")?.scope,"container");
  assert.equal(context("Dockerfile",'FROM --platform=windows/amd64 app\nWORKDIR C:\\ap|p\n',"dockerfile")?.targetOS,"windows");
  const stages="FROM --platform=linux/amd64 alpine AS tools\nFROM --platform=windows/amd64 app\n";
  assert.equal(context("Dockerfile",stages+"COPY --from=tools /bi|n C:\\app", "dockerfile")?.targetOS,"posix");
  assert.equal(context("Dockerfile",stages+"COPY --from=0 /bin C:\\ap|p", "dockerfile")?.targetOS,"windows");
  assert.equal(context("Dockerfile",stages+"COPY --from=other /bi|n C:\\app", "dockerfile")?.targetOS,undefined);
  assert.equal(context("kustomization.yaml","resources:\n  - ./fi|\n")?.base,"document");
  assert.equal(context(".github/workflows/ci.yml","jobs: {test: {steps: [{uses: ./fi|}]}}")?.base,"workspace");
  assert.equal(context("templates/config.yaml",'{{ .Files.Get "files/fi|" }}',"helm")?.base,"chart");
  assert.equal(context("src/main.cpp",'#include "../fi|"',"cpp")?.base,"document");
  assert.equal(context("src/main.py",'open("./fi|")',"python")?.base,"workspace");
  assert.equal(context("docs/a.md","[doc](./fi|)","markdown")?.base,"document");
  assert.equal(context("run.ps1","cd fo|","powershell")?.syntax,"native");
  assert.equal(context("run.sh","cd fo|","shell")?.syntax,"shell");
  assert.equal(context("go.work","use (\n  ./mod|\n)\n","plaintext")?.targetOS,"portable");
  assert.equal(context("go.mod","replace example.com/a => ../mod|\n","plaintext")?.base,"document");
});

test("target filesystem context is explicit in imported infrastructure files",()=>{
  const pod="apiVersion: v1\nkind: Pod\nspec:\n  nodeSelector: {kubernetes.io/os: windows}\n  containers:\n"+
    "    - name: web\n      volumeMounts:\n        - name: data\n          mountPath: 'C:\\app|data'\n";
  assert.equal(context("pod.yaml",pod)?.targetOS,"windows");
  assert.equal(context("pod.yaml",pod)?.scope,"container");
  assert.equal(context("pod.yaml",pod.replace("mountPath","subPath"))?.scope,"volume");
  assert.equal(context("stack.yml",mount("{type: volume, source: data, target: /etc, volume: {subpath: config/fi|}}"))?.scope,"volume");
  assert.equal(context("tasks/main.yml","- ansible.windows.win_copy:\n    src: './files'\n    dest: 'C:\\tmp|'\n")?.targetOS,"windows");
  assert.equal(context("tasks/main.yml","- ansible.builtin.copy:\n    src: ./fi|\n    remote_src: true\n")?.scope,"remote");
  assert.equal(context("apps.yaml","apiVersion: argoproj.io/v1alpha1\nkind: Application\nspec:\n  source:\n    path: ./overlays/pr|od\n")?.scope,"repository");
  assert.equal(context("dashboards.yml","providers:\n  - options: {path: /etc/dash|boards}\n")?.scope,"runtime");
  assert.equal(context("pipelines.yml","- pipeline.id: main\n  path.config: /etc/logstash/fi|\n")?.scope,"runtime");
});
test("directory completion preserves spelling, escapes source strings and stays within the project",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-path-")); t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,"files"));
  const file=path.join(root,"main.py");await fs.writeFile(file,"");
  const native=context("run.ps1","cd fi|","powershell")!;
  const insert=async(r:typeof native,platform:string)=>(await completePath(root,file,r,platform))[0]?.insert;
  assert.equal(await insert(native,"win32"),"files\\");
  assert.equal(await insert(native,"linux"),"files/");
  assert.equal(await insert({...native,prefix:"./fi"},"win32"),"files/");
  assert.equal(await insert({...native,prefix:".\\\\fi",escaped:true},"win32"),"files\\\\");
  assert.deepEqual(await completePath(root,file,{...native,prefix:"../../"}),[]);
  assert.equal(windowsPaths("\\\\wsl.localhost\\Ubuntu\\home\\dev","win32"),false);
  assert.equal(windowsPaths("\\\\wsl$\\Ubuntu\\home\\dev","win32"),false);
  assert.equal(windowsPaths("\\\\server\\work","win32"),true);
});

test("workflow working directories follow the target environment, independently of the local machine",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-runner-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const file=path.join(root,"ci.yaml");
  await Promise.all([fs.mkdir(path.join(root,"scripts")),fs.writeFile(path.join(root,"script.txt"),""),fs.writeFile(file,"")]);
  const job=(runner:string,extra="")=>"on: push\njobs:\n  demo:\n    runs-on: "+runner+"\n"+extra+
    "    steps:\n      - run: echo ok\n        working-directory: scr|\n";
  const dirs=async(text:string,host:string)=>{
    const ref=context(file,text)!;
    return (await completePath(root,file,ref,host)).map(item=>item.insert);
  };
  assert.deepEqual(await dirs(job("[self-hosted, Windows, X64]"),"linux"),["scripts\\"]);
  assert.deepEqual(await dirs(job("{group: build, labels: [self-hosted, Windows]}"),"linux"),["scripts\\"]);
  assert.deepEqual(await dirs(job("macos-latest"),"win32"),["scripts/"]);
  assert.deepEqual(await dirs(job("ubuntu-latest","    container: alpine\n"),"win32"),["scripts/"]);
  assert.deepEqual(await dirs(job("${{ matrix.os }}"),"win32"),["scripts/"]);
  assert.deepEqual(await dirs("on: push\ndefaults: {run: {working-directory: scr|}}\njobs: {}","win32"),["scripts/"]);
  assert.equal(context(file,"on: push\njobs: {a: {steps: [{with: {working-directory: scr|}}]}}"),undefined);
});

test("reusing YAML across queries respects edits and each file's context",()=>{
  const file=".github/workflows/ci.yml";
  const workflow="jobs:\n  build:\n    runs-on: windows-latest\n    steps:\n      - run: echo ready\n        working-directory: scr|\n";
  assert.equal(context(file,workflow)?.targetOS,"windows");
  assert.equal(context("config.yml",workflow),undefined);
  assert.equal(context(file,workflow.replace("windows-latest","ubuntu-latest"))?.targetOS,"posix");
  assert.equal(context(file,workflow)?.targetOS,"windows");
});

test("shell paths in GitHub Actions use the step's working directory and shell",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-run-path-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const services=path.join(root,"services"), nested=path.join(services,"web");
  const file=path.join(root,".github","workflows","ci.yml");
  await Promise.all([fs.mkdir(path.join(nested,"scripts"),{recursive:true}),fs.mkdir(path.join(services,"wrong"),{recursive:true}),
    fs.mkdir(path.dirname(file),{recursive:true})]);
  const job=(os:string,step:string)=>`on: push\ndefaults: {run: {working-directory: services}}\njobs:\n  demo:\n    runs-on: ${os}\n    steps:\n${step}\n`;
  const complete=async(doc:string,host:string)=>{
    const ref=context(file,doc);
    return ref?(await completePath(root,file,ref,host)).map(item=>item.insert):[];
  };
  const win="      - working-directory: services\\web\n        run: Set-Location scr|";
  assert.deepEqual(await complete(job("windows-latest",win),"linux"),["scripts\\"]);
  const bash="      - working-directory: services/web\n        shell: bash\n        run: |\n          # first command\n          cd scr|";
  assert.deepEqual(await complete(job("windows-latest",bash),"win32"),["scripts/"]);
  assert.deepEqual(await complete(job("ubuntu-latest","      - run: cd wr|"),"win32"),["wrong/"]);
  assert.deepEqual(await complete(job("ubuntu-latest",bash.replace("# first command","cd /tmp")),"win32"),[]);
  assert.deepEqual(await complete(job("ubuntu-latest",bash.replace("services/web","${{ vars.WORKDIR }}")),"win32"),[]);
});

test("relative completions distinguish local files from paths in the target environment",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"sreda-relative-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const ops=path.join(root,"ops"),config=path.join(ops,"config"),ci=path.join(root,"ci");
  await Promise.all([fs.mkdir(config,{recursive:true}),fs.mkdir(ci),fs.mkdir(path.join(root,"scripts"))]);
  await Promise.all([
    fs.writeFile(path.join(config,"worker settings.yaml"),""),
    fs.writeFile(path.join(ci,"deploy.yml"),""),
    fs.writeFile(path.join(ops,"scripts.txt"),""),
  ]);
  const names=async(file:string,doc:string,os:string,language="yaml")=>{
    const ref=context(file,doc,language);
    return ref?(await completePath(root,file,ref,os)).map(item=>item.insert):[];
  };
  const stack=path.join(ops,"compose.yaml");
  assert.deepEqual(await names(stack,mount("'./config/wor| stale name:/etc/config:ro'"),"win32"),["worker settings.yaml"]);
  assert.deepEqual(await names(stack,mount("'.\\config\\wor|:/etc/config:ro'"),"win32"),["worker settings.yaml"]);
  assert.deepEqual(await names(stack,mount("'./config:/etc/config/wor|:ro'"),"win32"),[]);
  assert.deepEqual(await names(stack,mount("{type: bind, source: './config/wor|', target: /app}"),"linux"),["worker settings.yaml"]);
  assert.deepEqual(await names(stack,"services:\n  app:\n    build:\n      context: |\n","win32"),["config/"]);
  assert.deepEqual(await names(stack,"services:\n  app:\n    build:\n      context: .\n    env_file:|\n","win32"),[]);
  assert.deepEqual(await names(path.join(ops,".gitlab-ci.yml"),"include:\n  - local: '/ci/depl|'\n","win32"),["deploy.yml"]);
  assert.deepEqual(await names(path.join(ops,"helmfile.yaml"),"releases:\n  - name: app\n    values:\n      - ./config/wor|\n","win32"),["worker settings.yaml"]);
  assert.deepEqual(await names(path.join(root,"run.ps1"),'Set-Location "scr|"',"win32","powershell"),["scripts\\"]);
  assert.deepEqual(await names(path.join(root,"run.ps1"),"cd ./scr|","win32","powershell"),["scripts/"]);
  assert.deepEqual(await names(path.join(root,"run.sh"),"cd scr|","win32","shell"),["scripts/"]);
  await fs.mkdir(path.join(root,"space dir"));
  assert.deepEqual(await names(path.join(root,"run.sh"),"cd spa|","win32","shell"),[]);
  assert.deepEqual(await names(path.join(root,"run.sh"),'cd "spa|"',"win32","shell"),["space dir/"]);
  assert.deepEqual(await names(path.join(root,"run.ps1"),'Set-Location "spa|"',"win32","powershell"),["space dir\\"]);
  assert.deepEqual(await names(path.join(root,"run.cmd"),"cd /d scr|","linux","bat"),["scripts\\"]);
  assert.deepEqual(await names(path.join(ops,"CMakeLists.txt"),"add_subdirectory(con|)","win32","plaintext"),["config/"]);
  assert.deepEqual(await names(path.join(root,"app.csproj"),'<ProjectReference Include="scr|"/>',"win32","xml"),["scripts\\"]);
  assert.equal(context("src/mod.ts",'import { f } from "./mo|"',"typescript")?.base,"document");
  assert.equal(context("src/pom.xml","<parent><relativePath>../po|</relativePath></parent>","xml")?.base,"document");
  assert.equal(context("multi.yml","foo: bar\n---\npath: ./fi|\n")?.prefix,"./fi");
});
