# Установка и выпуск Sreda

## Установка и обновление

Выберите установщик для своей ОС и архитектуры в [GitHub Releases](https://github.com/AsaevichNikita/sreda/releases/latest). Для обновления закройте Sreda и запустите установщик новой версии. На Mac замените приложение в Applications. На Linux запустите новый AppImage. Сверьте номер версии в верхней панели IDE.

Файл `SHA256SUMS.txt` содержит контрольные суммы установщиков и заметок. Исходники того же выпуска доступны в архивах **Source code**. Для проверки подписи Windows откройте свойства установщика или выполните `Get-AuthenticodeSignature` с путём к файлу. Статус `NotSigned` у неподписанного пакета может сопровождаться предупреждением об издателе. DMG выпускаются без нотарификации Apple. На рабочем компьютере действуют правила установки вашей организации.

Компиляторы, SDK и инфраструктурные CLI устанавливаются отдельно. Sreda ищет их в PATH и стандартных папках, а также принимает полный путь в **Настройки → Инструменты разработки**. Для живой карты Kubernetes нужен `kubectl`. [Ручная проверка карты и diff](devops-manual-test.ru.md)

Локальный ИИ входит в каждый установщик с версии 0.5.31. Файл модели занимает около 491 МБ на диске. При первом обращении Sreda запускает движок на процессоре. Дискретная видеокарта не требуется. На Windows для движка могут понадобиться библиотеки Microsoft Visual C++ Redistributable x64, на Linux нужны libgomp и OpenSSL 3. Для больших файлов и карт может потребоваться уменьшить вложение или выбрать свой API. Сетевой доступ к стороннему серверу нужен при явном подключении внешнего MCP или удалённого API.

При сборке из исходников `pnpm dist` и `pnpm package` автоматически получают движок и веса и проверяют их по SHA-256. Для запуска из исходников выполните `pnpm prepare:ai` перед первым обращением к локальному помощнику. Сборочный кеш расположен в `.sreda/local-ai-cache`. Лицензии входят в каталог `resources/local-ai` установленного приложения.

При включённой публикации на рабочий стол Windows после обновления ярлыков скрипт убирает прежние локальные сборки Sreda в `release-<версия>` и `Sreda/Builds`. Открытая старая сборка будет проверена повторно при следующей публикации.

## Как выпускается версия

1. Увеличьте `version` в `package.json` и добавьте `docs/releases/v<версия>.md`. В заметках опишите видимые изменения, требования к запуску и существенные ограничения проверки.
2. Отправьте проверенный коммит в `main`. [Desktop release](https://github.com/AsaevichNikita/sreda/actions/workflows/release.yml) запускается автоматически и берёт исходники конкретного коммита.
3. Actions собирает Windows x64, Linux x64, macOS Apple Silicon и macOS Intel. На каждом раннере открывает редактор и карту из собранного пакета. После успешных проверок создаёт тег и публикует установщики, заметки и SHA-256 в GitHub Releases.

После успешной публикации патча Actions удаляет из GitHub Releases выпуски с меньшим номером патча в той же серии. Например, выпуск `v0.5.28` удалит релизы `v0.5.1`–`v0.5.27` вместе с их установщиками. Базовый выпуск `v0.5.0`, релизы других серий и все Git-теги сохраняются.

Опубликованную версию можно повторно проверить через [Test published installers](https://github.com/AsaevichNikita/sreda/actions/workflows/installed-release.yml). Он скачивает файлы с GitHub и проверяет их SHA-256 перед запуском. При сбое выпуска откройте журнал Desktop release и повторите упавшие задания. Изменения после публикации получают следующий номер версии.

## Подпись Windows через Microsoft Artifact Signing

Создайте профиль сертификата **Public Trust** и подтвердите личность издателя в Azure. Настройте федеративный доступ GitHub Actions для `repo:AsaevichNikita/sreda:ref:refs/heads/main` и назначьте этой учётной записи роль **Artifact Signing Certificate Profile Signer** на нужный профиль. [Настройка Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) · [Федеративный доступ GitHub Actions](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect)

В **Settings → Secrets and variables → Actions → Variables** добавьте параметры профиля.

| Переменная | Значение |
| --- | --- |
| `SREDA_AZURE_CLIENT_ID` | Идентификатор приложения Azure |
| `SREDA_AZURE_TENANT_ID` | Идентификатор каталога Azure |
| `SREDA_AZURE_SUBSCRIPTION_ID` | Идентификатор подписки |
| `SREDA_AZURE_SIGNING_ENDPOINT` | Региональный HTTPS-адрес Artifact Signing |
| `SREDA_AZURE_SIGNING_ACCOUNT` | Имя учётной записи Artifact Signing |
| `SREDA_AZURE_SIGNING_PROFILE` | Имя профиля Public Trust |
| `SREDA_AZURE_SIGNING_PUBLISHER` | Имя издателя из профиля сертификата |
| `SREDA_WINDOWS_SIGNING` | `azure` для включения обязательной подписи |

После включения CI проверяет подпись и отметку времени у `Sreda.exe` и установщика. Сбой подписи останавливает публикацию. Подтверждённое имя издателя отображается в Windows. SmartScreen также учитывает репутацию файла и политики рабочей машины. [Как Windows проверяет приложения](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen/)
