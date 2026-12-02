const reference = "https://docs.docker.com/reference/compose-file/";
export const resourcePairs = [
  {key:"scale", other:"deploy.replicas", kind:"count", ru:"число реплик", en:"replica count"},
  {key:"cpus", other:"deploy.resources.limits.cpus", kind:"cpu", ru:"лимит CPU", en:"CPU limit"},
  {key:"mem_limit", other:"deploy.resources.limits.memory", kind:"memory", ru:"лимит памяти", en:"memory limit"},
  {key:"mem_reservation", other:"deploy.resources.reservations.memory", kind:"memory", ru:"резерв памяти", en:"memory reservation"},
  {key:"pids_limit", other:"deploy.resources.limits.pids", kind:"count", ru:"лимит процессов", en:"process limit"},
] as const;

const advice = new Map(resourcePairs.map(pair => [
  pair.key as string, {
    ru:["Настройки задают разный " + pair.ru, "Поля " + pair.key + " и " + pair.other + " задают один и тот же параметр сервиса. Выберите через Alt+Enter, какое из двух значений использовать в обоих местах."],
    en:["Conflicting " + pair.en, pair.key + " and " + pair.other + " configure the same service setting. Use Alt+Enter to choose which value both fields should use."],
    url:reference + (pair.key === "scale" ? "services/" : "container-spec/") + "#" + pair.key,
  },
]));
advice.set("named-replicas",{
  ru:["Несколько реплик получат одно имя контейнера","Compose назначает имя из container_name каждому экземпляру, а имя должно быть уникальным. Чтобы сохранить количество реплик, удалите container_name. Чтобы сохранить имя, выберите одну реплику через Alt+Enter."],
  en:["Several replicas would receive the same container name","Compose assigns container_name to each instance and container names must be unique. Remove container_name to keep the replica count, or use Alt+Enter to keep the name and run a single replica."],
  url:reference+"services/#container_name",
});
advice.set("health-command",{
  ru:["Неверный режим команды healthcheck","В списке healthcheck.test первый элемент задаёт способ проверки. CMD запускает команду с отдельными аргументами, CMD-SHELL передаёт строку оболочке, NONE отключает проверку."],
  en:["Invalid health check command mode","The first element of a healthcheck.test list selects the execution mode. CMD runs a command with separate arguments, CMD-SHELL runs a shell command string, and NONE disables the check."],
  url:reference+"workload-spec/#healthcheck",
});
const scaleDiscussion = "https://stackoverflow.com/questions/70148404/create-multiple-containers-of-the-same-service-with-docker-compose/70148568";
advice.set("desktop-propagation",{
  ru:["Docker Desktop не поддерживает распространение монтирований","Текущий контекст Docker ведёт в Docker Desktop. С rprivate контейнер увидит исходное монтирование, а новые вложенные монтирования хоста в нём не появятся. Для node_exporter это ограничивает наблюдение за файловыми системами. Для Linux-хоста с настроенной передачей монтирований можно сохранить прежний режим."],
  en:["Docker Desktop does not support mount propagation","The current Docker context points to Docker Desktop. With rprivate the container sees the initial mount but will not receive subsequent nested mounts from the host. This limits filesystem monitoring in node_exporter. Keep the existing mode for a Linux host configured for propagation."],
  url:"https://docs.docker.com/engine/storage/bind-mounts/#configure-bind-propagation",
});
advice.set("empty-mount-mode",{
  ru:["После двоеточия отсутствует режим монтирования","Последнее двоеточие открывает пустую секцию. Удалите его для режима по умолчанию или укажите ro для доступа только на чтение."],
  en:["Missing mount mode after the colon","The last colon starts an empty section. Remove it to use the default mode or specify ro for read-only access."],
  url:reference+"container-spec/#volumes",
});
export const composeServiceUrls = new Set([...advice.values()].map(item => item.url).concat(scaleDiscussion));
export function composeServiceHelp(code: unknown, locale: "ru" | "en") {
  const item = typeof code === "string" && advice.get(code);
  if (item) return {id:"compose-service/"+code,title:item[locale][0],explanation:item[locale][1],action:"",documentation:item.url,
    discussion:code === "named-replicas" ? scaleDiscussion : undefined,matched:true};
}
