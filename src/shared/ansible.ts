import catalog from "./ansible-modules.json" with { type: "json" };
import collections from "./ansible-collection-modules.json" with { type: "json" };
import platformModules from "./ansible-platform-modules.json" with { type: "json" };
import platformMeanings from "./ansible-platform-meanings.json" with { type: "json" };
import collectionMeanings from "./ansible-collection-meanings.json" with { type: "json" };
import nestedModules from "./ansible-nested-modules.json" with { type: "json" };
import nestedMeanings from "./ansible-nested-meanings.json" with { type: "json" };
import type { HelpContext } from "./diagnostic-help";
import { stringify } from "yaml";
import { containerCases, containerCode, dockerContainerModule, dockerExample } from "./ansible-container";

export interface AnsibleOption {
  type: string;
  aliases?: string[];
  choices?: (string | number | boolean)[];
  elements?: string;
  options?: Record<string, AnsibleOption>;
}
export interface AnsibleRule {
  kind: string;
  keys: string[];
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  conditionId?: string;
  condition?: string | number | boolean;
  any?: boolean;
  scope?: string[];
}
interface ModuleSpec {
  options: Record<string, AnsibleOption>;
  rules: AnsibleRule[];
}
export const ansibleModules: Record<string, ModuleSpec> = { ...catalog, ...collections, ...platformModules };
for(const [name,extra] of Object.entries(nestedModules) as [string,ModuleSpec][]){
  const previous=ansibleModules[name];
  ansibleModules[name]=previous?{options:{...previous.options,...extra.options},rules:[...previous.rules,...extra.rules]}:extra;
}
const extendedMeanings:Record<string,readonly string[]>={...collectionMeanings,...platformMeanings,...nestedMeanings};
export const qualifiedModule = (module: string) =>
  module.includes(".") ? module : "ansible.builtin." + module;
export const optionUrl = (module: string, key: string) => {
  const [namespace,collection,name] = qualifiedModule(module).split(".");
  const docs=collection==="builtin"?"ansible-core/2.20":"ansible/latest";
  return "https://docs.ansible.com/projects/"+docs+"/collections/"+namespace+"/"+collection+"/"+name+
    "_module.html#parameter-"+key;
};
export const ansibleUrls = new Set(
  Object.entries(ansibleModules).flatMap(([m, s]) =>
    parameters(s.options).map((k) => optionUrl(m, k)),
  ),
);
function parameters(options:Record<string,AnsibleOption>,base=""):string[]{
  return Object.entries(options).flatMap(([key,option])=>{
    const path=base+key;
    return [path,...(option.options?parameters(option.options,path+"/"):[])];
  });
}
export const ansibleCode = (module: string, rule: AnsibleRule) =>
  [module, rule.kind, ...(rule.scope ?? []), ...rule.keys, ...(rule.conditionId ? [rule.conditionId] : [])].join("/");
export const ruleParameter=(rule:AnsibleRule)=>[...(rule.scope??[]),rule.keys[0]].join("/");

function choicesFor(module:string,rule:AnsibleRule){
  let options=ansibleModules[module].options;
  for(const key of rule.scope??[])options=options[key].options!;
  return options[rule.keys[0]].choices!;
}
const rules = new Map(
  Object.entries(ansibleModules).flatMap(([module, s]) =>
    s.rules.map(
      (rule) => [ansibleCode(module, rule), { module, rule }] as const,
    ),
  ),
);

