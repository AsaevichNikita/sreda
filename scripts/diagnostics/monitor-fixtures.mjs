export const refs=[
  "apiVersion: v1","kind: Service","metadata: {name: exporter, namespace: lab, labels: {app: exporter}}",
  "spec: {ports: [{name: metrics, port: 9090, targetPort: 9100}]}","---",
  "apiVersion: apps/v1","kind: Deployment","metadata: {name: worker, namespace: lab}","spec:",
  "  selector: {matchLabels: {app: exporter}}","  template:","    metadata: {labels: {app: exporter}}","    spec:",
  "      containers: [{name: worker, image: exporter, ports: [{name: metrics-http, containerPort: 9100}]}]","---",
  "apiVersion: v1","kind: Secret","metadata: {name: access, namespace: lab}","stringData: {password: fixture}","---",
  "apiVersion: v1","kind: ConfigMap","metadata: {name: trust, namespace: lab}","data: {ca.pem: fixture}","",
].join("\n");
export const service=[
  "apiVersion: monitoring.coreos.com/v1","kind: ServiceMonitor","metadata: {name: metrics, namespace: lab}","spec:",
  "  selector: {matchLabels: {app: exporter}}","  endpoints:","    - port: metrics # exporter",
  "      interval: 30s","      scrapeTimeout: 5s","",
].join("\n");
export const pod=service.replace("ServiceMonitor","PodMonitor").replace("  endpoints:","  podMetricsEndpoints:").replace("port: metrics","port: metrics-http");
const casesFor=(b,id,code,old,bad,good,fix)=>({id,code,before:b.replace(old,bad),after:b.replace(old,good),fix});
const svc=(...args)=>casesFor(service,...args);
const pd=(...args)=>casesFor(pod,...args);
const endpoint=(id,code,bad,good,fix)=>({id,code,before:service+bad+"\n",after:service+good+"\n",fix});
const setting=(id,code,bad,good,fix)=>svc(id,code,"  selector:",bad+"\n  selector:",good+"\n  selector:",fix);
export const cases=[
  svc("service-number-as-name","service-port","port: metrics",'port: "9090"','port: "metrics"','"metrics"'),
  svc("service-number","port-type","port: metrics","port: 9090","port: metrics","metrics"),
  svc("service-name","service-port","port: metrics","port: metrcs","port: metrics","metrics"),
  svc("target-number-as-service","service-port","port: metrics","port: '9100'","port: metrics"),
  pd("pod-name","pod-port","port: metrics-http","port: metrcs-http","port: metrics-http","metrics-http"),
  pd("pod-string-number","pod-port","port: metrics-http","port: '9100'","port: 'metrics-http'","'metrics-http'"),
  pd("pod-number-not-declared","pod-port","port: metrics-http","portNumber: 9090","portNumber: 9100"),
  pd("pod-number-string","port-number","port: metrics-http","portNumber: '9100'","portNumber: 9100","9100"),
  pd("pod-number-range","port-number","port: metrics-http","portNumber: 70000","portNumber: 9100"),
  pd("pod-shadow","port-shadow","port: metrics-http","port: metrics-http\n      portNumber: 8080","port: metrics-http"),
  svc("service-shadow","port-shadow","port: metrics","port: metrics\n      targetPort: 9100","port: metrics"),
  svc("timeout","timeout","scrapeTimeout: 5s","scrapeTimeout: 31s",'scrapeTimeout: "30s"','"30s"'),
  pd("compound-timeout","timeout","interval: 30s\n      scrapeTimeout: 5s","interval: 1m30s\n      scrapeTimeout: 91s",'interval: 1m30s\n      scrapeTimeout: "1m30s"','"1m30s"'),
  svc("duration-unit","duration","interval: 30s","interval: 30secs",'interval: "30s"','"30s"'),
  svc("selector-spelling","selector-operator","{matchLabels: {app: exporter}}","{matchExpressions: [{key: app, operator: Exsts}]}","{matchExpressions: [{key: app, operator: Exists}]}","Exists"),
  svc("selector-empty-in","selector-values","{matchLabels: {app: exporter}}","{matchExpressions: [{key: app, operator: In}]}","{matchExpressions: [{key: app, operator: In, values: [exporter]}]}"),
  pd("selector-exists-values","selector-values","{matchLabels: {app: exporter}}","{matchExpressions: [{key: app, operator: Exists, values: [exporter]}]}","{matchExpressions: [{key: app, operator: Exists}]}"),
  endpoint("credential-key","ref-key","      basicAuth: {password: {name: access, key: pasword}}","      basicAuth: {password: {name: access, key: password}}","password"),
  endpoint("ca-key","ref-key","      tlsConfig: {ca: {configMap: {name: trust, key: ca.pemm}}}","      tlsConfig: {ca: {configMap: {name: trust, key: ca.pem}}}","ca.pem"),
  endpoint("auth-methods","auth","      basicAuth: {}\n      authorization: {type: Bearer}","      authorization: {type: Bearer}"),
  endpoint("basic-scheme","auth-basic","      authorization: {type: Basic}","      basicAuth: {password: {name: access, key: password}}"),
  endpoint("proxy-env-url","proxy-env","      proxyFromEnvironment: true\n      proxyUrl: http://proxy.invalid","      proxyFromEnvironment: true"),
  endpoint("proxy-env-list","proxy-env","      proxyFromEnvironment: true\n      noProxy: localhost","      proxyFromEnvironment: true"),
  endpoint("bypass-no-proxy","proxy-bypass","      noProxy: localhost","      noProxy: localhost\n      proxyUrl: http://proxy.invalid"),
  endpoint("headers-without-proxy","proxy-headers","      proxyConnectHeader: {X-Token: [{name: access, key: password}]}","      proxyFromEnvironment: true\n      proxyConnectHeader: {X-Token: [{name: access, key: password}]}"),
  endpoint("two-ca-refs","tls-source","      tlsConfig: {ca: {configMap: {name: trust, key: ca.pem}, secret: {name: access, key: password}}}","      tlsConfig: {ca: {configMap: {name: trust, key: ca.pem}}}"),
  endpoint("ca-ref-and-path","tls-file","      tlsConfig: {ca: {configMap: {name: trust, key: ca.pem}}, caFile: /etc/prometheus/ca.pem}","      tlsConfig: {caFile: /etc/prometheus/ca.pem}"),
  endpoint("missing-client-key","tls-pair","      tlsConfig: {certFile: /run/tls/cert.pem}","      tlsConfig: {certFile: /run/tls/cert.pem, keyFile: /run/tls/key.pem}"),
  endpoint("scheme","enum","      scheme: htps","      scheme: https","https"),
  endpoint("tls-enum","enum","      tlsConfig: {minVersion: TSL12}","      tlsConfig: {minVersion: TLS12}"),
  setting("protocol-name","protocol","  scrapeProtocols: [PromethusProto]","  scrapeProtocols: [PrometheusProto]","PrometheusProto"),
  setting("protocol-repeat","protocol","  scrapeProtocols: [PrometheusProto, PrometheusProto]","  scrapeProtocols: [PrometheusProto]"),
  setting("discovery-role","enum","  serviceDiscoveryRole: EndpontSlice","  serviceDiscoveryRole: EndpointSlice","EndpointSlice"),
  setting("selector-mode","enum","  selectorMechanism: RolSelector","  selectorMechanism: RoleSelector","RoleSelector"),
  setting("size-limit","size","  bodySizeLimit: 8Mi","  bodySizeLimit: 8MiB"),
  setting("unquoted-zero","size","  bodySizeLimit: 0",'  bodySizeLimit: "0"','"0"'),
];
export const proofFiles=["src/main/prometheus-monitors.ts","src/shared/prometheus-monitor-help.ts","resources/schemas/servicemonitors-spec.json","resources/schemas/podmonitors-spec.json","scripts/diagnostics/monitor-fixtures.mjs","scripts/diagnostics/monitor-oracle.mjs","tests/e2e/prometheus-monitors.spec.ts"];
export function expectedLayer(code){
  if(["service-port","pod-port","ref-key"].includes(code))return "declaration";
  if(["selector-operator","selector-values"].includes(code))return "selector";
  if(code==="port-shadow")return "precedence";
  if(code==="tls-source")return "source";
  if(["auth","auth-basic","timeout","tls-file","tls-pair","proxy-env","proxy-headers","proxy-bypass"].includes(code))return "promtool";
  return "crd";
}
