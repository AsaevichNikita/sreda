type Entry = [pattern: RegExp, section: string, ru: string, en: string, adviceRu: string, adviceEn: string];
const catalog: Record<string, Entry> = {
  timeout: [/scrape timeout greater than scrape interval/, "scrape_config", "Тайм-аут превышает интервал сбора", "Scrape timeout exceeds the interval", "Уменьшите scrape_timeout до scrape_interval или увеличьте интервал для этого задания. Проверьте также значения в global.", "Reduce scrape_timeout to the scrape interval or increase the interval for this job. Check inherited global settings."],
  "dup-job": [/multiple scrape configs with job name/, "scrape_config", "Имя задания повторяется", "Duplicate scrape job", "Дайте заданиям разные job_name или объедините цели в одном задании.", "Choose unique job_name values or combine targets in one job."],
  "job-name": [/job_name is empty/, "scrape_config", "У задания нет имени", "Missing scrape job name", "Добавьте непустое уникальное job_name в элемент scrape_configs.", "Give the scrape_configs entry a unique, nonempty job_name."],
  target: [/is not a valid hostname/, "static_config", "Некорректный адрес цели", "Invalid target address", "В targets укажите узел и при необходимости порт. Протокол задайте в scheme, а путь — в metrics_path.", "Use a host and optional port in targets. Set the protocol in scheme and the request path in metrics_path."],
  duration: [/unknown unit .* in duration/, "configuration-file", "Неизвестная единица времени", "Unknown duration unit", "Запишите длительность в формате Prometheus, например 5s, 30ms или 1h30m.", "Use a Prometheus duration such as 5s, 30ms or 1h30m."],
  "dup-protocol": [/duplicated protocol in scrape_protocols/, "scrape_config", "Протокол сбора указан дважды", "Repeated scrape protocol", "Оставьте одно вхождение каждого протокола в порядке предпочтения.", "List each protocol once, in preference order."],
  protocol: [/unknown scrape protocol/, "scrape_config", "Неизвестный протокол сбора", "Unknown scrape protocol", "Выберите точное имя из списка в сообщении установленного promtool.", "Use an exact protocol name from the list reported by the installed promtool."],
  action: [/unknown relabel action/, "relabel_config", "Неизвестное действие relabel", "Unknown relabel action", "Проверьте написание action, например replace или hashmod.", "Check the action name, for example replace or hashmod."],
  modulus: [/hashmod requires non-zero modulus/, "relabel_config", "Для hashmod нужен ненулевой modulus", "Hash modulus must be nonzero", "Укажите положительное число корзин в modulus того же правила.", "Set modulus to the intended positive bucket count in this rule."],
  "relabel-target": [/action requires 'target_label' value/, "relabel_config", "Отсутствует целевая метка", "Missing target label", "Задайте в target_label имя метки, куда будет записан результат.", "Set target_label to the label that will receive the result."],
  "equal-fields": [/equal action requires only/, "relabel_config", "Лишние поля сравнения меток", "Unsupported label comparison fields", "Для keepequal и dropequal задайте только source_labels и target_label помимо самого action.", "For keepequal and dropequal, specify only source_labels and target_label alongside action."],
  "label-fields": [/label(?:drop|keep) action requires only/, "relabel_config", "Лишние поля отбора имён меток", "Unsupported label filter fields", "Помимо labeldrop или labelkeep оставьте только regex для отбора имён меток.", "Keep just action and the regex matching label names for labeldrop or labelkeep."],
  "case-fields": [/'replacement' can not be set/, "relabel_config", "Лишнее поле replacement", "Unsupported replacement field", "Уберите replacement. Преобразование регистра записывает преобразованный текст в target_label.", "Remove replacement. A case transformation writes the converted text to target_label."],
  regex: [/error parsing regexp/, "relabel_config", "Ошибка регулярного выражения", "Invalid regular expression", "Проверьте группы, классы символов и экранирование по синтаксису RE2.", "Check groups, character classes and escapes against RE2 syntax."],
  "auth-conflict": [/at most one of basic_auth, oauth2/, "http_config", "Несколько способов аутентификации", "Conflicting authentication methods", "Выберите способ, который принимает endpoint, и оставьте его параметры в этом HTTP-клиенте.", "Keep the authentication method accepted by the endpoint and its settings in this HTTP client."],
  "auth-basic": [/authorization type cannot be set to "basic"/i, "http_config", "Basic задан в секции authorization", "Basic credentials in authorization", "Перенесите параметры логина и пароля в basic_auth.", "Configure the username and password in basic_auth."],
  "tls-keypair": [/must be configured when a client (?:certificate|key) is configured/, "tls_config", "Неполная пара ключа и сертификата", "Incomplete TLS key pair", "Укажите соответствующие друг другу клиентский сертификат и закрытый ключ. Для файлов используйте пути, видимые процессу Prometheus.", "Configure a matching client certificate and private key. Use paths visible to the Prometheus process."],
  "oauth-id": [/oauth2 client_id must be configured/, "oauth2", "Не указан OAuth client_id", "Missing OAuth client ID", "Задайте идентификатор клиента, выданный провайдером OAuth.", "Set client_id to the client identifier issued by your OAuth provider."],
  "oauth-url": [/oauth2 token_url must be configured/, "oauth2", "Не указан адрес выдачи токена", "Missing OAuth token endpoint", "Задайте token_url провайдера для получения токена.", "Set token_url to the provider's token endpoint."],
  "dns-port": [/port is required in DNS-SD/, "dns_sd_config", "Не указан порт цели DNS", "Missing DNS target port", "Для A, AAAA и MX задайте port экспортера. Для SRV порт берётся из записи DNS.", "Set the exporter's port for A, AAAA or MX records. SRV records supply the port."],
  "dns-type": [/invalid DNS-SD records type/, "dns_sd_config", "Неподдерживаемый тип записи DNS", "Unsupported DNS record type", "Выберите SRV, A, AAAA или MX в соответствии с записью DNS.", "Choose SRV, A, AAAA or MX to match the DNS record."],
  "dns-names": [/DNS-SD config must contain at least one/, "dns_sd_config", "Пустой список DNS-имён", "Empty DNS discovery names", "Добавьте в names хотя бы одно DNS-имя, по которому искать цели.", "Provide at least one DNS name to look up in names."],
  "file-sd": [/is not valid for file discovery/, "file_sd_config", "Некорректный путь к списку целей", "Invalid discovery file pattern", "Укажите файл .json, .yml или .yaml. Маска * допускается в последней части пути. Для контейнера используйте путь после монтирования.", "Use a .json, .yml or .yaml file. A wildcard belongs in the last path component. In a container, use the path as mounted."],
  "file-list": [/file service discovery config must contain at least one/, "file_sd_config", "Пустой список файлов обнаружения", "Empty file discovery list", "Добавьте в files путь или маску файлов, содержащих группы целей.", "Add a path or file pattern for target groups to files."],
  "http-url": [/URL scheme must be 'http' or 'https'/, "http_sd_config", "Неподдерживаемая схема URL", "Unsupported discovery URL scheme", "Укажите HTTP или HTTPS адрес сервиса обнаружения целей.", "Use the HTTP or HTTPS endpoint of the discovery service."],
  role: [/unknown Kubernetes SD role/, "kubernetes_sd_config", "Неизвестная роль обнаружения Kubernetes", "Unknown Kubernetes discovery role", "Задайте тип ресурса, например pod, service или endpointslice.", "Set the resource type, for example pod, service or endpointslice."],
  "selector-role": [/role supports only .* selectors/, "kubernetes_sd_config", "Селектор другого типа ресурса", "Incompatible discovery selector", "Сопоставьте role селектора с типами ресурсов, доступными выбранной роли обнаружения.", "Use a selector role supported by the chosen Kubernetes discovery role."],
  other: [/(?!)/, "configuration-file", "Prometheus отклонил конфигурацию", "Prometheus rejected the configuration", "Откройте указанное поле и сверьте сообщение promtool со справочником конфигурации.", "Check the reported field and promtool message against the configuration reference."],
};
for (const [code, pattern, key, section] of [
  ["token-source","bearer_token & bearer_token_file","bearer_token","http_config"],
  ["password-source","basic_auth password,","password","http_config"],
  ["username-source","basic_auth username,","username","http_config"],
  ["credential-source","authorization credentials &","credentials","http_config"],
  ["tls-ca-source","ca, ca_file","ca","tls_config"],
]) {
  catalog[code]=[new RegExp("at most one of "+pattern),section,"Несколько источников для "+key,"Multiple sources for "+key,
    "Выберите один источник для "+key+". Путь к файлу должен быть доступен процессу Prometheus.",
    "Choose one source for "+key+". A file path must be accessible to the Prometheus process."];
}
const url=(section:string)=>"https://prometheus.io/docs/prometheus/latest/configuration/configuration/#"+section;
export const promConfigUrls=new Set(Object.values(catalog).map(entry=>url(entry[1])));
export function configCode(message:string) {
  return Object.keys(catalog).find(code=>catalog[code][0].test(message))??"other";
}
export function promConfigHelp(code:string,locale:"ru"|"en"){
  if(!Object.hasOwn(catalog,code))return;
  const [,section,ru,en,adviceRu,adviceEn]=catalog[code];
  return {id:"prometheus-config/"+code,documentation:url(section),title:locale==="ru"?ru:en,
    explanation:locale==="ru"?adviceRu:adviceEn,action:"",matched:true};
}
