import type { DevOpsNode } from "../shared/devops";
import type { Locale } from "../shared/types";

const issues: Record<NonNullable<DevOpsNode["sourceIssue"]>, Record<Locale, string>> = {
  "no-project": {
    ru: "Откройте проект с манифестами или чартом, чтобы найти исходник.",
    en: "Open the project containing the manifests or chart to find the source.",
  },
  "linked-file-missing": {
    ru: "Путь из аннотации sreda.dev/source не найден в рабочем проекте. Откройте репозиторий с этим файлом.",
    en: "The path from sreda.dev/source is unavailable in this workspace. Open the repository containing it.",
  },
  "helm-missing": {
    ru: "Helm не найден. Укажите путь к Helm в настройках инструментов и обновите карту.",
    en: "Helm was not found. Configure its executable in Tools and refresh the map.",
  },
  "helm-metadata": {
    ru: "На ресурсе есть отметка Helm, но отсутствуют имя или namespace релиза. Сверьте его с манифестами проекта.",
    en: "The resource is marked as managed by Helm, but release name or namespace metadata is missing. Check the project manifests.",
  },
  "helm-read": {
    ru: "Не удалось получить сохранённый манифест Helm. Проверьте доступ к релизу в выбранном контексте.",
    en: "The stored Helm manifest could not be read. Check access to the release in the selected context.",
  },
  "helm-template": {
    ru: "Шаблон установленного релиза не найден в этом проекте. Откройте репозиторий чарта или проверьте параметры рендера в карте файлов.",
    en: "The installed release template was not found in this project. Open the chart repository or check rendering settings in the project-file map.",
  },
  "helm-limit": {
    ru: "Достигнут лимит чтения релизов Helm. Выберите namespace этого релиза и обновите карту.",
    en: "The Helm release lookup limit was reached. Select the release namespace and refresh the map.",
  },
  "index-limit": {
    ru: "Достигнут лимит поиска в проекте. Откройте папку с нужными манифестами или чартом.",
    en: "The project indexing limit was reached. Open the directory containing the manifests or chart.",
  },
  "no-match": {
    ru: "В проекте не найдена декларация с тем же типом, namespace и именем. Уточните репозиторий или способ поставки.",
    en: "No declaration with the same kind, namespace, and name was found. Check the repository or deployment method.",
  },
};

const evidence: Record<NonNullable<DevOpsNode["sourceMatch"]>, Record<Locale, string>> = {
  "declared-link": {
    ru: "Ссылка из аннотации ресурса.",
    en: "Link from the resource annotation.",
  },
  "helm-release": {
    ru: "Путь шаблона найден в манифесте установленного Helm-релиза. Ссылка открывает файл рабочей копии.",
    en: "The template path was found in the installed Helm release manifest. The link opens the working copy.",
  },
  workspace: {
    ru: "Совпадение с файлом рабочего проекта. Версия поставки пока неизвестна.",
    en: "A matching declaration in the working project. The deployed revision is unknown.",
  },
  "profile-render": {
    ru: "Совпадение с рендером выбранного профиля. SHA поставки ещё не подтверждён.",
    en: "Match from the selected profile render. The deployed SHA is unverified.",
  },
};

export function sourceExplanation(node: DevOpsNode, locale: Locale) {
  return node.sourceMatch ? evidence[node.sourceMatch][locale]
    : issues[node.sourceIssue ?? "no-match"][locale];
}
