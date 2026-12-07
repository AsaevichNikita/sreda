import { errorMessage } from "./error-message";
const messages: Record<string, [string, string]> = {
  DEVOPS_GITHUB_URL: [
    "В поле GitHub URL вставьте HTTPS-ссылку на публичный репозиторий, например https://github.com/owner/repo. Ветку и папку укажите отдельно.",
    "Enter a public repository URL such as https://github.com/owner/repo. Use the separate branch and folder fields.",
  ],
  DEVOPS_GITHUB_REF: [
    "Проверьте поле «Ветка / коммит». Укажите имя ветки, SHA коммита или оставьте поле пустым для основной ветки.",
    "Enter a branch or commit SHA, or leave Branch / commit empty for the default branch.",
  ],
  DEVOPS_GITHUB_FOLDER: [
    "В поле «Папка» укажите путь от корня репозитория, например deploy/charts. Для корня оставьте поле пустым или введите точку.",
    "Enter a repository-relative folder such as deploy/charts. Leave it empty or enter a dot for the repository root.",
  ],
  DEVOPS_GITHUB_FOLDER_MISSING: [
    "В выбранной версии репозитория такой папки нет. Проверьте путь и регистр букв или очистите поле «Папка».",
    "Folder not found at this revision. Check the path and its capitalization, or clear Folder.",
  ],
  DEVOPS_GITHUB_NOT_FOUND: [
    "GitHub не нашёл публичный репозиторий, ветку или файл. Проверьте URL и попробуйте оставить поле ветки пустым.",
    "GitHub could not find the public repository, revision or file. Check its URL and try the default branch.",
  ],
  DEVOPS_GITHUB_LIMIT: [
    "GitHub ограничил доступ к API. Повторите позже или откройте локальную копию в режиме «Файлы проекта».",
    "GitHub restricted API access. Try again later or open a checkout under Project files.",
  ],
  DEVOPS_GITHUB_NETWORK: [
    "Не удалось связаться с GitHub. Проверьте сеть и доступ к api.github.com и raw.githubusercontent.com.",
    "Could not reach GitHub. Check connectivity to api.github.com and raw.githubusercontent.com.",
  ],
  DEVOPS_GITHUB_TIMEOUT: [
    "GitHub не ответил вовремя. Повторите запрос или укажите меньшую папку.",
    "GitHub timed out. Retry or select a smaller folder.",
  ],
  DEVOPS_GITHUB_TOO_LARGE: [
    "Ответ GitHub слишком большой. Откройте репозиторий локально и выберите «Файлы проекта».",
    "The GitHub response is too large. Open a local checkout under Project files.",
  ],
  DEVOPS_GITHUB_FORMAT: [
    "Не удалось прочитать список файлов GitHub. Повторите запрос или откройте проект локально.",
    "Could not read the GitHub inventory. Retry or open a local checkout.",
  ],
  DEVOPS_GITHUB_HTTP: [
    "GitHub вернул ошибку HTTP. Проверьте доступ к репозиторию и повторите запрос.",
    "GitHub returned an HTTP error. Check repository access and retry.",
  ],
  DEVOPS_CONFIG_PROJECT: [
    "Сначала откройте папку проекта с YAML, затем нажмите «Построить карту».",
    "Open the project folder containing YAML, then select Build map.",
  ],
  DEVOPS_CONFIG_INPUT: [
    "Выберите источник карты и повторите действие.",
    "Select a map source and retry.",
  ],
  DEVOPS_VALUES: [
    "Проверьте поле Values YAML. Нужен путь к существующему файлу от корня проекта. Для стандартного values.yaml оставьте поле пустым.",
    "Check Values YAML. Enter an existing file relative to the project root, or leave it empty for chart defaults.",
  ],
  DEVOPS_OVERLAY: [
    "Проверьте поле Kustomization YAML. Укажите файл, например overlays/demo/kustomization.yaml, или очистите поле.",
    "Enter an existing kustomization.yaml path, for example overlays/demo/kustomization.yaml, or clear the field.",
  ],
  DEVOPS_KUBE_NO_CONTEXT: [
    "В выбранном kubeconfig нет контекстов. Выберите файл конфигурации с разделом contexts.",
    "No contexts found. Choose a kubeconfig file containing contexts.",
  ],
  DEVOPS_KUBE_CONFIG_UNSELECTED: [
    "Нажмите «Выбрать kubeconfig», затем выберите контекст кластера.",
    "Choose a kubeconfig file and select the cluster context.",
  ],
  DEVOPS_KUBE_NO_VERSION: [
    "API кластера не вернул версию Kubernetes. Проверьте адрес сервера и выбранный контекст.",
    "No Kubernetes version returned. Check the server address and context.",
  ],
  DEVOPS_PROFILE_INPUT: [
    "Проверьте название профиля, имя Helm-релиза и пути рендера. Выберите Helm или Kustomize для одного профиля.",
    "Check the profile name, Helm release name, and render paths. Use either Helm or Kustomize for this profile.",
  ],
  DEVOPS_PROFILE_WORKSPACE: [
    "Откройте папку проекта, связанную с этим профилем, чтобы сравнить декларации с кластером.",
    "Open the project folder linked to this profile to compare its declarations with the cluster.",
  ],
  DEVOPS_PROFILE_CHART: [
    "В каталоге чарта не найден Chart.yaml. Укажите путь от корня связанного проекта.",
    "The chart directory has no Chart.yaml. Enter a path relative to the linked project root.",
  ],
  DEVOPS_TUNNEL_INPUT: [
    "Проверьте SSH-сервер, адрес Kubernetes со стороны SSH-сервера и номера портов от 1 до 65535.",
    "Check the SSH server, the Kubernetes host as seen from it, and port numbers from 1 to 65535.",
  ],
};
export function actionError(error: unknown, locale: "ru" | "en") {
  const message = errorMessage(error),
    ru = locale === "ru";
  if (message.startsWith("DEVOPS_PROFILE_BRANCH ")) {
    const branch = message.slice("DEVOPS_PROFILE_BRANCH ".length);
    return ru ? `Откройте рабочую копию ветки «${branch}», указанной в профиле.`
      : `Open the working copy of the profile branch “${branch}”.`;
  }
  if (message.startsWith("DEVOPS_PROFILE_NAMESPACE ")) {
    const scope = message.slice("DEVOPS_PROFILE_NAMESPACE ".length);
    return ru ? `Манифест относится к namespace «${scope}». Выберите его в профиле для сравнения.`
      : `The manifest belongs to namespace “${scope}”. Select it in the profile to compare.`;
  }
  if (message.startsWith("DEVOPS_INVALID_YAML "))
    return (
      (ru
        ? "Не удалось разобрать YAML. Проверьте отступы, двоеточия и повторяющиеся ключи в указанной строке: "
        : "Could not parse YAML. Check indentation, colons, and duplicate keys at ") +
      message.slice("DEVOPS_INVALID_YAML ".length)
    );
  if (message === "DEVOPS_NO_DECLARATIONS")
    return ru
      ? "В проекте нет деклараций Kubernetes. Откройте папку с манифестами или Helm-чартом."
      : "No Kubernetes declarations found. Open a manifest or Helm chart folder.";
  if (message.startsWith("DEVOPS_SETTINGS_BASELINE "))
    return (ru
      ? "Кластер вернул слишком большой или неполный список. Изменения настроек для этих ресурсов скрыты. Откройте YAML diff для нужного ресурса. "
      : "The cluster returned an oversized or incomplete list. Open the YAML diff for an individual resource to see its settings. ") +
      message.slice("DEVOPS_SETTINGS_BASELINE ".length);
  if (
    /Runtime request timed out|Unable to connect to the server|connection refused|TLS handshake timeout/i.test(
      message,
    )
  )
    return (
      (ru
        ? "Проверьте адрес API в kubeconfig и доступ к сети кластера. "
        : "Check the API address in kubeconfig and connectivity to the cluster. ") +
      message
    );
  if (
    /context .* does not exist|no context exists|context .* not found/i.test(
      message,
    )
  )
    return (
      (ru
        ? "Выберите существующий контекст в списке или вернитесь к системному kubeconfig. "
        : "Choose an existing context or switch back to the system kubeconfig. ") +
      message
    );
  const lookup = messages[message.split(/\s/)[0]];
  if (lookup) return lookup[ru ? 0 : 1];
  if (message === "Missing values file") return messages.DEVOPS_VALUES[ru ? 0 : 1];
  if (message === "Kustomization file not found")
    return messages.DEVOPS_OVERLAY[ru ? 0 : 1];
  if (message.startsWith("Overlay requires a local base:"))
    return ru ? "Откройте в IDE корень репозитория, содержащий overlay и его базовые манифесты. Проверьте путь в resources файла kustomization.yaml."
      : "Open the repository folder containing both the overlay and its base manifests. Check resources in kustomization.yaml.";
  if (message === "Invalid namespace") return ru ? "Проверьте имя пространства имён в YAML и в фильтре карты. Используйте строчные латинские буквы, цифры и дефисы." : "Check the namespace in the manifest and map filter. Use lowercase letters, digits and hyphens.";
  if (message === "Invalid Kubernetes identity") return ru ? "Проверьте apiVersion, kind и metadata.name выбранного YAML. Для Secret используйте вкладку окружения Pod." : "Check apiVersion, kind and metadata.name in the selected YAML. Inspect Secret references in the Pod environment tab.";
  if (/^(Invalid Pod|Invalid resource reference|No container)$/.test(message))
    return ru ? "Обновите карту и выберите существующий Pod и его контейнер. Контейнер мог быть заменён после обновления Deployment." : "Refresh the map and select a current Pod and container. A rollout may have replaced the container.";
  if (message === "Hubble CLI is unavailable") return ru ? "Для наблюдения через Hubble установите CLI hubble и укажите адрес Relay. Чтобы посмотреть ресурсы без Hubble, выберите «Топология»." : "Install the hubble CLI and enter the Relay address, or choose Topology to inspect resources.";
  if (/x509:.*(?:expired|not yet valid)/i.test(message))
    return ru ? "Проверьте время на компьютере и срок действия сертификатов API-сервера и kubeconfig. При истечении срока обновите соответствующий сертификат." : "Check the system clock and the validity dates of the API server and kubeconfig certificates. Renew the expired certificate.";
  if (/x509:.*unknown authority/i.test(message))
    return ru ? "Проверьте адрес API-сервера и центр сертификации в выбранном kubeconfig. Запросите актуальный kubeconfig у администратора кластера." : "Check the API server address and certificate authority in this kubeconfig. Obtain the current kubeconfig from the cluster administrator.";
  if (/forbidden/i.test(message))
    return (
      (ru
        ? "Недостаточно прав. Укажите разрешённый namespace и проверьте доступ текущего контекста к указанному ресурсу. "
        : "Access denied. Select an authorized namespace and check permissions for this resource. ") +
      message
    );
  if (/Unauthorized|provide credentials/i.test(message))
    return ru
      ? "Кластер отклонил учётные данные. Обновите токен в kubeconfig и повторите проверку подключения."
      : "Authentication failed. Renew your kubeconfig credentials and test the connection again.";
  if (/Invalid DevOps connection settings/.test(message))
    return ru
      ? "Проверьте контекст, namespace и адрес Hubble Relay. Namespace вводится строчными буквами, адрес Relay — в формате host:port."
      : "Check the context, lowercase namespace, and Hubble Relay address (host:port).";
  if (/Missing Kubernetes declaration|Pod UID changed/.test(message))
    return ru
      ? "Декларация или объект изменились. Обновите карту и выберите ресурс заново."
      : "The resource changed. Refresh the map and select it again.";
  if (/TOOL_MISSING:/.test(message))
    return ru
      ? `Инструмент ${message.split("TOOL_MISSING:").pop()} не найден. Установите его и добавьте в PATH или укажите путь к файлу в настройках Sreda.`
      : `${message.split("TOOL_MISSING:").pop()} was not found. Install it and add it to PATH, or set its executable path in Sreda settings.`;
  return message;
}
