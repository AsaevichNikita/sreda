import {isAlias, isMap, isScalar, isSeq, LineCounter, parseAllDocuments, visit, type YAMLMap} from "yaml";
import {workloadHelp, type WorkloadRule} from "../shared/kubernetes-workload-help";

type Point = {line:number; character:number};
type Range = {start:Point; end:Point};
type Edit = {range:Range; newText:string};
type Choice = {ru:string; en:string; edit:Edit};
type Issue = {code:WorkloadRule; range:Range; choices:Choice[]};
type Field = {key:string; value:string|number|boolean; range:Range; raw:string; from:number; to:number};

function child(map:unknown, key:string):unknown {
  return isMap(map) ? map.get(key,true) : undefined;
}
function maps(node:unknown):YAMLMap[] {
  return isSeq(node) ? node.items.filter(isMap) : [];
}
function integer(field:Field|undefined) {
  if (field && typeof field.value === "number" && Number.isSafeInteger(field.value)) return field.value;
}
function replace(field:Field, value:string|number, raw?:string):Choice {
  const quote = typeof value === "string" && /^['"]/.test(field.raw) ? field.raw[0] : "";
  return {ru:"Установить " + field.key + " = " + value, en:"Set " + field.key + " = " + value,
    edit:{range:field.range,newText:raw ?? quote + value + quote}};
}
function analyze(file:string, text:string) {
  const issues:Issue[] = [];
  if (!/\.ya?ml$/i.test(file) || !text.includes("apiVersion") || !text.includes("kind")) return issues;
  const lines = new LineCounter();
  const point = (offset:number):Point => {
    const {line,col} = lines.linePos(offset);
    return {line:line-1,character:col-1};
  };
  function insertEntry(map:unknown,key:string,value:string,ru:string,en:string):Choice[] {
    if (!isMap(map) || map.has(key) || !map.range || map.tag || map.anchor) return [];
    const at = map.range[0], pos = point(at);
    const entry = key + ": " + value;
    if (map.flow) {
      if (text[at] !== "{") return [];
      const start = point(at+1);
      return [{ru,en,edit:{range:{start,end:start},newText:entry + (map.items.length ? ", " : "")}}];
    }
    const indent = text.slice(text.lastIndexOf("\n",at-1)+1,at);
    if (!/^ *$/.test(indent)) return [];
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    return [{ru,en,edit:{range:{start:pos,end:pos},newText:entry + eol + indent}}];
  }
  function field(map:unknown,key:string):Field|undefined {
    const node = child(map,key);
    if (!isScalar(node) || !node.range || node.tag || node.anchor ||
        (typeof node.value !== "string" && typeof node.value !== "number" && typeof node.value !== "boolean")) return;
    const [from,to] = node.range;
    const raw = text.slice(from,to);
    if (/[\r\n]/.test(raw) || raw.includes("{{")) return;
    return {key,value:node.value,range:{start:point(from),end:point(to)},raw,from,to};
  }
  function add(code:WorkloadRule, site:Field, ...choices:Choice[]) {
    issues.push({code,range:site.range,choices});
  }
  function remove(code:WorkloadRule, map:unknown, site:Field) {
    if (!isMap(map)) return;
    const pair = map.items.find(p=>isScalar(p.key) && p.key.value===site.key);
    if (!isScalar(pair?.key) || !pair.key.range) return add(code,site);
    const keyStart = pair.key.range[0];
    if (!/^\s*:\s*$/.test(text.slice(pair.key.range[1],site.from))) return add(code,site);
    const omit = (start:number,end:number,newText="") => add(code,site,{ru:"Удалить поле " + site.key,en:"Remove " + site.key,
      edit:{range:{start:point(start),end:point(end)},newText}});
    if (map.flow && map.range) {
      // Consume one adjacent separator. Keep comments and neighbouring values as typed.
      const following = /^[ \t]*,[ \t]*/.exec(text.slice(site.to,map.range[1]));
      if (following) return omit(keyStart,site.to+following[0].length);
      if (map.items.length===1) return omit(keyStart,site.to);
      const preceding = /,[ \t\r\n]*$/.exec(text.slice(map.range[0],keyStart));
      if (preceding) return omit(keyStart-preceding[0].length,site.to);
      return add(code,site);
    }
    const start = text.lastIndexOf("\n",site.from-1)+1;
    const newline = text.indexOf("\n",site.to);
    const after = newline < 0 ? text.length : newline+1;
    const prefix = text.slice(start,keyStart);
    const suffix = text.slice(site.to,after);
    // Only remove a whole block-mapping entry. Keep any trailing YAML comment.
    if (text.slice(keyStart,site.from).includes("\n") || !/^[ \t]*(?:#[^\r\n]*)?(?:\r?\n)?$/.test(suffix)) return add(code,site);
    if (/^ *- +$/.test(prefix)) return omit(keyStart,site.to);
    if (!/^ *$/.test(prefix)) return add(code,site);
    const comment = suffix.indexOf("#");
    omit(start,after,comment < 0 ? "" : prefix + suffix.slice(comment));
  }
  function deployment(spec:YAMLMap) {
    const template = child(spec,"template"), pod = child(template,"spec");
    const labels = child(child(template,"metadata"),"labels");
    const match = child(child(spec,"selector"),"matchLabels");
    if (isMap(match)) for (const pair of match.items) {
      if (!isScalar(pair.key) || typeof pair.key.value !== "string") continue;
      const wanted = field(match,pair.key.value), actual = field(labels,pair.key.value);
      if (!wanted || typeof wanted.value !== "string") continue;
      if (actual && typeof actual.value === "string" && actual.value !== wanted.value)
        add("selector-label",actual,replace(actual,wanted.value,wanted.raw));
      else if ((!labels || isMap(labels)) && child(labels,pair.key.value) === undefined) {
        const label = JSON.stringify(pair.key.value) + ": " + JSON.stringify(wanted.value);
        const ru = "Добавить метку " + pair.key.value + " = " + wanted.value;
        const en = "Add label " + pair.key.value + " = " + wanted.value;
        const metadata = child(template,"metadata");
        const choices = labels ? insertEntry(labels,JSON.stringify(pair.key.value),JSON.stringify(wanted.value),ru,en)
          : metadata ? insertEntry(metadata,"labels","{" + label + "}",ru,en)
          : insertEntry(template,"metadata","{labels: {" + label + "}}",ru,en);
        add("selector-label",wanted,...choices);
      }
    }
    const restart = field(pod,"restartPolicy");
    if (restart && (restart.value === "Never" || restart.value === "OnFailure")) add("restart",restart,replace(restart,"Always"));
    const deadline = field(spec,"progressDeadlineSeconds"), seconds = integer(deadline);
    const ready = integer(field(spec,"minReadySeconds")) ?? (spec.has("minReadySeconds") ? undefined : 0);
    if (deadline && seconds !== undefined && ready !== undefined && ready >= 0 && seconds <= ready)
      add("deadline",deadline,...(ready < 2147483647 ? [replace(deadline,ready+1)] : []));
    const strategy = child(spec,"strategy"), mode = field(strategy,"type"), rolling = child(strategy,"rollingUpdate");
    if (mode?.value === "Recreate" && isMap(rolling)) add("strategy",mode,replace(mode,"RollingUpdate"));
    const unavailable = field(rolling,"maxUnavailable"), surge = field(rolling,"maxSurge");
    const zero = (f:Field) => f.value === 0 || (typeof f.value === "string" && /^0+%$/.test(f.value));
    if (unavailable && surge && zero(unavailable) && zero(surge))
      add("zero-budget",unavailable,replace(surge,1),replace(unavailable,1));
    if (unavailable && typeof unavailable.value === "string" && /^\d+%$/.test(unavailable.value) && parseInt(unavailable.value) > 100)
      add("unavailable-percent",unavailable,replace(unavailable,"100%"));
    for (const container of [...maps(child(pod,"containers")),...maps(child(pod,"initContainers"))]) {
      for (const key of ["livenessProbe","startupProbe"]) {
        const threshold = field(child(container,key),"successThreshold");
        const n = integer(threshold);
        if (threshold && n !== undefined && n !== 1 && n !== 0) add("probe-success",threshold,replace(threshold,1));
      }
      const readiness = child(container,"readinessProbe"), grace = field(readiness,"terminationGracePeriodSeconds");
      if (grace && integer(grace) !== undefined) remove("readiness-grace",readiness,grace);
      const privileged = field(child(container,"securityContext"),"privileged");
      for (const mount of maps(child(container,"volumeMounts"))) {
        const mode = field(mount,"mountPropagation");
        if (mode?.value === "Bidirectional" && (!privileged || privileged.value === false))
          add("mount-propagation",mode,replace(mode,"HostToContainer"),replace(mode,"None"));
      }
    }
  }
  function service(spec:YAMLMap) {
    const kind = field(spec,"type")?.value ?? (spec.has("type") ? undefined : "ClusterIP");
    if (kind === "ClusterIP") for (const port of maps(child(spec,"ports"))) {
      const node = field(port,"nodePort");
      if (node && integer(node) !== undefined && node.value !== 0) remove("cluster-nodeport",port,node);
    }
    const allocate = field(spec,"allocateLoadBalancerNodePorts");
    if (allocate && typeof allocate.value === "boolean" && (kind === "NodePort" || kind === "ClusterIP" || kind === "ExternalName"))
      remove("allocate-nodeports",spec,allocate);
    const affinity = field(spec,"sessionAffinity"), config = child(spec,"sessionAffinityConfig");
    if (isMap(config) && affinity?.value === "None") add("affinity-mode",affinity,replace(affinity,"ClientIP"));
    if (isMap(config) && !spec.has("sessionAffinity")) {
      const pair = spec.items.find(p=>isScalar(p.key) && p.key.value === "sessionAffinityConfig");
      if (isScalar(pair?.key) && pair.key.range) {
        const [from,to] = pair.key.range;
        issues.push({code:"affinity-mode",range:{start:point(from),end:point(to)},
          choices:insertEntry(spec,"sessionAffinity","ClientIP","Установить sessionAffinity = ClientIP","Set sessionAffinity = ClientIP")});
      }
    }
    const timeout = field(child(config,"clientIP"),"timeoutSeconds"), seconds = integer(timeout);
    if (affinity?.value === "ClientIP" && timeout && seconds !== undefined && (seconds < 1 || seconds > 86400))
      add("affinity-timeout",timeout,replace(timeout,Math.max(1,Math.min(86400,seconds))));
  }
  for (const doc of parseAllDocuments(text,{lineCounter:lines,logLevel:"silent"})) {
    if (!isMap(doc.contents)) continue;
    if (doc.errors.some(error => error.code === "DUPLICATE_KEY")) {
      const entries = doc.contents.items.flatMap(({key, value}) =>
        isScalar(key) && typeof key.value === "string" && key.range && point(key.range[0]).character === 0
          ? [{ key: key.value, range: key.range, value }] : [],
      );
      const starts = entries.flatMap(({key, value}, index) => key === "apiVersion" && isScalar(value) &&
        typeof value.value === "string" && /^(?:[\w.-]+\/)?v\d/.test(value.value) ? [index] : []);
      for (let i = 1; i < starts.length; i++) {
        const boundary = starts[i];
        const previous = entries.slice(starts[i - 1], boundary);
        const next = entries.slice(boundary + 1, starts[i + 1]);
        if (!previous.some(e => e.key === "kind") || !previous.some(e => e.key === "metadata") ||
            !next.some(e => e.key === "kind")) continue;
        const [from, to] = entries[boundary].range;
        const start = point(from);
        issues.push({ code: "document-separator", range: { start, end: point(to) }, choices: [{
          ru: "Вставить --- перед новым манифестом", en: "Insert --- before the next manifest",
          edit: { range: { start, end: start }, newText: text.includes("\r\n") ? "---\r\n" : "---\n" },
        }] });
      }
    }
    if (doc.errors.length) continue;
    const version = field(doc.contents,"apiVersion")?.value, kind = field(doc.contents,"kind")?.value;
    if (!(kind === "Deployment" && version === "apps/v1" || kind === "Service" && version === "v1")) continue;
    // Merged or aliased values can supply a field that looks absent in the source map.
    let indirect = false;
    visit(doc,(_key,node) => {
      if (isAlias(node) || isScalar(node) && node.value === "<<" || isMap(node) && node.tag) {
        indirect = true;
        return visit.BREAK;
      }
    });
    const spec = child(doc.contents,"spec");
    if (indirect || !isMap(spec)) continue;
    if (kind === "Deployment") deployment(spec);
    else service(spec);
  }
  return issues;
}

const cache = new WeakMap<{text:string},Issue[]>();
function inspect(file:string,doc:{text:string}) {
  let issues = cache.get(doc);
  if (!issues) { issues = analyze(file,doc.text); cache.set(doc,issues); }
  return issues;
}
export function workloadMarkers(file:string,doc:{text:string}) {
  return inspect(file,doc).map(({code,range})=>({code,range,source:"Kubernetes API",
    severity:code === "affinity-mode" ? 2 : 1,message:workloadHelp(code,"en")!.title}));
}
export function workloadActions(uri:string,file:string,doc:{text:string},start:number,end:number,selection?:Range) {
  const nearby = inspect(file,doc).filter(issue=>issue.range.start.line<=end && issue.range.end.line>=start);
  const underCursor = selection && nearby.filter(({range})=>range.start.line===selection.start.line &&
    range.start.character<=selection.start.character && range.end.character>=selection.start.character);
  return (underCursor?.length ? underCursor : nearby).flatMap(issue=>issue.choices.map(({ru,en,edit})=>({
    title:en,sredaTitle:{ru,en},isPreferred:issue.choices.length===1,kind:"quickfix",
    sredaPreview:edit.newText || en,edit:{changes:{[uri]:[edit]}},
  })));
}
