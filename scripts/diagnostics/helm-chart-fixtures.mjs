export const metadata="apiVersion: v2\nname: demo\nversion: 1.2.0\ntype: application\n";
export const manifest="apiVersion: v1\nkind: ConfigMap\nmetadata: {name: demo}\ndata:\n  result: ok\n";
export const proofFiles=["src/main/helm-inspection.ts","src/shared/helm-chart-help.ts","scripts/diagnostics/helm-chart-fixtures.mjs","tests/e2e/helm-chart.spec.ts"];
const chart=(id,code,bad,good,message,fix)=>({id,code,bad,good,message,fix,file:"Chart.yaml"});
const tpl=(id,code,bad,good,message,fix)=>({id,code,bad,good,message,fix,file:"templates/demo.yaml"});
export const cases=[
  chart("api","api","apiVersion: v5","apiVersion: v2","not valid","v2"),
  chart("name","name","name: dir/demo","name: demo","invalid"),
  chart("type","type","type: aplication","type: application","application or library","application"),
  chart("version-text","semver","version: release","version: 1.2.0","valid SemVer"),
  chart("noncanonical","semver","version: v1.2","version: \"1.2.0\"","SemVerV2",'"1.2.0"'),
  chart("minimum","minimum","version: 0.0.0-0","version: 1.2.0","less than or equal"),
  chart("package-number","string","version: 1.2","version: \"1.2.0\"","should be of type string",'"1.2.0"'),
  chart("app-number","string","appVersion: 12","appVersion: \"12\"","should be of type string",'"12"'),
  chart("maintainer","maintainer","maintainers: [{email: dev@example.net}]","maintainers: [{name: Dev, email: dev@example.net}]","requires a name"),
  chart("maintainer-email","email","maintainers: [{name: Dev, email: 'bad @example.net'}]","maintainers: [{name: Dev, email: dev@example.net}]","invalid email"),
  chart("sources-url","url","sources: ['bad url']","sources: ['https://example.org/repo']","invalid source URL"),
  chart("icon-url","url","icon: 'not a uri'","icon: 'https://example.org/icon.png'","invalid icon URL"),
  chart("legacy-type","v2","apiVersion: v1","apiVersion: v2","chart type is not valid","v2"),
  chart("missing-dep","dependency","dependencies: [{name: absent, version: 1.0.0}]","dependencies: []","missing"),
  tpl("function","function",'{{ uppper "ok" }}','{{ upper "ok" }}','not defined',"upper"),
  tpl("block","end","{{ if true }}ok","{{ if true }}ok{{ end }}","unexpected EOF"),
  tpl("extra","extra","ok{{ end }}","ok","unexpected {{end}}"),
  tpl("helper","include",'{{ include "absent" . }}','{{ include "demo.text" . }}','no template'),
  tpl("required","required",'{{ required "set message" .Values.message }}','{{ required "set message" .Values.example }}','set message'),
  tpl("guard","fail",'{{ if .Values.example }}{{ fail "unwanted combination" }}{{ end }}ok','{{ if .Values.disabled }}{{ fail "unwanted combination" }}{{ end }}ok','unwanted combination'),
  tpl("nested-value","nil","{{ .Values.hidden.child }}","{{ .Values.present.child }}","nil pointer"),
  tpl("element","index",'{{ index (list "ok") 4 }}','{{ index (list "ok") 0 }}','index out of range'),
  tpl("arguments","arity","{{ upper }}",'{{ upper "ok" }}',"wrong number of args"),
  tpl("argument-type","argument","{{ upper 42 | quote }}",'{{ upper "42" | quote }}',"expected string",'"42"'),
  tpl("variable","variable","{{ $missing }}",'{{ $message := "ok" }}{{ $message }}',"undefined variable"),
  tpl("iteration","range","{{ range 42.5 }}ok{{ end }}",'{{ range (list "a") }}ok{{ end }}',"can't iterate"),
  tpl("pipe","pipeline",'{{ "ok" | 1 }}','{{ "ok" | upper }}',"non executable"),
  tpl("paren","paren",'{{ default ("ok" .Values }}','{{ default "ok" .Values.message }}',"left paren"),
  tpl("braces","delimiter",'{{ upper "ok" }','{{ upper "ok" }}',"operand"),
  tpl("assign","assignment",'{{ "a" = "b" }}','{{ $a := "ok" }}{{ $a }}',"in operand"),
  tpl("rendered-yaml","yaml","[unclosed","ok","YAML"),
];
export function document(c,good){
  const value=good?c.good:c.bad;
  if(c.file!=="Chart.yaml")return manifest.replace("result: ok","result: "+value);
  const key=value.split(":")[0],lines=metadata.trimEnd().split("\n");
  const i=lines.findIndex(l=>l.startsWith(key+":"));
  if(i<0)lines.push(value);else lines[i]=value;
  return lines.join("\n")+"\n";
}
export const values="example: ok\npresent: {child: ok}\n";
export const helper='{{ define "demo.text" }}ok{{ end }}\n';
