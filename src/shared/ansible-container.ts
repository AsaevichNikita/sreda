import { Pair, Scalar, stringify, YAMLMap } from "yaml";
import catalog from "./ansible-container-cases.json" with { type: "json" };

export const dockerContainerModule = "community.docker.docker_container";
export const mountOptions: Record<string, readonly string[]> = catalog.mountOptions;
export const containerCases: Record<string, {
  parameter:string;
  before:Record<string,unknown>;
  after:Record<string,unknown>;
  keyboard:boolean;
}> = catalog.cases;

export const containerCode = (rule:string)=>dockerContainerModule+"/preprocess/"+rule;

const explanations: Record<string, readonly [string,string]> = {
  "mount-source": [
    "Для bind и npipe нужен source. Укажите путь на стороне хоста Docker, который будет подключён к target.",
    "A bind or npipe mount needs source. Supply the path on the Docker host to mount at target.",
  ],
  "mount-target-duplicate": [
    "Два элемента mounts используют одну точку подключения внутри контейнера. Оставьте один элемент или задайте разные target.",
    "Two entries in mounts use the same destination inside the container. Keep one entry or give them different targets.",
  ],
  "mount-target-legacy-duplicate": [
    "Список volumes и блок mounts назначают одну точку подключения внутри контейнера. Оставьте одно объявление или выберите другой путь.",
    "The volumes list and mounts block use the same destination inside the container. Keep one declaration or choose another destination.",
  ],
  "volume-target-duplicate": [
    "Несколько строк volumes подключаются к одной точке внутри контейнера. Выберите разные пути назначения.",
    "Multiple volumes entries mount to the same location inside the container. Give them different destinations.",
  ],
  "mount-tmpfs-size": [
    "Для tmpfs_size задайте размер в байтах или используйте суффикс, например 64M или 64MB.",
    "For tmpfs_size, supply bytes or add a size suffix, such as 64M or 64MB.",
  ],
  "mount-tmpfs-mode": [
    "Для tmpfs_mode запишите права доступа восьмеричными цифрами в строке, например \"0700\".",
    "Write tmpfs_mode as a string of octal permission digits, such as \"0700\".",
  ],
  "mount-tmpfs-count": [
    "В каждом элементе tmpfs_options допустима одна настройка. Разнесите пары по отдельным элементам списка.",
    "Each item in tmpfs_options can set one option. Put each key-value pair in its own list item.",
  ],
  "mount-tmpfs-key": [
    "Ключ в элементе tmpfs_options должен быть строковым именем параметра монтирования, например mode или uid.",
    "A tmpfs_options key must be a mount option name written as a string, such as mode or uid.",
  ],
  "mount-tmpfs-value": [
    "Значение tmpfs_options должно быть строкой или null. Для числового значения укажите текст в кавычках.",
    "A tmpfs_options value must be a string or null. Quote a numeric value to pass it as text.",
  ],
  "volume-mode": [
    "После последнего двоеточия в volumes перечислите режимы через запятую, например ro,rprivate.",
    "After the last colon in a volumes entry, use a comma-separated list of mount modes, such as ro,rprivate.",
  ],
  "publish-all": [
    "Для автоматической публикации портов задайте publish_all_ports: true и уберите элемент all из published_ports.",
    "To publish ports automatically, set publish_all_ports to true and remove all from published_ports.",
  ],
  "publish-addr": [
    "Укажите числовой IPv4-адрес или IPv6-адрес в квадратных скобках. Для localhost можно выбрать адрес петли 127.0.0.1 или [::1].",
    "Supply a numeric IPv4 address or a bracketed IPv6 address. For localhost, choose the loopback address 127.0.0.1 or [::1].",
  ],
  "publish-bracket": [
    "Закройте квадратную скобку после IPv6-адреса, затем укажите порты через двоеточие. Например [::1]:8080:80.",
    "Close the square bracket after the IPv6 address, then add the colon-separated ports. For example, use [::1]:8080:80.",
  ],
  "publish-parts": [
    "Сопоставление порта состоит из порта контейнера и необязательных порта и адреса хоста. Заключите IPv6-адрес в квадратные скобки.",
    "A mapping takes a container port plus an optional host port and host address. Enclose any IPv6 address in square brackets.",
  ],
  "publish-protocol": [
    "После порта контейнера через косую черту указывается один протокол, например 80/tcp.",
    "Use at most one protocol after the slash following the container port, such as 80/tcp.",
  ],
  "publish-target": [
    "Порт контейнера в published_ports указывается целым числом. Для нескольких портов используйте числовой диапазон.",
    "The container port in published_ports must be an integer. Use a numeric range to publish several ports.",
  ],
  "publish-target-range": [
    "В диапазоне портов контейнера сначала идёт меньший номер, затем больший. Например 80-81.",
    "A container-port range starts with the lower port and ends with the higher port. For example, use 80-81.",
  ],
  "publish-source-range": [
    "Для нескольких портов контейнера задайте числовой диапазон портов хоста. Начало должно быть меньше либо равно концу.",
    "When publishing several container ports, specify a numeric host-port range. Its start must not exceed its end.",
  ],
  "expose-scalar": [
    "Элемент exposed_ports указывает целочисленный порт контейнера. Протокол можно добавить через косую черту.",
    "An exposed_ports entry names an integer container port. You can add the protocol after a slash.",
  ],
  "expose-range": [
    "Диапазон в exposed_ports задаётся двумя числами от меньшего к большему. Например 80-81.",
    "Write an exposed_ports range as two numbers from lowest to highest. For example, use 80-81.",
  ],
  "env-string": [
    "Docker ожидает строку для значения переменной окружения. Заключите числа и логические значения в кавычки. Для шаблонов можно привести результат к строке фильтром string.",
    "Docker expects a string for an environment variable. Quote numbers and booleans. For templates, use the string filter when the result needs conversion.",
  ],
  "log-option-string": [
    "Параметры драйвера журналов передаются строками. Заключите числа и логические значения в кавычки, чтобы Ansible не преобразовывал их автоматически.",
    "Log driver options are sent as strings. Quote numbers and booleans to avoid automatic conversion by Ansible.",
  ],
};

