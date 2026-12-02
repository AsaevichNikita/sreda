import {writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {parse,stringify} from "yaml";
import {Ajv} from "ajv";
import serviceSchema from "../../resources/schemas/servicemonitors-spec.json" with {type:"json"};
import podSchema from "../../resources/schemas/podmonitors-spec.json" with {type:"json"};
const ajv=new Ajv({strict:false,validateFormats:false});
const validateService=ajv.compile(serviceSchema),validatePod=ajv.compile(podSchema);

// References are independently rendered by kubectl kustomize before launching
// Electron. The fixtures use one matching Service and one matching pod template.
export function verifyMonitor(text,objects,tool,scratch){
  const monitor=parse(text,{version:"1.1"}),service=monitor.kind==="ServiceMonitor",s=monitor.spec;
  const schema=service?validateService:validatePod;
  if(!schema(s))return {layer:"crd",detail:JSON.stringify(schema.errors)};
  const ep=(service?s.endpoints:s.podMetricsEndpoints)[0];
  const reject=(layer,detail)=>({layer,detail});
  for(const r of s.selector.matchExpressions??[]){
    if(!["In","NotIn","Exists","DoesNotExist"].includes(r.operator))return reject("selector","unknown operator "+r.operator);
    if((r.operator.endsWith("In"))!==Boolean(r.values?.length))return reject("selector","invalid values for "+r.operator);
  }
  const ports=service?objects.find(o=>o.kind==="Service").spec.ports:objects.find(o=>o.kind==="Deployment").spec.template.spec.containers.flatMap(c=>c.ports??[]);
  if([ep.port,ep.portNumber,ep.targetPort].filter(v=>v!=null).length>1)return reject("precedence","multiple port settings");
  const port=ep.port??ep.portNumber??ep.targetPort;
  if(port!=null && !ports.some(p=>typeof port==="number"?p.containerPort===port:p.name===port))return reject("declaration","port absent: "+port);
  for(const [ref,kind] of [[ep.basicAuth?.password,"Secret"],[ep.tlsConfig?.ca?.configMap,"ConfigMap"]]){
    if(ref && !ref.optional){
      const resource=objects.find(o=>o.kind===kind && o.metadata.name===ref.name && o.metadata.namespace===monitor.metadata.namespace);
      if(resource && !Object.hasOwn({...resource.data,...resource.binaryData,...resource.stringData},ref.key))return reject("declaration","missing "+kind+" key "+ref.key);
    }
  }
  if(ep.tlsConfig?.ca?.secret && ep.tlsConfig.ca.configMap)return reject("source","two CA selectors");
  const job={job_name:"monitor",scrape_interval:ep.interval,scrape_timeout:ep.scrapeTimeout,scheme:ep.scheme,
    proxy_url:ep.proxyUrl,proxy_from_environment:ep.proxyFromEnvironment,no_proxy:ep.noProxy,
    authorization:ep.authorization,basic_auth:ep.basicAuth?{username:"test"}:undefined,
    scrape_protocols:s.scrapeProtocols,proxy_connect_header:ep.proxyConnectHeader?{"X-Test":["fixture"]}:undefined,
    static_configs:[{targets:["localhost:9090"]}]};
  if(ep.tlsConfig){
    const t=ep.tlsConfig;
    job.tls_config={ca:t.ca?"fixture CA":undefined,ca_file:t.caFile,cert_file:t.certFile,key_file:t.keyFile,min_version:t.minVersion};
  }
  writeFileSync(scratch,stringify({scrape_configs:[job]}));
  const run=spawnSync(tool,["check","config","--syntax-only",scratch],{encoding:"utf8"});
  if(run.status!==0)return reject("promtool",run.stderr.trim());
  if(!run.stdout.includes("valid prometheus config file syntax"))throw new Error(run.stdout);
  return {layer:"clean",detail:"crd + rendered references + promtool"};
}