const meanings: Record<string, [string, string]> = {
  "apt.update_cache": [
    "При true apt обновляет индекс пакетов перед операцией.",
    "With true, apt refreshes its package index before the operation.",
  ],
  "apt_repository.update_cache": [
    "При true изменение репозитория запускает обновление индекса пакетов.",
    "With true, changing a repository triggers a package index refresh.",
  ],
  update_cache_retries: [
    "Это число повторных попыток обновить индекс пакетов после сбоя.",
    "This controls how many times to retry a failed package index refresh.",
  ],
  update_cache_retry_max_delay: [
    "Это верхний предел паузы между повторными попытками в секундах.",
    "This caps the delay between retries in seconds.",
  ],
  cache_valid_time: [
    "Укажите в секундах, как долго индекс пакетов считается свежим.",
    "Set how long the package index stays fresh, in seconds.",
  ],
  "apt.lock_timeout": [
    "Укажите, сколько секунд ждать освобождения блокировки базы пакетов.",
    "Set how many seconds to wait for the package database lock.",
  ],
  "apt.purge": [
    "При true удаление пакета также удаляет его конфигурацию.",
    "With true, removing a package also purges its configuration.",
  ],
  "apt.allow_downgrade": [
    "True разрешает установить версию пакета старше установленной.",
    "True allows installation of an older version of a package.",
  ],
  "apt.fail_on_autoremove": [
    "При true apt прервёт операцию, если для неё нужно удалить пакеты.",
    "With true, apt aborts the operation if it would remove packages.",
  ],
  backup: [
    "True сохраняет резервную копию изменяемого файла.",
    "True keeps a backup of the file being changed.",
  ],
  remote_src: [
    "True означает, что исходный файл уже доступен на управляемом узле.",
    "True means the source file is already available on the managed host.",
  ],
  validate_certs: [
    "True включает проверку сертификата при подключении по HTTPS.",
    "True enables certificate verification for HTTPS connections.",
  ],
  use_proxy: [
    "True разрешает использовать прокси из окружения управляемого узла.",
    "True permits using the managed host's proxy environment settings.",
  ],
  use_netrc: [
    "True разрешает читать учётные данные из ~/.netrc.",
    "True permits reading credentials from ~/.netrc.",
  ],
  force_basic_auth: [
    "При true заголовок Basic Auth отправляется с первым запросом.",
    "With true, the initial request includes the Basic authentication header.",
  ],
  "uri.status_code": [
    "Перечислите HTTP-коды, при которых задача должна считаться успешной, например [200, 204].",
    "List the HTTP status codes that should count as success, for example [200, 204].",
  ],
  "uri.body_format": [
    "Формат определяет, как модуль кодирует тело HTTP-запроса.",
    "This selects how the module encodes the HTTP request body.",
  ],
  "wait_for.connect_timeout": [
    "Это время одной попытки подключения в секундах. Общий срок ожидания задаёт timeout.",
    "This limits one connection attempt in seconds. The timeout argument limits the overall wait.",
  ],
  "git.depth": [
    "Укажите, сколько последних коммитов включить при неглубоком клонировании.",
    "Set the number of recent commits to fetch in a shallow clone.",
  ],
  "find.depth": [
    "Укажите предельную глубину обхода каталогов.",
    "Set the maximum directory traversal depth.",
  ],
  "find.use_regex": [
    "True интерпретирует шаблоны поиска как регулярные выражения, false использует маски файлов.",
    "True interprets search patterns as regular expressions. False uses filename globs.",
  ],
  "group.gid": [
    "Это числовой идентификатор группы в системе.",
    "This is the numeric group identifier on the system.",
  ],
  "group.non_unique": [
    "True разрешает повторно использовать GID другой группы.",
    "True allows reusing a GID already assigned to another group.",
  ],
  follow: [
    "True разрешает переход по символическим ссылкам.",
    "True allows following symbolic links.",
  ],
};
export function ansibleAdvice(module: string, rule: AnsibleRule, ru: boolean) {
  const key = rule.keys[0];
  const specific = module + "." + ruleParameter(rule).replaceAll("/",".");
  const meaning = extendedMeanings[specific] ?? meanings[specific] ?? meanings[key];
  return (
    (meaning ? meaning[ru ? 0 : 1] + " " : "") + ruleAdvice(module, rule, ru)
  );
}
function ruleAdvice(module: string, rule: AnsibleRule, ru: boolean) {
  const [key, other] = rule.keys,
    field = module + "." + ruleParameter(rule).replaceAll("/",".");
  const keys = rule.keys.join(", ");
  const owner=rule.scope?.length?module+"."+rule.scope.join("."):module;
  switch (rule.kind) {
    case "choice": {
      const allowed = choicesFor(module,rule).map(String)
        .join(", ");
      return ru
        ? "Параметр " +
            field +
            " принимает одно из значений " +
            allowed +
            ". Выберите нужное значение через Alt+Enter."
        : field +
            " accepts one of " +
            allowed +
            ". Use Alt+Enter to choose the intended value.";
    }
    case "list-choice": {
      const allowed=choicesFor(module,rule).map(String).join(", ");
      return ru
        ? "Каждый элемент "+field+" должен быть одним из значений "+allowed+". Через Alt+Enter можно заменить отдельный элемент."
        : "Each item in "+field+" must be one of "+allowed+". Use Alt+Enter to replace an individual item.";
    }
    case "bool":
      return ru
        ? "Параметр " +
            field +
            " включает или отключает настройку. Выберите true или false через Alt+Enter. Ansible также понимает yes/no, on/off и 1/0."
        : field +
            " is a switch. Choose true or false with Alt+Enter. Ansible also accepts yes/no, on/off and 1/0.";
    case "int":
      if(module.startsWith("ansible.windows."))return ru
        ? field+" принимает целое число от −2 147 483 648 до 2 147 483 647. В строке укажите только цифры и при необходимости знак."
        : field+" requires a signed 32-bit integer. Use decimal digits and an optional sign if writing it as a string.";
      return ru
        ? "Для " +
            field +
            " требуется целое число. Запишите количество цифрами. Строка с числом также допустима, если результат преобразования целый."
        : field +
            " requires a whole number. Enter the quantity in digits. Ansible also accepts a numeric string that converts to an integer.";
    case "float":
      return ru
        ? "Для " +
            field +
            " требуется число. Дробную часть отделяйте точкой, например 2.5."
        : field +
            " requires a number. Use a decimal point for a fractional value, for example 2.5.";
    case "list-int":
      return ru
        ? "Каждый элемент " +
            field +
            " должен преобразовываться в целое число. Проверьте значения по одному."
        : "Every element of " +
            field +
            " must convert to an integer. Check the values individually.";
    case "dict":
      return ru
        ? "В " +
            field +
            " передаётся словарь. Задайте пары ключей и значений, например в отдельном блоке YAML."
        : field +
            " takes a dictionary. Supply key-value pairs, for example in a nested YAML mapping.";
    case "list-dict":
      return ru
        ? "Каждый элемент "+field+" должен содержать пары ключей и значений. Оформите элемент отдельным объектом YAML."
        : "Each item in "+field+" must contain key-value pairs. Write each item as a YAML mapping.";
    case "required":
      return ru
        ? "Модулю " +
            owner +
            " требуется параметр " +
            key +
            ". Добавьте его в аргументы задачи и задайте значение для вашего окружения."
        : "The " +
            owner +
            " module needs " +
            key +
            ". Add it to the task arguments and set a value for your environment.";
    case "exclusive":
      if(rule.keys.length>2)return ru
        ? "В "+owner+" из группы "+keys+" можно задать только один параметр."
        : owner+" accepts only one parameter from "+keys+".";
      return ru
        ? "Параметры " +
            key +
            " и " +
            other +
            " задают взаимоисключающие варианты для " +
            owner +
            ". Выберите один и удалите другой из аргументов."
        : key +
            " and " +
            other +
            " select mutually exclusive alternatives for " +
            owner +
            ". Choose one and remove the other argument.";
    case "one-of":
      return ru
        ? "Модулю " +
            owner +
            " нужен хотя бы один из параметров " +
            keys +
            ". Укажите тот, который задаёт требуемую операцию."
        : owner +
            " needs at least one of " +
            keys +
            ". Supply the argument that selects the intended operation.";
    case "together":
      return ru
        ? "В " +
            owner +
            " параметры " +
            keys +
            " образуют группу. Задайте их вместе или опустите всю группу."
        : "In " +
            owner +
            ", " +
            keys +
            " form a group. Supply all of them together or omit the whole group.";
    case "required-if": {
      const value = JSON.stringify(rule.condition ?? rule.before[key]),
        needs = rule.keys.slice(1).join(", ");
      return ru
        ? "При " +
            field +
            " = " +
            value +
            (rule.any?" нужен хотя бы один параметр из ":" требуется ") +
            needs +
            ". Добавьте зависимый параметр или измените условие."
        : "When " +
            field +
            " is " +
            value +
            (rule.any?", supply at least one of ":", supply ") +
            needs +
            " or change the controlling argument.";
    }
    case "required-by":
      return ru
        ? "Параметр "+field+" требует "+rule.keys.slice(1).join(", ")+". Добавьте эти аргументы в ту же задачу."
        : field+" requires "+rule.keys.slice(1).join(", ")+". Supply these arguments in the same task.";
    default:
      throw new Error("Unknown Ansible argument rule " + rule.kind);
  }
}
export function ansibleExample(context: HelpContext, locale: "ru" | "en") {
  if (
    context.reference?.provider !== "ansible-core" ||
    context.source !== "Ansible"
  )
    return;
  const found = rules.get(String(context.code));
  if (!found) {
    const code=String(context.code), prefix=containerCode("");
    if (!code.startsWith(prefix)) return;
    const rule=code.slice(prefix.length);
    if (Object.hasOwn(containerCases,rule)) return dockerExample(rule,locale,
      optionUrl(dockerContainerModule,containerCases[rule].parameter));
    return;
  }
  const { module, rule } = found;
  const fragment = (args: Record<string, unknown>) => rule.scope?.length || rule.kind==="list-dict"
    ? stringify({[qualifiedModule(module)]:args},{version:"1.1"}).trimEnd()
    : qualifiedModule(module) +
    ":" +
    (Object.keys(args).length
      ? "\n" +
        Object.entries(args)
          .map(([key, value]) => "  " + key + ": " + JSON.stringify(value))
          .join("\n")
      : " {}");
  return {
    explanation: ansibleAdvice(module, rule, locale === "ru"),
    before: fragment(rule.before),
    after: fragment(rule.after),
    documentation: optionUrl(module, ruleParameter(rule)),
  };
}