export function dockerAdvice(rule:string, locale:"ru"|"en") {
  if (rule.startsWith("mount-option-")) {
    const option=rule.slice("mount-option-".length), allowed=mountOptions[option].join(", ");
    return locale==="ru"
      ? "Поле mounts."+option+" применяется к типам "+allowed+". Уберите его из этого элемента или выберите подходящий тип подключения."
      : "The mounts."+option+" option applies to mount types "+allowed+". Remove it from this entry or choose a compatible mount type.";
  }
  if (rule.startsWith("health-duration-")) {
    const field=rule.slice("health-duration-".length);
    return locale==="ru"
      ? "Для healthcheck."+field+" укажите время числом с единицей, например 500ms или 1m30s. Единицы записываются от крупной к мелкой."
      : "For healthcheck."+field+", supply a number followed by a unit, such as 500ms or 1m30s. List units from largest to smallest.";
  }
  return explanations[rule][locale==="ru"?0:1];
}

export function dockerFixtureArgs(rule:string, corrected:boolean) {
  const {before,after}=containerCases[rule];
  if (corrected || rule!=="mount-tmpfs-key") return corrected?after:before;
  const [mount]=before.mounts as Record<string,unknown>[];
  const [option]=mount.tmpfs_options as Record<string,unknown>[];
  const numericKey=new YAMLMap();
  numericKey.items.push(new Pair(new Scalar(0),new Scalar(option["0"])));
  return {...before,mounts:[{...mount,tmpfs_options:[numericKey]}]};
}

export function dockerExample(
  rule:string,
  locale:"ru"|"en",
  documentation:string,
) {
  const format=(corrected:boolean)=>stringify({
    [dockerContainerModule]:{name:"demo",image:"nginx:alpine",...dockerFixtureArgs(rule,corrected)},
  },{version:"1.1"}).trimEnd();
  return {explanation:dockerAdvice(rule,locale),before:format(false),after:format(true),documentation};
}
