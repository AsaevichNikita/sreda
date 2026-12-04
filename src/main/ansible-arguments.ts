import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseAllDocuments,
  type Node,
  type YAMLMap,
} from "yaml";
import {
  ansibleModules,
  ansibleAdvice,
  ansibleCode,
  optionUrl,
  qualifiedModule,
  ruleParameter,
  type AnsibleOption,
  type AnsibleRule,
} from "../shared/ansible";
import { infrastructureProfile } from "../shared/infrastructure";
import { nearest, yamlValue } from "./yaml-enum-actions";
import { inspectContainer } from "./ansible-container";
import { containerCases, containerCode, dockerAdvice, dockerContainerModule } from "../shared/ansible-container";

type Position = { line: number; character: number };
type Range = { start: Position; end: Position };
type Field = { key: Node; value: Node | null };
type Inputs = Map<string, Field>;
interface Match {
  module: string;
  rule: AnsibleRule;
  range: Range;
  options: (string | boolean | number)[];
  original?: string;
}
type Context = {
  module: string;
  fields: Inputs;
  options: Record<string,AnsibleOption>;
  names: Map<string,string>;
  scope: string[];
  map: YAMLMap;
};

const switches = new Map<string, boolean>([
  ...["true", "yes", "y", "on", "1", "t"].map((s) => [s, true] as const),
  ...["false", "no", "n", "off", "0", "f"].map((s) => [s, false] as const),
]);
const aliasesFor=(options:Record<string,AnsibleOption>)=>new Map(
      Object.entries(options).flatMap(([key, option]) =>
        [key, ...(option.aliases ?? [])].map((a) => [a, key] as const),
      ));
const aliases = new Map(Object.entries(ansibleModules).map(([name,module])=>[name,aliasesFor(module.options)]));
const rulesByScope=new Map(Object.entries(ansibleModules).map(([name,module])=>{
  const scopes=new Map<string,AnsibleRule[]>();
  for(const rule of module.rules){
    const key=rule.scope?.join("/")??"";
    let group=scopes.get(key);
    if(!group)scopes.set(key,group=[]);
    group.push(rule);
  }
  return [name,scopes];
}));
const lookup = (map: YAMLMap, key: string) =>
  map.get(key, true) as Node | undefined;
const uncertain = (n: Node | null | undefined) =>
  !n ||
  !!n.tag ||
  isAlias(n) ||
  (isScalar(n) &&
    (n.value == null ||
      (typeof n.value === "string" && /{{|{%|{#/.test(n.value))));
function noninteger(n: unknown): boolean {
  if (typeof n === "boolean") return false;
  if (typeof n === "number") return !Number.isInteger(n);
  if (typeof n !== "string") return true;
  const s = n.trim().replaceAll("_", "");
  // The Python decimal parser also accepts Unicode decimal digits.
  if (/[^\x00-\x7F]/.test(s)) return false;
  const m = /^[+-]?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(s);
  if (!m) return true;
  const fraction = m[2] ?? m[3] ?? "",
    digits = (m[1] ?? "") + fraction;
  const decimalPlaces = fraction.length - Number(m[4] ?? 0);
  return (
    decimalPlaces > 0 &&
    /[1-9]/.test(digits.slice(Math.max(0, digits.length - decimalPlaces)))
  );
}
const scalar = (n: Node) => (isScalar(n) ? n.value : undefined);
function invalidValue(
  kind: string,
  n: Node,
  choices: readonly unknown[],
  windows: boolean,
): boolean {
  const value = scalar(n);
  switch (kind) {
    case "bool": {
      const word=String(value).toLowerCase().trim();
      return !switches.has(word) && !(windows && (word==="1.0" || word==="0.0"));
    }
    case "int":
      if(windows){
        const digits=String(value).trim();
        return !/^[+-]?\d+$/.test(digits) || Number(digits)<-2147483648 || Number(digits)>2147483647;
      }
      return noninteger(value);
    case "float":
      return (
        typeof value !== "boolean" &&
        typeof value !== "number" &&
        (typeof value !== "string" ||
          (!/[^\x00-\x7F]/.test(value) &&
            !/^[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|inf(?:inity)?|nan)$/i.test(
              value.trim().replaceAll("_", ""),
            )))
      );
    case "dict":
      return !isMap(n) && typeof value !== "string";
    case "list-int":
      if (isSeq(n))
        return n.items.some(
          (item) =>
            !uncertain(item as Node) && noninteger(scalar(item as Node)),
        );
      return typeof value === "string"
        ? value.split(",").some(noninteger)
        : noninteger(value);
    case "choice": {
      if (choices.includes(value)) return false;
      const truth =
        typeof value === "boolean"
          ? value
          : value === "True"
            ? true
            : value === "False"
              ? false
              : undefined;
      return (
        truth === undefined ||
        !choices.some((v) => switches.get(String(v)) === truth)
      );
    }
    default:
      return false;
  }
}
function collectArgs(map: YAMLMap, names: Map<string, string>, fields: Inputs) {
  let complete = true;
  for (const pair of map.items) {
    if (
      !isScalar(pair.key) ||
      typeof pair.key.value !== "string" ||
      /{{|{%/.test(pair.key.value) ||
      pair.key.value === "<<"
    ) {
      complete = false;
      continue;
    }
    const key = names.get(pair.key.value);
    if (key)
      fields.set(key, { key: pair.key, value: pair.value as Node | null });
  }
  return complete;
}
type Inherited = { defaults: boolean; shortNames: boolean; complete: boolean };
function taskContexts(text: string, file: string) {
  const profile = infrastructureProfile(file, text);
  const contexts: Context[] = [],
    matches: Match[] = [],
    docker: (ReturnType<typeof inspectContainer>[number] & {range:Range;edit?:{range:Range;newText:string}})[] = [];
  if (profile !== "ansible-playbook" && profile !== "ansible-tasks")
    return { contexts, matches, docker };
  const counter = new LineCounter();
  const docs = parseAllDocuments(text, {
    lineCounter: counter,
    logLevel: "silent",
  });
  const position = (offset: number): Position => {
    const p = counter.linePos(offset);
    return { line: p.line - 1, character: p.col - 1 };
  };
  const rangeAt = ([start,end]:readonly [number,number])=>({start:position(start),end:position(end)});
  function inspect(task: YAMLMap, inherited: Inherited) {
    const safe: Inherited = {
      defaults: inherited.defaults || task.has("module_defaults"),
      shortNames: inherited.shortNames && !task.has("collections"),
      complete: inherited.complete && !task.has("<<"),
    };
    for (const k of ["block", "rescue", "always"]) visit(lookup(task, k), safe);
    for (const pair of task.items) {
      if (
        !isScalar(pair.key) ||
        typeof pair.key.value !== "string" ||
        !pair.key.range
      )
        continue;
      const raw = pair.key.value;
      const builtin=/^ansible\.builtin\.([\w]+)$/.exec(raw);
      const name=builtin?.[1]??raw;
      const fq = raw.includes(".");
      const spec = Object.hasOwn(ansibleModules, name) && ansibleModules[name];
      if (!spec || (!fq && !safe.shortNames)) continue;
      const args = pair.value as Node | null;
      if (args && !isMap(args) && !(isScalar(args) && args.value == null))
        continue;
      const fields: Inputs = new Map(),
        names = aliases.get(name)!;
      const windows=name.startsWith("ansible.windows.");
      const extra = lookup(task, "args");
      let complete = safe.complete && !safe.defaults;
      if (extra)
        complete =
          isMap(extra) && collectArgs(extra, names, fields) && complete;
      if (isMap(args)) {
        complete = collectArgs(args, names, fields) && complete;
        contexts.push({module:name,fields,options:spec.options,names,scope:[],map:args});
      }
      inspectScope(name,spec.options,fields,[],pair.key,complete,windows);
      if (name===dockerContainerModule) for (const finding of inspectContainer(fields,text,complete)) {
        const {repair}=finding;
        docker.push({...finding,range:rangeAt(finding.span),
          edit:repair?{range:rangeAt(repair.span),newText:repair.text}:undefined});
      }
    }
  }
  function inspectScope(name:string,definition:Record<string,AnsibleOption>,fields:Inputs,
    scope:string[],entry:Node,complete:boolean,windows:boolean){
      for (const rule of rulesByScope.get(name)?.get(scope.join("/"))??[]) {
        const [key] = rule.keys,
          field = fields.get(key),
          value = field?.value;
        const opts = definition[key].choices ?? [];
        let anchor: Node | undefined;
        if (rule.kind === "required") {
          if (complete && !field) anchor = entry;
        } else if (rule.kind === "one-of") {
          if (complete && rule.keys.every((k) => !fields.has(k)))
            anchor = entry;
        } else if (rule.kind === "exclusive") {
          const supplied=rule.keys.map(k=>fields.get(k)).filter(f=>f && !uncertain(f.value));
          if (supplied.length>1) anchor=supplied[1]!.key;
        } else if (rule.kind === "together") {
          if (
            complete &&
            rule.keys.some((k) => !fields.has(k)) &&
            rule.keys.some(
              (k) => fields.has(k) && !uncertain(fields.get(k)!.value),
            )
          )
            anchor = entry;
        } else if (rule.kind === "required-if") {
          if (complete && value && !uncertain(value)) {
            const target=rule.condition??rule.before[key], actual=scalar(value);
            const matches=typeof target==="boolean"?switches.get(String(actual).trim().toLowerCase())===target:actual===target;
            const dependent=rule.keys.slice(1).map(k=>fields.has(k));
            if(matches && (rule.any?dependent.every(p=>!p):dependent.some(p=>!p)))anchor=field!.key;
          }
        } else if (rule.kind === "required-by") {
          if(complete && value && !uncertain(value) && rule.keys.slice(1).some(k=>!fields.has(k)))anchor=field!.key;
        } else if(rule.kind==="list-choice"){
          if(isSeq(value) && !value.tag)anchor=value.items.find(item=>
            !uncertain(item as Node) && invalidValue("choice",item as Node,opts,windows)) as Node|undefined;
          else if(isScalar(value) && !uncertain(value) && typeof value.value==="string" &&
            value.value.split(",").some(item=>!opts.includes(item.trim())))anchor=value;
        } else if (rule.kind==="list-dict" && isSeq(value) && !value.tag) {
          anchor=value.items.find((item):item is Node=>!!item && !uncertain(item as Node) &&
            !isMap(item) && (!isScalar(item) || typeof item.value!=="string" || !/[=:]/.test(item.value)));
        } else if (
          value &&
          !uncertain(value) &&
          invalidValue(rule.kind, value, opts,windows)
        )
          anchor = value;
        if (!anchor?.range) continue;
        const range = {
          start: position(anchor.range[0]),
          end: position(anchor.range[1]),
        };
        const simple =
          isScalar(anchor) &&
          range.start.line === range.end.line &&
          !anchor.anchor &&
          !anchor.tag;
        const options = simple
          ? rule.kind === "bool"
            ? [false, true]
            : rule.kind === "choice" || rule.kind === "list-choice" && !(isScalar(anchor) && String(anchor.value).includes(","))
              ? opts
              : []
          : [];
        matches.push({
          module: name,
          rule,
          range,
          options,
          original: simple
            ? text.slice(anchor.range[0], anchor.range[1])
            : undefined,
        });
      }
      for(const [key,spec] of Object.entries(definition)){
        if(!spec.options)continue;
        const value=fields.get(key)?.value;
        if(uncertain(value))continue;
        const maps=spec.type==="dict" && isMap(value)?[value]:
          spec.type==="list" && isSeq(value)?value.items.filter((item):item is YAMLMap=>isMap(item) && !item.tag):[];
        const nestedOptions=spec.options,names=aliasesFor(nestedOptions),nestedScope=[...scope,key];
        for(const map of maps){
          const nested=new Map<string,Field>();
          const known=collectArgs(map,names,nested)&&complete;
          contexts.push({module:name,fields:nested,options:nestedOptions,names,scope:nestedScope,map});
          const first=map.items.find(item=>isScalar(item.key))?.key;
          inspectScope(name,nestedOptions,nested,nestedScope,isScalar(first)?first:map,known,windows);
        }
      }
  }
  function visit(seq: Node | undefined, scope: Inherited) {
    if (isSeq(seq))
      for (const item of seq.items) if (isMap(item)) inspect(item, scope);
  }
  for (const doc of docs) {
    if (doc.errors.length || !isSeq(doc.contents)) continue;
    for (const item of doc.contents.items) {
      if (!isMap(item)) continue;
      if (item.has("hosts")) {
        const scope = {
          defaults: item.has("module_defaults"),
          shortNames: !item.has("collections"),
          complete: !item.has("<<"),
        };
        for (const section of ["pre_tasks", "tasks", "post_tasks", "handlers"])
          visit(lookup(item, section), scope);
      } else if (profile === "ansible-tasks")
        inspect(item, { defaults: false, shortNames: true, complete: false });
    }
  }
  return { contexts, matches, docker };
}
const cache = new WeakMap<object, ReturnType<typeof taskContexts>>();
export function ansibleAnalysis(file: string, doc: { text: string }) {
  let cached = cache.get(doc);
  if (!cached) {
    cached = taskContexts(doc.text, file);
    cache.set(doc, cached);
  }
  return cached;
}
export function ansibleMarkers(file: string, doc: { text: string }) {
  const {matches,docker}=ansibleAnalysis(file,doc);
  return [...matches.map(({ module, rule, range }) => ({
    source: "Ansible",
    severity: 1,
    range,
    code: ansibleCode(module, rule),
    message: ansibleAdvice(module, rule, false),
    reference: {
      provider: "ansible-core",
      code: qualifiedModule(module) + " · " + ruleParameter(rule).replaceAll("/","."),
      summary: "",
      url: optionUrl(module, ruleParameter(rule)),
    },
  })), ...docker.map(({rule,range})=>{
    const {parameter}=containerCases[rule];
    return {source:"Ansible",severity:rule==="log-option-string"?2:1,range,code:containerCode(rule),
      message:dockerAdvice(rule,"en"),reference:{provider:"ansible-core",
        code:dockerContainerModule+" · "+parameter.replaceAll("/","."),summary:"",
        url:optionUrl(dockerContainerModule,parameter)}};
  })];
}
export function ansibleActions(
  uri: string,
  file: string,
  doc: { text: string },
  start: number,
  end: number,
) {
  const {matches:defined,docker}=ansibleAnalysis(file,doc);
  const matches=defined.filter((m):m is Match & {original:string}=>
    !!m.original && m.options.length>0 && m.range.start.line<=end && m.range.end.line>=start);
  const actions=matches.flatMap((m) => {
    const { original, range, options } = m;
    const repeats=matches.some(other=>other!==m && other.rule.keys[0]===m.rule.keys[0]);
    const at=range.start.line+1+":"+(range.start.character+1);
    const preferred = nearest(original.replace(/^['"]|['"]$/g, ""), options.map(String));
    return options
      .map((value) => {
        const newText = yamlValue(value, original),
          label = m.rule.keys[0] + " = " + newText + (repeats?" · "+at:"");
        return {
          kind: "quickfix",
          title: "Set " + label,
          sredaTitle: { ru: "Установить " + label, en: "Set " + label },
          isPreferred: String(value) === preferred,
          sredaPreview: newText,
          edit: { changes: { [uri]: [{ range, newText }] } },
        };
      })
      .sort((a, b) => Number(b.isPreferred) - Number(a.isPreferred));
  });
  for (const {range,repair,edit} of docker) {
    if (!repair || !edit || range.start.line>end || range.end.line<start) continue;
    const en=repair.remove?"Remove "+repair.remove:"Replace with "+edit.newText;
    const ru=repair.remove?"Удалить "+repair.remove:"Заменить на "+edit.newText;
    actions.push({kind:"quickfix",title:en,sredaTitle:{ru,en},isPreferred:true,
      sredaPreview:edit.newText,edit:{changes:{[uri]:[edit]}}});
  }
  return actions;
}

export function ansibleCompletions(file: string, text: string, pos: Position) {
  const profile = infrastructureProfile(file, text);
  if (profile !== "ansible-playbook" && profile !== "ansible-tasks") return [];
  const lines = text.split("\n"),
    row = lines[pos.line]?.replace(/\r$/, "");
  if (row === undefined) return [];
  const modulePrefix = /^\s*(?:-\s+)?([a-z][\w]*\.[\w.]+)$/.exec(row.slice(0,pos.character));
  if (modulePrefix && !row.slice(pos.character).trimStart().startsWith(":") &&
      /^\s*(?:-\s+)?[\w.]+\s*$/.test(row)) {
    const names = new Set([...Object.keys(ansibleModules).map(name=>name.includes(".")?name:"ansible.builtin."+name),
      "ansible.builtin.debug","ansible.builtin.set_fact","ansible.builtin.include_tasks"]);
    return [...names].filter(name=>name.startsWith(modulePrefix[1])).map(label=>({
      label,kind:9,documentation:optionUrl(label,"").split("#")[0],insertTextFormat:2,data:{sredaAnsible:true},textEdit:{
        range:{start:{line:pos.line,character:pos.character-modulePrefix[1].length},end:{line:pos.line,character:row.trimEnd().length}},
        newText:label+": $0",
      },
    }));
  }
  const key = /^([ ]+(?:-[ \t]+)?)([\w-]*)/.exec(row);
  if (!key || pos.character < key[1].length) return [];
  const colon = /^:\s*/.exec(row.slice(key[0].length));
  const inValue = !!colon && pos.character > key[0].length;
  if (!inValue && pos.character > key[0].length) return [];
  const word = inValue
    ? /^(['"]?[\w.-]*['"]?)(?=\s*(?:#|$))/.exec(
        row.slice(key[0].length + colon![0].length),
      )
    : null;
  if (
    inValue &&
    (!word || pos.character > key[0].length + colon![0].length + word[0].length)
  )
    return [];
  const sentinel = "__sreda_completion";
  lines[pos.line] = key[1] + sentinel + ": null";
  const offset =
    lines.slice(0, pos.line).reduce((n, l) => n + l.length + 1, 0) +
    key[1].length;
  const ctx = taskContexts(lines.join("\n"), file).contexts.find((c) =>
    c.map.items.some(
      (p) =>
        isScalar(p.key) &&
        p.key.value === sentinel &&
        p.key.range?.[0] === offset,
    ),
  );
  if (!ctx) return [];
  const option = ctx.names.get(key[2]);
  const start = inValue ? key[0].length + colon![0].length : key[1].length;
  const end = inValue ? start + word![0].length : key[0].length;
  const range = {
    start: { line: pos.line, character: start },
    end: { line: pos.line, character: end },
  };
  function item(label: string, newText: string, k: string, kind: number) {
    return {
      label,
      kind,
      sortText: "00." + label,
      detail: qualifiedModule(ctx!.module) + " · " + ctx!.options[k].type,
      documentation: optionUrl(ctx!.module, [...ctx!.scope,k].join("/")),
      data: { sredaAnsible: true },
      textEdit: { range, newText },
    };
  }
  if (inValue) {
    if (!option) return [];
    const opt = ctx.options[option],
      values = opt.choices ?? (opt.type === "bool" ? [true, false] : []);
    return values.map((v) =>
      item(String(v), yamlValue(v, word![0]), option, 12),
    );
  }
  return Object.keys(ctx.options)
    .filter((k) => !ctx.fields.has(k))
    .map((k) => item(k, colon ? k : k + ": ", k, 10));
}
