# Проверенное покрытие диагностик Sreda

**В текущей сверке Sreda 0.4.94 подтверждено 4 275 новых причин от базы 0.4.18, в том числе 1 337 с проверенным применением Alt+Enter.** Все обязательные подтверждения базы 0.4.18 присутствуют. Команда `node scripts/diagnostics/audit.mjs --check` завершилась успешно. [Регресс и замеры](verification.ru.md#версия-0494-на-windows-x64)

В отдельных выпусках после 0.4.18 поэтапно подтверждено 4 987 причин. Таблицы ниже сохраняют результаты полной сверки 0.4.26, в которой подтверждены 306 новых причин, из них 144 с Alt+Enter. Текущий результат и список ожидающих записей доступны через `node scripts/diagnostics/audit.mjs --json`.

В 0.4.90 штатная команда `alloy validate` из Grafana Alloy 1.22.0 проверила 5 924 пары для 175 компонентов. Среди них 4 701 пример с опечатками в именах аргументов, 839 с опечатками в именах вложенных блоков и 384 с пропущенными обязательными аргументами. Для всех пар в русской и английской версиях собранной IDE сверили расположение, пояснение и исчезновение сообщения после исправления. В 110 примерах дополнительно применили Alt+Enter и сравнили весь сохранённый файл. После объединения повторов прирост составил 2 231 причину, из них 86 с проверенным применением Alt+Enter. Команда сверки — `node scripts/diagnostics/alloy-evidence.mjs`. [Синтаксис Alloy](https://grafana.com/docs/alloy/latest/get-started/syntax/) · [Штатный валидатор](https://grafana.com/docs/alloy/latest/reference/cli/validate/)

В 0.4.89 валидатор Loki 3.7.8 проверил 1 561 пару конфигураций. В их числе 421 случай с логическими значениями, 578 с числами и 562 с длительностями. В русской и английской Windows-сборках для каждого случая проверили пояснение, ссылку на раздел справочника, применение Alt+Enter и исчезновение сообщения. После каждой серии правок сравнили весь сохранённый YAML с ожидаемым содержимым. Повторяющиеся настройки подключения, кеша и других общих компонентов учли один раз. Прирост составил 576 разных причин, для всех есть проверенные правки через Alt+Enter. Команда сверки — `node scripts/diagnostics/loki-evidence.mjs`. [Справочник Loki](https://grafana.com/docs/loki/latest/configure/) · [Исходник штатного валидатора](https://github.com/grafana/loki/blob/v3.7.8/cmd/loki/main.go) · [Разбор длительности в YAML](https://stackoverflow.com/questions/51774563/yaml-unmarshal-errors-cannot-unmarshal-string-into-time-duration-in-golang/68803711)

В 0.4.88 проверили 440 сценариев Logstash. Из них 33 относятся к синтаксису Pipeline и 407 к настройкам 51 плагина из дистрибутива 9.5.7. Исходный и исправленный варианты проверили штатным парсером или валидатором соответствующего плагина. В Windows-сборке проверили пояснения и ссылки на документацию на русском и английском, исчезновение каждого замечания после исправления и точное содержимое файлов после 169 правок через Alt+Enter. После учёта повторов добавилась 431 причина, из них 164 с клавиатурной правкой. Команда сверки — `node scripts/diagnostics/logstash-evidence.mjs`. [Структура Pipeline](https://www.elastic.co/docs/reference/logstash/configuration-file-structure) · [Справочник плагинов](https://www.elastic.co/docs/reference/logstash/plugins/) · [Разбор ошибки с оператором присваивания](https://stackoverflow.com/questions/51837155/logstash-not-working-with-elastic)

В 0.4.87 проверили 39 сценариев Jenkins Declarative Pipeline, включая имена и значения осей матрицы, аргументы `when`, подстановки в `environment` и форму директив. Для каждой диагностики сверили соответствующий код в закреплённом исходнике Pipeline Model Definition. В Windows-сборке проверили пояснения, ссылки на справочник и исчезновение сообщений после исправления в обеих локализациях. Десять правок применили через Alt+Enter с проверкой точного содержимого файла. После учёта повторов добавились 36 причин, из них 10 с клавиатурными правками. Команда сверки — `node scripts/diagnostics/jenkins-directive-evidence.mjs`. [Синтаксис Pipeline](https://www.jenkins.io/doc/book/pipeline/syntax/) · [Тесты Jenkins](https://github.com/jenkinsci/pipeline-model-definition-plugin/blob/6e7193cec599b402ee79ee9afc5b8a417eb43967/pipeline-model-definition/src/test/java/org/jenkinsci/plugins/pipeline/modeldefinition/ValidatorTest.java) · [Разбор значений оси матрицы](https://stackoverflow.com/questions/59844846/declarative-pipeline-with-dynamic-matrix-axis-values/61486428)

В 0.4.86 проверили 39 ошибок и предупреждений из функций подготовки аргументов `community.docker.docker_container` 5.4.0. Среди них несовместимый тип маунта, совпадающие точки подключения из `volumes` и `mounts`, формат IPv6 в записи порта, длительности healthcheck и передача чисел в параметрах журналирования. Подготовка исправленных аргументов завершилась без соответствующих сообщений. В Windows-сборке сверили пояснения и исчезновение диагностик в обеих локализациях, применили 24 правки через Alt+Enter и сравнили весь сохранённый YAML. После учёта повторов добавились 22 причины, из них 14 с клавиатурными правками. Команда сверки — `node scripts/diagnostics/ansible-container-evidence.mjs`. [Документация Docker Container](https://docs.ansible.com/projects/ansible/latest/collections/community/docker/docker_container_module.html) · [Публикация портов Docker](https://docs.docker.com/engine/network/port-publishing/) · [Разбор значений env](https://stackoverflow.com/questions/56544069/ansible-ambiguous-env-value/56546450)

В Sreda 0.4.85 валидатор Ansible Core 2.20.0 отклонил исходные аргументы и принял исправленные в 175 сценариях для девяти модулей community.docker 5.4.0 и kubernetes.core 6.6.0. Среди проверенных полей — политики перезапуска Docker, вложенные параметры маунтов и healthcheck, параметры экспорта BuildKit, ожидание состояния и Server-Side Apply в Kubernetes. В Windows-сборке проверены пояснения, примеры и исчезновение сообщений на русском и английском. Через Alt+Enter применили 68 правок и сверили сохранённый YAML, включая соседние элементы списков. После учёта повторов прирост составил 133 причины, из них 50 с клавиатурной правкой. Команда сверки — `node scripts/diagnostics/ansible-nested-evidence.mjs`. [Docker Container](https://docs.ansible.com/projects/ansible/latest/collections/community/docker/docker_container_module.html) · [Docker Swarm Service](https://docs.ansible.com/projects/ansible/latest/collections/community/docker/docker_swarm_service_module.html) · [Kubernetes](https://docs.ansible.com/projects/ansible/latest/collections/kubernetes/core/k8s_module.html) · [Разбор политики перезапуска](https://stackoverflow.com/questions/48913211/ansible-docker-container-restart-always-in-docker-service)

В 0.4.83 проверили 658 ошибок аргументов в 101 модуле: 48 в ansible.windows 3.9.2, 34 в community.docker 5.4.0 и 19 в kubernetes.core 6.6.0. Для 209 случаев использовали Ansible.Basic, для остальных 449 — ArgumentSpecValidator из ansible-core 2.20.0 и спецификации коллекций. В собранной IDE на Windows x64 проверили пояснения и исчезновение замечаний на русском и английском, а также применили 347 правок через Alt+Enter. Для правок элементов списков сверили сохранение соседних значений. В финальной Windows-сборке отдельный тест подтвердил распознавание трёх коллекций в автономном maintenance.yml и правку одного элемента profiles. Предыдущие 264 сценария Ansible повторно прошли в обеих локализациях. После объединения совпадающих причин прирост составил 380, из них 202 с клавиатурной правкой. Команда сверки — `node scripts/diagnostics/ansible-platform-evidence.mjs`. [ansible.windows](https://docs.ansible.com/projects/ansible/latest/collections/ansible/windows/index.html) · [community.docker](https://docs.ansible.com/projects/ansible/latest/collections/community/docker/index.html) · [kubernetes.core](https://docs.ansible.com/projects/ansible/latest/collections/kubernetes/core/index.html) · [Разбор аргумента release_values](https://stackoverflow.com/questions/72020657/ansible-loop-with-dict-as-ansible-loop-var-key-value-error-argument-release-v)

В 0.4.82 проверили 264 ошибки аргументов в 38 модулях ansible.builtin, ansible.posix 2.2.2 и community.general 14.0.1. Для каждого примера валидатор ansible-core 2.20.0 разобрал спецификацию модуля, отклонил исходные аргументы с ожидаемой причиной и принял исправленные. В собранной IDE на Windows x64 проверили пояснения и примеры на русском и английском, исчезновение замечаний и 158 правок через Alt+Enter. Для клавиатурных правок сверили все аргументы задач в сохранённом YAML и сохранение комментария. Повторные ошибки общих аргументов и совпадающих правил DNF и DNF5 учтены один раз. Прирост составил 201 причину, из них 132 с клавиатурной правкой. Команды сверки — `python scripts/diagnostics/check-ansible-collections.py` и `node scripts/diagnostics/ansible-collection-evidence.mjs`. [ansible.posix](https://docs.ansible.com/projects/ansible/latest/collections/ansible/posix/index.html) · [community.general](https://docs.ansible.com/projects/ansible/latest/collections/community/general/index.html) · [Различия состояний mount](https://stackoverflow.com/questions/57693539/how-does-the-mount-module-work-in-ansible)

В 0.4.81 в импортированном проекте на Windows x64 проверили 17 ошибок GitLab CI и восемь контрольных конфигураций в русской и английской IDE. Сверили пояснения, переходы к заданиям в основном и подключённом файлах, восемь правок через Alt+Enter и исчезновение замечаний после повторной проверки. Для 14 примеров независимый gitlab-ci-local 4.77.1 в режиме проверки графа отклонил исходный вариант и принял исправленный. Правила для артефактов из той же стадии, сочетания needs с dependencies и глубины наследования сверили с документацией и исходным кодом GitLab. Внешние и условные include показывают результат частичной проверки. После исключения повторов добавились семь причин, две с клавиатурной правкой. Команды сверки — `node scripts/diagnostics/gitlab-pipeline-evidence.mjs` и `node scripts/diagnostics/check-gitlab-ci-local.mjs`. [Синтаксис GitLab CI](https://docs.gitlab.com/ci/yaml/) · [Проверка dependencies](https://gitlab.com/gitlab-org/gitlab/-/blob/master/lib/gitlab/ci/config/entry/job.rb) · [Задания с условным needs](https://stackoverflow.com/questions/79031909/in-merge-request-gitlab-ci-shows-error-that-previous-job-needs-another-job-but-i/79042566)

В 0.4.80 в собранной Sreda на Windows x64 проверили 37 правил Hadolint 2.15.1 на русском и английском. Dockerfile и Containerfile открывали в импортированном Python-проекте. Для каждого правила сверили пояснение, ссылку, переход к отмеченной строке и исчезновение целевого замечания после правки. Девять правок применили через Alt+Enter и сверили сохранённый файл. Отдельно проверили, что IDE оставляет команду с конвейером и подстановкой переменной для ручного редактирования. В счётчик вошли 20 новых причин, пять с клавиатурной правкой. Повторы с Dockerfile Language Server и общие причины для разных менеджеров пакетов учтены один раз. Команда сверки — `node scripts/diagnostics/hadolint-evidence.mjs`. [Справочник Dockerfile](https://docs.docker.com/reference/dockerfile/) · [Правила Hadolint](https://github.com/hadolint/hadolint#rules) · [Разбор CMD и ENTRYPOINT](https://stackoverflow.com/questions/21553353/what-is-the-difference-between-cmd-and-entrypoint-in-a-dockerfile)

В 0.4.79 в собранной Sreda на Windows x64 проверили 59 предупреждений ShellCheck для sh и dash на русском и английском. Переход из «Проблем» открыл строку ошибки в каждом примере. После правки предупреждение исчезло, а исправленный скрипт прошёл отдельную проверку ShellCheck и синтаксическую проверку dash. В 15 случаях применили Alt+Enter и сравнили результат в Bash и dash по выводу, коду выхода и содержимому файлов в 20 запусках. Контрольный скрипт Bash с массивом не получил предупреждение о переносимости. В общий счётчик вошли 39 причин, из них 10 с клавиатурной правкой. Команды сверки — `node scripts/diagnostics/shell-portability-evidence.mjs` и `node scripts/diagnostics/check-sh-runtime.mjs`. [Поддержка pipefail](https://www.shellcheck.net/wiki/SC3040) · [Массивы Bash](https://www.gnu.org/software/bash/manual/html_node/Arrays.html)

В 0.4.78 на Windows x64 проверили 36 кодов ShellCheck 0.11.0 в собранной IDE с русским и английским интерфейсом. Скрипты открыли в импортированной папке. Для каждого кода посмотрели пояснение и ссылку в «Проблемах», изменили и сохранили скрипт в редакторе, дождались новой версии диагностики и сверили файл с независимым запуском ShellCheck. В четырёх случаях правку применили через Alt+Enter. После объединения сообщений об одной причине и исключения прежнего покрытия добавились 19 причин, три с клавиатурной правкой. Перехват потока явным перенаправлением в конвейере и в подстановке команды учтён один раз. Команда сверки — `node scripts/diagnostics/shell-command-evidence.mjs`. [Проверка статуса команды](https://www.shellcheck.net/wiki/SC2319) · [Перенаправления в Bash](https://www.gnu.org/software/bash/manual/html_node/Redirections.html) · [Разбор кода возврата при local](https://stackoverflow.com/questions/9524623/exit-code-of-command-substitution-in-bash-local-variable-assignment)

В 0.4.77 проверили 36 ошибочных конфигураций ServiceMonitor и PodMonitor в русской и английской собранной IDE на Windows x64. В 17 примерах применили Alt+Enter и сверили сохранённый YAML целиком. После правки каждое замечание исчезло. При сверке использовали схему CRD v0.88.0, ресурсы из локальной сборки kubectl kustomize и promtool для настроек сбора. Отдельно проверили четыре корректных варианта выбора пространства имён, селектора меток и необязательного ключа. Прирост после объединения повторов составил восемь причин, две с клавиатурным исправлением. Команда сверки — `node scripts/diagnostics/monitor-evidence.mjs`. [API Prometheus Operator](https://prometheus-operator.dev/docs/api-reference/api/) · [Имена портов ServiceMonitor](https://prometheus-operator.dev/docs/platform/troubleshooting/#using-textual-port-number-instead-of-port-name)

В 0.4.76 в импортированном проекте проверили 31 некорректный манифест PrometheusRule в собранной IDE на Windows x64, на русском и английском. В 18 примерах ошибку подтвердил валидатор по схеме CRD v0.88.0, в 13 — promtool 3.10.0 на извлечённых правилах. В 20 примерах применили Alt+Enter и сверили сохранённый исходный YAML целиком. После правки во всех случаях схема приняла ресурс и promtool успешно проверил одно правило. Отдельно проверили правку во втором ресурсе PrometheusRule в файле с ConfigMap. В прирост вошли семь причин, из них четыре с проверенной правкой. Повторное использование ранее учтённых диагностик PromQL исключено из прироста. Команда сверки — `node scripts/diagnostics/operator-evidence.mjs`. [API Prometheus Operator](https://prometheus-operator.dev/docs/api-reference/api/#monitoring.coreos.com/v1.PrometheusRule) · [Операторы PromQL](https://prometheus.io/docs/prometheus/latest/querying/operators/) · [Пример различия форматов Kubernetes и promtool](https://stackoverflow.com/questions/76783878/prometheus-how-to-run-unit-tests-against-prometheusrule-kubernetes-manifests)

В 0.4.75 проверены 38 сценариев `promtool test rules` в импортированном проекте на Windows x64 с русским и английским интерфейсом. В 37 случаях promtool 3.10.0 завершился с ошибкой, в одном вернул успех с предупреждением о пустой маске файлов. В редакторе применили 24 правки через Alt+Enter. Для каждого сценария сверили сохранённый YAML и получили SUCCESS без предупреждений при повторном запуске. Отдельно проверили два упавших утверждения в одном файле и переход из результата оповещения к исходному правилу, подключённому по маске. Прирост после объединения причин — 10, из них 4 с проверенной клавиатурной правкой. Команда сверки — `node scripts/diagnostics/prometheus-test-evidence.mjs`. [Тестирование правил Prometheus](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/)

В 0.4.74 в основном YAML Prometheus проверили 34 ошибочные конфигурации на русском и английском в Windows x64. В каждом случае promtool 3.10.0 отклонил исходный файл и принял исправленный, а пояснение исчезло после повторной проверки в IDE. В восьми примерах применили Alt+Enter и сверили весь сохранённый файл. После исключения повторов, общих опечаток и ограничений схемы прибавились 12 причин, две с подтверждённой клавиатурной правкой. Команда сверки — `node scripts/diagnostics/prometheus-config-evidence.mjs`. [Конфигурация Prometheus](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) · [Разбор URL в targets](https://stackoverflow.com/questions/64466197/prometheus-not-a-valid-hostname)

В 0.4.73 в русской и английской сборках для Windows x64 проверили 42 ошибки в файлах правил Prometheus. Каждый исходный файл отклонил promtool 3.10.0, а после правки в редакторе принял оба правила. Пояснение проверили в панели «Проблемы», в 12 примерах применили Alt+Enter и сверили сохранённый YAML целиком. В отдельных проверках метки группы исключали ложное совпадение, а переопределение метки в правиле создавало дубликат со ссылками на обе строки. После объединения повторов и исключения ограничений исходной схемы, общих синтаксических ошибок и опечаток прирост составил 19 причин, из них 6 с клавиатурным исправлением. Команда сверки — `node scripts/diagnostics/prometheus-rules-evidence.mjs`. [Правила записи](https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/) · [Операторы](https://prometheus.io/docs/prometheus/latest/querying/operators/) · [Подзапрос после выражения](https://stackoverflow.com/questions/74721180/promql-calculate-the-sum-over-time-of-the-product-of-two-instant-vectors).

В 0.4.72 проверили 19 примеров вызова локального workflow и ручного запуска GitHub Actions. Девять из них дополнительно воспроизвели в папке без Git. На Windows x64 прошли оба набора для русского и английского интерфейсов. Проверка включала переход к строке объявления обязательного параметра или секрета, сохранение значения и комментария при переименовании ключа и повторную проверку исправленного файла. Для независимой сверки использовали actionlint 1.7.12 в отдельной Git-копии. После объединения вариантов и исключения ограничений, уже покрытых схемой, прирост составил восемь причин, из них четыре с применением через Alt+Enter. Команда сверки — `node scripts/diagnostics/actions-workflow-evidence.mjs --calls`. [Руководство GitHub](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows) · [Примеры actionlint](https://github.com/rhysd/actionlint/blob/v1.7.12/docs/checks.md#reusable-workflows) · [Разбор передачи секрета](https://stackoverflow.com/questions/77215900/reusable-workflow-doesnt-recognize-secrets).

В 0.4.71 проверили 15 примеров GitHub Actions в русском и английском интерфейсах на Windows x64. Для каждого проверили исходное сообщение actionlint 1.7.12, пояснение IDE и исчезновение замечания после исправления. В прирост вошли десять причин, включая цикл зависимостей, недоступный контекст и несовместимые исключения матрицы. Четыре опечатки исправили через Alt+Enter. В том же импортированном проекте проверили подсказку каталога при разных значениях runs-on. Команда сверки — `node scripts/diagnostics/actions-workflow-evidence.mjs`. [Синтаксис workflow](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) · [Доступность контекстов](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#context-availability) · [Пример условия на уровне задания](https://stackoverflow.com/questions/75844035/github-action-how-to-reference-env-variable-in-the-job-and-step-if-condition).

В 0.4.70 проверили 31 проблемный пример Helm на Windows x64. Временный чарт находился внутри импортированного Python-проекта. В русской и английской Sreda проверили пояснение, переход из «Проблем» в метаданные или шаблон и повторную проверку после редактирования. Все исправленные чарты прошли `helm lint --strict` и сформировали ConfigMap через `helm template` с Helm 4.3.2. В восьми примерах правка применена через Alt+Enter. Прирост после исключения ранее покрытых ошибок схемы и общих ошибок вызовов составил 15 причин, в том числе три с проверенной клавиатурной правкой. Команда сверки — `node scripts/diagnostics/helm-chart-evidence.mjs`. [Метаданные чарта](https://helm.sh/docs/topics/charts/) · [Проверка шаблонов](https://helm.sh/docs/chart_template_guide/debugging/) · [Разбор отсутствующего родительского объекта в values](https://stackoverflow.com/questions/61154736/helm-chart-fails-with-nil-pointer-evaluating-interface-when-trying-to-evalu)

В Sreda 0.4.69 на Windows x64 проверили 15 ошибок сборки Kustomize в импортированном Python-проекте. Для каждого примера kubectl 1.36.1 со встроенным Kustomize 5.8.1 отклонил исходный набор файлов. В русской и английской IDE прочитали пояснение, внесли исправление и проверили исчезновение сообщения. Повторная локальная сборка вернула ожидаемый ConfigMap, включая изменённые поля в сценариях с патчами и заменами. Семь примеров исправили через Alt+Enter. Опечатки в ключах уже учтены в прежнем покрытии, а взаимоисключающие внешние и встроенные правила патча и замены объединены. Прирост составил 12 причин, из них шесть с проверенной клавиатурной правкой. Команда сверки — `node scripts/diagnostics/kustomize-evidence.mjs`. [Руководство Kubernetes](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/) · [Патчи](https://kubectl.docs.kubernetes.io/references/kustomize/kustomization/patches/) · [Замена полей](https://kubectl.docs.kubernetes.io/references/kustomize/kustomization/replacements/)

В 0.4.68 в русской и английской сборке под Windows x64 проверили исправление пустой секции в конце `./cfg:/etc/app:`. Docker Compose 5.7.1 отклонил исходный файл, затем принял его после Alt+Enter. Предупреждение о `rslave` в локальном контексте Docker Desktop проверили отдельно. После Alt+Enter в разобранной конфигурации сохранились точка монтирования и доступ только на чтение. В счётчик вошла одна новая причина с клавиатурной правкой. Для проверки запуска контейнера требуется работающий Docker Engine. Команда сверки — `node scripts/diagnostics/compose-mount-evidence.mjs`. [Синтаксис томов](https://docs.docker.com/reference/compose-file/container-spec/#volumes) · [Распространение монтирований](https://docs.docker.com/engine/storage/bind-mounts/#configure-bind-propagation)

В Sreda 0.4.66 панель «Проблемы» объясняет 39 видов сообщений LLVM LLD о сценариях компоновки ELF. Из сообщения можно перейти в подключённый сценарий. Когда LLD опускает номер строки, IDE использует команду компоновки и однозначное совпадение в её сценарии. При переполнении памяти переход открывает объявление области, при опечатке в имени — место ссылки. Если несколько мест подходят или файл изменён, исходное сообщение остаётся доступным.

На Windows x64 в импортированном Ninja-проекте с исходниками C и C++ проверили 44 неудачные сборки с LLD 23.1.6. Для каждого примера в русском и английском интерфейсах проверили пояснение, повторную сборку и запуск исправленной программы в Ubuntu через WSL. Программа вывела `elf-42` и завершилась с кодом 0. В 12 примерах правку внесли через Alt+Enter. После объединения повторов добавилось 29 причин, в том числе девять с проверенной клавиатурной правкой. Команда сверки — `node scripts/diagnostics/elf-script-evidence.mjs --recorded`. [Сценарии LLD](https://lld.llvm.org/ELF/linker_script.html) · [Области MEMORY](https://sourceware.org/binutils/docs/ld/MEMORY.html) · [Сегменты PHDRS](https://sourceware.org/binutils/docs/ld/PHDRS.html) · [Пример переполнения области](https://stackoverflow.com/questions/76150549/ld-linker-define-section-in-elf-file-with-arbitrary-unallocated-data)

Sreda 0.4.65 распознаёт 12 дополнительных ошибок и одно предупреждение в манифестах Deployment и Service. В импортированном Java-проекте открыли файл `local.yaml` с несколькими документами. В собранной Windows x64 IDE проверили 21 пример на русском и английском, в том числе селектор без нужной метки, два нулевых лимита обновления и явный порт узла у внутреннего Service. В каждом примере проверили пояснение, применили выбранную правку через Alt+Enter и сверили сохранённый файл. При отключённой привязке сессий Kubernetes принимает Service и отбрасывает sessionAffinityConfig. IDE помечает этот случай предупреждением. После исправления каждого примера замечание исчезло. Для readiness-пробы также проверили сохранность комментария и отмену с повтором. Проверки выполнялись локально, без обращения к кластеру. Команда сверки — `node scripts/diagnostics/kubernetes-workload-evidence.mjs --recorded`. [Deployment](https://kubernetes.io/docs/reference/kubernetes-api/apps/deployment-v1/) · [Pod](https://kubernetes.io/docs/reference/kubernetes-api/core/pod-v1/) · [Service](https://kubernetes.io/docs/reference/kubernetes-api/core/service-v1/) · [Применение значений по умолчанию в Kubernetes](https://github.com/kubernetes/kubernetes/blob/v1.34.0/pkg/apis/core/v1/defaults.go#L99-L115) · [Пример несовпадения меток](https://stackoverflow.com/questions/62832078/k8s-deployment-error-selector-does-not-match-template-labels)

В Sreda 0.4.64 появилась проверка путей выполнения через отдельный процесс clang-tidy. В собранной Windows x64 IDE проверили 18 диагностик на программах C и C++, в девяти случаях применили Alt+Enter. Для каждого примера проверили исходную позицию, пояснение на русском и английском, чистый повторный анализ и запуск исправленной программы. После сверки с предыдущими выпусками прибавилось шесть различных причин. В отдельном импортированном проекте анализ использовал каталог заголовков и определение макроса из `compile_commands.json`, а также дополнительное правило из проектного `.clang-tidy`. Из «Проблем» перешли на оператор деления в закрытом заголовке и затем по примечанию на вызов в `main.cpp`. Проверили точность колонок при CRLF, кириллице и эмодзи до места ошибки. Команда сверки — `node --import tsx scripts/diagnostics/clang-flow-evidence.mjs --recorded`. [Clang Static Analyzer](https://clang.llvm.org/docs/analyzer/checkers.html) · [Чтение после перемещения](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/use-after-move.html) · [Доступ к optional](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/unchecked-optional-access.html) · [Разбор состояния после std::move](https://stackoverflow.com/questions/20850196/what-is-left-in-a-variable-after-using-stdmove-on-it)

В Sreda 0.4.63 проверили 45 диагностик C++ для контейнеров, указателей, копирования объектов и связанных ошибок. Для каждой есть воспроизводимый пример, русское и английское пояснения и ссылка на документацию LLVM. В собранной IDE на Windows x64 каждое предупреждение или подсказка исчезли после исправления, а исправленная программа завершилась с ожидаемым результатом. В 31 примере правку применили через Alt+Enter. После объединения повторов и сверки с исходной базой прибавилось 20 причин, шесть из которых подтверждены с клавиатурной правкой. В отдельной лабораторной без файлов настройки включили профиль из палитры, исправили неполный вызов `vector::erase` и запустили программу. Команда сверки — `node scripts/diagnostics/tidy-container-evidence.mjs --recorded`. [Границы времени жизни string_view](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/dangling-handle.html) · [Владение массивом через unique_ptr](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/unique-ptr-array-mismatch.html) · [Удаление диапазона](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/inaccurate-erase.html) · [Разбор erase–remove](https://stackoverflow.com/questions/39019806/using-erase-remove-if-idiom)

В Sreda 0.4.62 на Windows x64 проверили 21 диагностику установки и экспорта CMake на 26 примерах импортированного проекта. Прибавилось 12 различных причин. Для каждого примера проверили пояснения на русском и английском, переход из «Проблем» к нужной строке и успешный запуск после правки. В восьми примерах правку применили через Alt+Enter. Один из них воспроизводит сообщение `install unknown error.` при опечатке в правах доступа. Sreda указывает на `OWNER_RAED` и предлагает `OWNER_READ`. Для всех 26 примеров проверили файлы сборки или установки. Ещё один проект подключил установленную библиотеку после переноса в другой каталог, скомпоновался и вернул ожидаемое значение 42. Команда сверки — `node --import tsx scripts/diagnostics/cmake-import-evidence.mjs --install --recorded`. [Установка в CMake](https://cmake.org/cmake/help/latest/command/install.html) · [Экспорт целей](https://cmake.org/cmake/help/latest/command/export.html) · [Зависимости пакетов](https://cmake.org/cmake/help/latest/manual/cmake-packages.7.html) · [Разбор ошибки отсутствующей зависимости](https://stackoverflow.com/questions/67227735/cmake-target-not-in-export-set)

В Sreda 0.4.61 проверили 24 правила clang-tidy на 29 программах C и C++. Для каждого проверили русское и английское пояснения, исходный пример и исправленную программу. В собранной IDE на Windows x64 после исправления предупреждение или подсказка исчезали, а программа завершалась с ожидаемым результатом. В 21 программе применили Alt+Enter, что охватывает 18 правил. После объединения повторов прибавилось 20 причин. Отдельно в импортированной лабораторной создали профиль через палитру команд и исправили второе из двух одинаковых сообщений на одной строке. Правка сохранила кириллический комментарий, несохранённый текст и соседний `static_assert`. Команда сверки — `node scripts/diagnostics/tidy-library-evidence.mjs --recorded`. [Пустое сообщение static_assert](https://clang.llvm.org/extra/clang-tidy/checks/modernize/unary-static-assert.html) · [Время жизни объекта, удерживающего ресурс](https://clang.llvm.org/extra/clang-tidy/checks/bugprone/unused-raii.html) · [Неявное копирование в цикле](https://clang.llvm.org/extra/clang-tidy/checks/performance/implicit-conversion-in-loop.html) · [Разбор типа элемента std::map](https://stackoverflow.com/questions/62863726/why-does-const-stdpairk-v-in-range-based-for-loop-on-stdmap-not-work)

В Sreda 0.4.60 исправили запуск импортированных проектов Make и Ninja, в которых `cl.exe` компилирует и сразу вызывает компоновщик. В версии 0.4.59 оба тестовых проекта собирались, затем кнопка «Запустить» теряла путь к программе. На Windows x64 в каждом проекте запустили три цели с разным выводом и вернулись к первой. Проверили имя из `/Fe`, из `/link /OUT` и имя по умолчанию, пути с пробелами и кириллицей и параметры из файла UTF-16LE. Это исправление запуска учитывается отдельно от диагностик. [Проверка в IDE](../tests/e2e/compiler-driver-target.spec.ts) · [Правила имени программы в MSVC](https://learn.microsoft.com/en-us/cpp/build/reference/fe-name-exe-file)

В Sreda 0.4.59 проверили 24 программы C++, которые собираются, но завершаются с необработанным исключением. Для каждой программы в русской и английской версиях IDE на Windows x64 проверили исходное сообщение, пояснение, пример исправления и ссылку на документацию. После правки в редакторе повторный запуск вернул ожидаемый результат, а сообщение исчезло из «Проблем». Среди случаев — доступ к пустому optional, чтение другой альтернативы variant, неверный диапазон символов в регулярном выражении и повторная установка значения promise. После объединения повторов прибавилось 16 причин. Команда сверки — `node scripts/diagnostics/cpp-runtime-evidence.mjs --recorded`. [Доступ к альтернативам variant](https://eel.is/c++draft/variant.get) · [Правила для promise](https://eel.is/c++draft/futures.promise) · [Причины ошибок регулярных выражений](https://eel.is/c++draft/re.err) · [Разбор исключения std::get](https://stackoverflow.com/questions/48817080/why-stdget-for-variant-throws-on-failure-instead-of-being-undefined-behaviour)

В Sreda 0.4.58 проверили 43 программы C++20 с ошибками в optional и variant. Каждую исправили и запустили, в 28 примерах использовали Alt+Enter в редакторе и после ошибки в закрытом заголовке при отключённом clangd. Вставку заголовка array вместе с заменой типа отменили одним Ctrl+Z. Отдельно проверили выбор третьей из трёх одинаковых альтернатив после смены активного индекса. При объединении повторов прибавилось 25 причин. Сверка — `node scripts/diagnostics/cpp-optional-variant-evidence.mjs --recorded`. [Наблюдение за optional](https://eel.is/c++draft/optional.observe) · [Доступ к альтернативам variant](https://eel.is/c++draft/variant.get) · [Разбор get_if](https://stackoverflow.com/questions/69270929/is-there-any-practical-reason-why-stdget-if-stdvariant-takes-a-variant-arg)

В Sreda 0.4.57 проверили девять примеров с пропущенным стандартным заголовком в импортированном проекте C++ без CMake. Среди них псевдонимы пространств имён, литералы времени, строк и комплексных чисел, календарный год и вектор. Для каждого примера выбрали заголовок через Alt+Enter в двух режимах. В первом файл был открыт в редакторе с clangd, во втором ошибку обнаружила сборка и панель «Проблемы» открыла закрытый заголовок. Все примеры исправляют уже учтённую причину. [Сценарии в собранной IDE](../tests/e2e/cpp-namespace-includes.spec.ts) · [Псевдонимы пространств имён](https://eel.is/c++draft/namespace.alias) · [Заголовок filesystem](https://eel.is/c++draft/fs.filesystem.syn)

В Sreda 0.4.56 проверили 35 программ C++20 с ошибками в единицах времени, часах и календарных датах. Каждую проверили в редакторе с clangd и при сборке импортированного проекта с ошибкой в закрытом заголовке и отключённым clangd. В 25 примерах правку применили через Alt+Enter в обоих режимах. Все исправленные программы запустились и вернули ожидаемый результат. Отдельная программа проверила выбор системных часов и нулевой номер воскресенья. После объединения совпадений прибавилось 24 причины. Сверка серии — `node scripts/diagnostics/cpp-chrono-evidence.mjs --recorded`. [Преобразование длительности](https://eel.is/c++draft/time.duration.cast) · [Нумерация дней недели](https://eel.is/c++draft/time.cal.wd.members) · [Отсчёт времени от эпохи](https://stackoverflow.com/questions/18022927/convert-high-resolution-clock-time-into-an-integer-chrono)

В Sreda 0.4.55 проверили 12 исправлений Compose в `stack-local.yaml`, открытом в импортированном Java-проекте. Во всех примерах Docker Compose 5.7.1 сначала отклонил файл, а после выбора исправления через Alt+Enter принял его при `docker compose config -q`. Редактор сохранил комментарии и кавычки. Проверили обе стороны конфликта настроек и отмену одной правки, меняющей сразу два поля. Добавились три причины: противоречащие значения настроек сервиса и deploy, фиксированное имя контейнера у нескольких реплик, недопустимый режим команды healthcheck. Сверка — `node scripts/diagnostics/compose-service-evidence.mjs --recorded`. [Параметры контейнера](https://docs.docker.com/reference/compose-file/container-spec/) · [Проверка работоспособности](https://docs.docker.com/reference/compose-file/workload-spec/#healthcheck) · [Пример конфликта имён](https://stackoverflow.com/questions/70148404/create-multiple-containers-of-the-same-service-with-docker-compose/70148568)

В Sreda 0.4.54 проверили навигацию по двум определениям функции и двум местам вызова функции без реализации. В обоих случаях закрытые файлы назывались `part.cpp` и находились в разных каталогах с кириллицей и пробелами. Из уведомления LLD открыли каждый файл на нужной строке, исправили исходник в редакторе, запустили программу и проверили исчезновение ошибки. Обе причины были учтены ранее. [LLD](https://lld.llvm.org/) · [Правило одного определения в C++](https://eel.is/c++draft/basic.def.odr)

В Sreda 0.4.53 проверили 54 примера с выражениями генератора CMake, включая условное подключение библиотек, свойства целей и операции над списками. В каждом примере IDE показала пояснение и открыла строку выражения. В 24 примерах применили правку через Alt+Enter. После исправления каждый проект запустил программу с выводом `target-42`. Из 39 распознанных вариантов сообщений 11 прибавились к общему счётчику после объединения повторов. Сверка серии — `node scripts/diagnostics/cmake-import-evidence.mjs --genex --recorded`. [Выражения генератора CMake](https://cmake.org/cmake/help/latest/manual/cmake-generator-expressions.7.html)

В Sreda 0.4.52 проверили переход из трёх ошибок шаблонов C++ в закрытый заголовок импортированного проекта. Когда Clang указывает на ошибку в библиотеке и сообщает, где шаблон использован в проекте, кнопка в панели «Проблемы» открывает эту строку. Для двух ошибок доступа через `shared_ptr` применили Alt+Enter. Для обращения `std::get<2>` к массиву из двух элементов изменили индекс в редакторе. Все три исправленные программы собраны и запущены. В одном примере перед ошибкой стояли табуляция и русский комментарий, проверка подтвердила точную позицию курсора. Эти проверки расширили поддержку ранее учтённых случаев. [Операции shared_ptr](https://eel.is/c++draft/util.smartptr.shared.obs) · [Диагностика Clang](https://clang.llvm.org/docs/UsersManual.html#controlling-how-clang-displays-diagnostics)

В Sreda 0.4.51 проверены 32 программы C++20 с ошибками владения через `unique_ptr`, `shared_ptr` и `weak_ptr`. Каждый пример прошёл в редакторе и при сборке импортированного проекта с закрытым заголовком. В 14 примерах правку применили через Alt+Enter. Исправленные программы проверяли время жизни объекта, равенство указателей или значения элементов массива. После объединения повторов прибавилось 18 причин. Сверка — `node scripts/diagnostics/cpp-owner-evidence.mjs --recorded`. [Владение массивом](https://eel.is/c++draft/unique.ptr.runtime) · [Наблюдение через weak_ptr](https://eel.is/c++draft/util.smartptr.weak) · [Разбор наблюдения за unique_ptr](https://stackoverflow.com/questions/29059343/why-cant-a-weak-ptr-be-constructed-from-a-unique-ptr)

В Sreda 0.4.50 проверили 26 программ на C17 с `_Generic`, требованиями выравнивания и атомарными объектами. Для каждой проверили пояснение в редакторе и при запуске проекта с ошибкой в закрытом заголовке, затем собрали и выполнили исправленную программу. В проектах с явным выравниванием проверяли также адрес переменной. В 18 примерах применили Alt+Enter. Два случая с недостижимой ветвью `_Generic` дополнительно запустили при обычной строгости компилятора. До правки обе программы успешно выполнили ветвь `default`, после правки — ожидаемую типизированную ветвь. Прирост после объединения повторов составил 14 причин. Сверка — `node scripts/diagnostics/c-declaration-evidence.mjs --recorded`. [Выбор типа в _Generic](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=97) · [Разбор преобразований управляющего выражения WG14](https://www.open-std.org/jtc1/sc22/wg14/issues/c11c17/issue0481.html) · [Атомарные типы](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=139) · [Выравнивание](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=145) · [Разбор выбора ветви для массива](https://stackoverflow.com/questions/77881246/lvalue-conversion-of-generic-controlling-expression-involving-array-clang-warni)

В Sreda 0.4.49 проверили 44 программы C++20 с ошибками приведения типов, RTTI и указателей на члены. В каждом случае редактор и сборка с закрытым заголовком показали пояснение. После правки исполняемый файл проверил результат, в том числе при несовпадении динамического типа. В 16 примерах применили Alt+Enter. После объединения повторов прибавилось 20 причин. Отдельно проверили исправление пропущенного заголовка `<typeinfo>` сразу после перехода из сообщения сборки и сохранение уже подключённого заголовка с имеющимся комментарием. Сверка — `node scripts/diagnostics/cpp-cast-evidence.mjs --recorded`. [dynamic_cast](https://eel.is/c++draft/expr.dynamic.cast) · [bit_cast](https://eel.is/c++draft/bit.cast) · [Указатели на члены](https://eel.is/c++draft/expr.mptr.oper) · [Разбор требования полиморфизма](https://stackoverflow.com/questions/15114093/getting-source-type-is-not-polymorphic-when-trying-to-use-dynamic-cast)

В Sreda 0.4.48 проверили запуск трёх импортированных проектов на Windows x64. В двух проектах с Microsoft LINK сборка в 0.4.47 завершалась успешно, но IDE теряла путь к программе, переданный через `@файл.rsp`. В 0.4.48 в каждом проекте через интерфейс запустили цель по умолчанию, переключились на вторую программу, затем вернулись на первую и сверили вывод. Для Ninja проверили исчезновение временного .rsp, для Make — сохранённый UTF-16LE и пути с кириллицей и пробелами. Третий проект, лабораторная C++ на clang++, вывел `sum = 30`. Эти случаи проверяют кнопку запуска и сохранены отдельно от счётчика диагностик. [Правила Ninja](https://ninja-build.org/manual.html#ref_rule) · [Файлы аргументов Microsoft LINK](https://learn.microsoft.com/en-us/cpp/build/reference/at-specify-a-linker-response-file)

В Sreda 0.4.47 проверили 31 неудачную сборку импортированного Ninja-проекта с Microsoft LINK 14.52.37025. Каждый пример прошёл в русской и английской версиях интерфейса на Windows x64. После исправления кнопка «Запустить» собрала программу и получила ожидаемый результат. Среди 26 основных кодов нашлось 12 новых причин. Итоговые сообщения компоновщика и повтор на втором языке учитываются вместе с исходной ошибкой. Для конфликта `#pragma detect_mismatch` проверили переход к обоим исходникам, для опечатки `EXPROTS` в файле .def — Alt+Enter, отмену, повторную правку и сохранение комментария. Сверка результатов — `node scripts/diagnostics/msvc-link-evidence.mjs`. [LNK2038 в документации Microsoft](https://learn.microsoft.com/en-us/cpp/error-messages/tool-errors/linker-tools-error-lnk2038) · [Директивы .def](https://learn.microsoft.com/en-us/cpp/build/reference/module-definition-dot-def-files) · [Разбор конфликта _ITERATOR_DEBUG_LEVEL](https://stackoverflow.com/questions/7668200/error-lnk2038-mismatch-detected-for-iterator-debug-level-value-0-doesnt)

В Sreda 0.4.46 проверили 34 программы с корутинами C++20. Для каждой сверили пояснение в открытом редакторе и при запуске импортированного CMake-проекта с ошибкой в закрытом заголовке. Исправленные программы проверяют значение результата и число возобновлений. В примере генератора проверяется также промежуточное значение после `co_yield`. В семи примерах правку применили через Alt+Enter. После объединения совпадений с предыдущими проверками прирост составил 14 причин. Отдельно проверили добавление неявно нужных заголовков `<new>` и `<coroutine>` через Alt+Enter и сохранение уже подключённого `<new>` с пользовательским комментарием. Сверка результатов — `node scripts/diagnostics/cpp-coroutine-evidence.mjs`. [Определение корутины](https://eel.is/c++draft/dcl.fct.def.coroutine) · [Операции co_await](https://eel.is/c++draft/expr.await) · [Разбор return_void и return_value](https://stackoverflow.com/questions/79545673/declare-return-void-return-value-conditionally) · [Проверка заголовков в clangd](https://clangd.llvm.org/guides/include-cleaner)

В Sreda 0.4.45 воспроизвели 22 отказа при конфигурации импортированного проекта с `try_compile` и `try_run`. В «Проблемах» проверили 13 пояснений и переход к строке вызова. В четырёх сценариях исправили через Alt+Enter относительный каталог сборки или имя временного исходника. После каждой правки CMake успешно выполнил пробу, затем IDE собрала и запустила приложение с выводом `target-42`. Прирост после объединения с предыдущими случаями составил две причины. Сверка результатов — `node scripts/diagnostics/cmake-import-evidence.mjs --probes`. [Пробная компиляция](https://cmake.org/cmake/help/latest/command/try_compile.html) · [Пробный запуск](https://cmake.org/cmake/help/latest/command/try_run.html) · [Разбор проверки на выключенном языке](https://stackoverflow.com/questions/40361522/cmake-failed-to-find-threads-package-with-cryptic-error-message)

В Sreda 0.4.44 проверили по 30 программ на C17 и C++20 с ошибками в аргументах и строках формата семейства printf и scanf. В 19 программах на каждом языке правку применили через Alt+Enter. Все 60 исправленных программ собрались и прошли проверку результата. После объединения совпадающих причин прирост составил 8. В отдельном импортированном проекте проверили, что изменение политики предупреждений в compile_flags.txt учитывают и кнопка «Запустить», и открываемый затем редактор. Сверка результатов — `node scripts/diagnostics/stdio-evidence.mjs`. [Форматированный вывод в стандарте C](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=327) · [Форматированный ввод](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=335) · [Разбор %f и %lf](https://stackoverflow.com/questions/210590/why-does-scanf-need-lf-for-doubles-when-printf-is-okay-with-just-f)

В Sreda 0.4.43 проверили исправление путей в `#include` после неудачного запуска импортированного CMake-проекта. В C и C++ воспроизвели перенос заголовка, опечатку в имени и выбор между двумя одноимёнными файлами. Во всех шести сценариях Alt+Enter изменил только путь, редактор сохранил комментарий, а повторный запуск вывел `result-42`. В обоих языках проверили отмену и повтор правки. Диагностика отсутствующего заголовка уже входила в базу 0.4.18, поэтому счётчик причин сохранил значение 523. [Правила поиска заголовков](https://gcc.gnu.org/onlinedocs/cpp/Search-Path.html) · [Сценарии в собранной IDE](../tests/e2e/project-header-fixes.spec.ts)

В Sreda 0.4.42 проверили 23 программы C++20 с концептами и ограничениями шаблонов. После исправления все программы собрались и вернули ожидаемый результат. В шести программах применили Alt+Enter, включая установку пары скобок одной отменяемой командой. Для требования noexcept дополнительно проверили одно и то же пояснение при вызове перегруженной функции и при подстановке типа в шаблон класса. После объединения повторов прибавилось 11 причин. Проверка результатов — `node scripts/diagnostics/cpp-concept-evidence.mjs`. [Требования C++20](https://eel.is/c++draft/expr.prim.req) · [Тип результата и ссылка](https://stackoverflow.com/questions/74474371/concept-that-requires-a-certain-return-type-of-member) · [Проверенные примеры](../src/shared/cpp-concept-examples.json)

В Sreda 0.4.41 проверили 27 программ C++20 с ошибками в константных выражениях, объявлениях и статических проверках. Во всех примерах после правки сообщение исчезло, программа собралась и вернула ожидаемый результат. В восьми примерах правку применили через Alt+Enter. После объединения повторов прибавилось 12 причин. Отдельно в 13 сценариях нажали «Запустить» в импортированном проекте с ошибкой в закрытом заголовке. Проверили пояснение в «Проблемах» и успешный повторный запуск, а для ссылочного поля и деления на ноль также переход к точной строке и столбцу. Проверка счётчика — `node scripts/diagnostics/cpp-constant-evidence.mjs`. [Константные выражения C++](https://eel.is/c++draft/expr.const) · [Объявления constexpr и consteval](https://eel.is/c++draft/dcl.constexpr) · [Сценарии запуска](../tests/e2e/cpp-build-help.spec.ts)

В Sreda 0.4.40 проверили 42 программы C++20 с ошибками копирования, перемещения, инициализации и сравнения. Во всех 42 случаях ошибка исчезла из панели «Проблемы», а компилятор собрал исправленную программу и она вернула ожидаемый результат. Для 14 программ правку применили через Alt+Enter. После исключения повторов прибавились 22 причины. В отдельном интерфейсном тесте ссылка в примечании Clang открыла поле-ссылку в заголовке из панели «Проблемы» и из окна Alt+Enter. Проверка результатов — `node scripts/diagnostics/cpp-special-member-evidence.mjs`. [Копирование и перемещение](https://eel.is/c++draft/class.copy.ctor) · [Присваивание](https://eel.is/c++draft/class.copy.assign) · [Правила генерации операций](https://stackoverflow.com/questions/4943958/conditions-for-automatic-generation-of-default-copy-move-ctor-and-copy-move-assi)

В Sreda 0.4.39 проверили 17 программ C++20 со структурированными связываниями массивов, классов и пользовательских типов с `std::tuple_size`. Во всех примерах исправленная программа скомпилировалась и вернула ожидаемый результат. В 7 случаях правку применили через Alt+Enter. Для команды добавления имён проверили отмену и возврат правки. С учётом родственных причин в предыдущих проверках прирост составил 6. Проверка результатов — `node scripts/diagnostics/cpp-binding-evidence.mjs`. [Структурированные связывания](https://eel.is/c++draft/dcl.struct.bind) · [Разбор наследования полей](https://stackoverflow.com/questions/46003652/structure-binding-binding-to-public-data-members-inherited-base-class) · [Примеры в IDE](../src/shared/cpp-binding-examples.json)

В Sreda 0.4.38 проверили 14 случаев во вложенном CMake-проекте отдельно в русском и английском интерфейсах. Сообщение стандартного модуля поиска ведёт к строке запроса пакета или к ошибочному вызову в пользовательском модуле. Через Alt+Enter исправили 5 примеров в каждом интерфейсе, в том числе путь с пробелами и кириллицей. При двух подходящих файлах IDE сохранила выбор за пользователем. После каждой правки программа вывела `target-42` и завершилась с кодом 0. После исключения повторов прибавились 4 причины. Проверка результатов — `node scripts/diagnostics/cmake-find-evidence.mjs`. [Стандартный модуль поиска CMake](https://cmake.org/cmake/help/latest/module/FindPackageHandleStandardArgs.html) · [Пример ошибки поиска GTest](https://stackoverflow.com/questions/17469843/cmake-cannot-find-a-required-library) · [Проверенные примеры](../scripts/diagnostics/cmake-find-cases.json)

В Sreda 0.4.37 проверили 70 примеров ошибок конфигурации в импортированном проекте CMake. Они охватывают 62 правила, в том числе поиск установленного пакета и подходящей версии, повторное использование предкомпилированных заголовков, выбор этапа сборки и установку файлов. Для каждого примера проверили переход из панели «Проблемы» к строке в CMakeLists.txt, пояснение и успешный запуск исправленной цели. В 13 примерах с 12 разными правилами правку применили через Alt+Enter. После объединения повторов засчитаны 23 новые причины. Проверить результаты этой версии можно командой `node scripts/diagnostics/cmake-import-evidence.mjs`. [Поиск пакетов CMake](https://cmake.org/cmake/help/latest/command/find_package.html) · [Разбор поиска в режиме CONFIG](https://stackoverflow.com/questions/31733815/how-does-find-package-work-in-config-mode) · [Примеры правок](../scripts/diagnostics/cmake-import-cases.json)

В Sreda 0.4.36 проверены 27 правил clang-tidy на 38 программах (27 на C++20 и 11 на C17). Для каждой проверены показ пояснения в собранной IDE, строка диагностики, исчезновение предупреждения и результат выполнения исправленной программы. Для 13 правил правку применили через Alt+Enter, всего 18 раз с учётом обоих языков. После сверки с базой прибавилось 14 причин. Среди проверенных примеров — потеря дробной части в делении и std::accumulate, переполнение до расширения типа и инкремент, исчезающий при отключении assert. Отдельно проверено создание профиля в открытой папке и применение изменённых настроек к открытому исходнику. Целевые команды — `node --import tsx scripts/diagnostics/check-tidy-examples.ts`, `playwright test tests/e2e/tidy-examples.spec.ts tests/e2e/tidy-profile.spec.ts` с переменной `SREDA_PACKAGED_EXE` и `node scripts/diagnostics/tidy-example-evidence.mjs`. [Проверки LLVM](https://clang.llvm.org/extra/clang-tidy/checks/list.html) · [Разбор std::accumulate](https://stackoverflow.com/questions/8227610/c-vector-accumulates) · [Примеры](../src/shared/tidy-examples.json)

В Sreda 0.4.35 появилось подключение заголовка по диагностике на `std` или имени внутри `std`. Таблица связывает 261 имя с 46 стандартными заголовками. В собранной Windows IDE проверили по одному рабочему примеру для каждого заголовка и ещё пять примеров в защищённых от повторного включения файлах `.hpp`. Во всех 51 случаях правку применили через Alt+Enter и сохранили, ошибка исчезла, исправленная программа прошла компиляцию и запуск. Прирост счётчика причин — 0: во всех случаях отсутствует объявляющий заголовок. Правка предлагается для явно квалифицированных имён. Расположение директивы в файлах с объявлениями модулей C++ оставлено clangd. [Список имён и разделов стандарта](../src/shared/cpp-standard-headers.json) · [Правила подключения заголовков](https://eel.is/c++draft/using.headers) · [Проверка результатов](../scripts/diagnostics/check-standard-header-evidence.ts)

В Sreda 0.4.34 проверен 51 пример с ошибкой в общем заголовке C++20. Панель «Проблемы» показала пояснение и пример, после правки clangd подтвердил исчезновение ошибки в том же файле. Каждый исправленный заголовок включили в два исходных файла, скомпоновали и запустили программу. В 12 случаях правка применена через Alt+Enter. Например, повторный аргумент по умолчанию удаляется из определения, а в объявлении остаётся. После объединения повторов прибавилось 32 причины. Команды целевой проверки — `node --import tsx scripts/diagnostics/check-cpp-headers.ts`, `playwright test tests/e2e/cpp-headers.spec.ts` с переменной `SREDA_PACKAGED_EXE` и `node scripts/diagnostics/cpp-header-evidence.mjs`. [Примеры](../src/shared/cpp-header-examples.json) · [Аргументы по умолчанию](https://eel.is/c++draft/dcl.fct.default) · [Языковое связывание](https://eel.is/c++draft/dcl.link)

В Sreda 0.4.33 исправлен поиск заголовков в импортированных проектах C/C++. Проверены семь проектов с относительным рабочим каталогом, перенесённой базой команд, общим файлом флагов и принудительным подключением заголовков. В одном проекте два исходника использовали разные заголовки с одинаковым именем. В каждом случае редактор получил чистую диагностику clangd, а кнопка «Запустить» собрала программу, которая вывела `imported-42` и завершилась с кодом 0. Прирост счётчика за эту проверку — 0. [Интерфейсные проверки](../tests/e2e/native-header-import.spec.ts)

В Sreda 0.4.32 проверены 55 примеров C++20 с захватами лямбд, перегрузками операторов и наследованием. Для каждого примера панель «Проблемы» показала пояснение, а clangd подтвердил исчезновение ошибки в исправленной версии файла. Все исправленные программы собраны и выполнены. В 16 примерах применена правка через Alt+Enter. После объединения повторов и сверки с предыдущими проверками прибавилось 30 причин. Например, ошибку переопределения final-метода уже учитывали в Java. Повторить отдельную проверку можно командами `node --import tsx scripts/diagnostics/check-cpp-calls.ts`, `playwright test tests/e2e/cpp-calls.spec.ts` с переменной `SREDA_PACKAGED_EXE` и `node scripts/diagnostics/cpp-call-evidence.mjs`. [Захваты лямбд](https://eel.is/c++draft/expr.prim.lambda.capture) · [Перегрузка операторов](https://eel.is/c++draft/over.oper) · [Виртуальные методы](https://eel.is/c++draft/class.virtual)

В Sreda 0.4.29 на 84 кодах ShellCheck проверены пояснения на русском и английском, показ подсказки в панели «Проблемы» и исчезновение сообщения после исправления файла. В 11 случаях правка была выбрана через Alt+Enter и сохранена. Сценарии охватывают аргументы функций и скриптов, кавычки, условия, циклы, here-document и строку выбора интерпретатора. После объединения повторяющихся причин прирост — 33. Для повторения этой партии используются `check-shell-syntax.ts`, `shell-syntax.spec.ts` и `shell-syntax-evidence.mjs` из команд в конце отчёта. [Справочник ShellCheck](https://www.shellcheck.net/wiki/) · [Пример с десятым аргументом](https://www.shellcheck.net/wiki/SC1037)

В Sreda 0.4.28 проверены 42 случая Ninja 1.13.2 с успешной сборкой после исправления. Для 41 проверен переход к конкретной строке манифеста или динамических зависимостей, для 13 — применение правки через Alt+Enter. После сверки причин с базой и предыдущими добавлениями прирост составил 14. Отдельный интерфейсный тест собрал и запустил обе программы импортированного C++ проекта. [Примеры проектов](../scripts/diagnostics/ninja-cases.json) · [Руководство Ninja](https://ninja-build.org/manual.html)

В версии 0.4.27 на GNU Make 4.4.1 проверены 30 ошибок и предупреждений в парах исходного и исправленного проекта. Для 15 примеров правку применили через Alt+Enter в собранной IDE. После объединения совпадающих причин с базой и предыдущими добавлениями прирост составил 16. Примеры включают выбор нескольких целей по умолчанию, рекурсивное раскрытие переменной и ошибочный индекс функции `word`. [Примеры проектов](../scripts/diagnostics/make-cases.json) · [Диагностика GNU Make](https://www.gnu.org/software/make/manual/html_node/Error-Messages.html)

Зафиксирована база от 26 ноября 2026 года. В ней 9 048 проверок при сложении строк компонентов. Для общего прироста причины проходят отдельную сверку. Появление той же причины у другого анализатора или повторный прогон сохраняют прежнее значение счётчика. [База 0.4.18](../scripts/diagnostics/baseline-0.4.18.json) · [Причины нового этапа](../scripts/diagnostics/stage-causes.json)

При сверке базы для GitLab CI уточнён идентификатор одной проверки. Для поля job.when языковой сервер возвращает шесть допустимых значений. Тест воспроизводит исправление delayedx → delayed в задании со start_in и проверяет весь исправленный YAML. Эта проверка относится к исходному покрытию. [GitLab CI, when](https://docs.gitlab.com/ci/yaml/#when)

Новая цель от базы Sreda 0.4.18 — ещё 3 500–5 500 различных подтверждённых причин суммарно по стеку. Приоритет у C/C++ и сборки импортированных проектов. Рабочие ориентиры внутри общего объёма — 1 200–1 800 причин для C/C++ со сборкой и 800–1 200 случаев с проверенной правкой Alt+Enter. Затем следует оптимизация по измерениям на реальных проектах.

В таблицах приведено накопленное покрытие. Проверка одной причины включает её обнаружение, пояснение и исчезновение после исправления. Интерфейсные сценарии и применение предложенных правок проверяются отдельно.

Для массивов, инициализаторов и битовых полей проверено примеров в C17 — 20, в C++20 — 23. Для 10 разных причин проверена правка через Alt+Enter. Исправленные программы собраны и запущены. [Массивы C++](https://eel.is/c++draft/dcl.array) · [Битовые поля C++](https://eel.is/c++draft/class.bit) · [Массивы C](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=148)

В интерфейсе проверены перечисления, `switch`, переходы и циклы. Для C++20 проверено примеров — 40, для C17 — 16. Среди них через Alt+Enter исправлены 11 в C++ и 3 в C. Сверка с базой показала, что неверное число аргументов шаблона уже воспроизводилось в Java на `Map<String>`. Примеры для обоих языков сохранены. [C++, перечисления](https://eel.is/c++draft/dcl.enum) · [C, правила switch](https://www.open-std.org/jtc1/sc22/wg14/www/docs/n1570.pdf#page=167)

Шаблоны C++20 проверены в импортированном проекте. Сценариев с пояснениями, работающим примером и запуском исправленной программы — 59. Правка через Alt+Enter проверена в 16 сценариях. [Проект стандарта C++](https://eel.is/c++draft/temp)

В импортированных проектах CMake через интерфейс проверено 34 случаев ошибки настройки. После исправления всех примеров проходит сборка и запуск. Сценариев с проверенной клавиатурной правкой — 10. В общий прирост вошло новых причин — 23. [Справочник CMake](https://cmake.org/cmake/help/latest/manual/cmake-buildsystem.7.html)

Коды в справочнике включают ссылки на определения, а также отключаемые и версионные правила. При проверке Kubernetes совпадающие ограничения одного поля между версиями и повторяющиеся описания с тем же именем и типом учитываются один раз. При проверке Ruff каждое правило учитывается один раз независимо от количества сообщений. Строки языков и инструментов пересекаются, когда тест проходит и через редактор языка, и через конкретный сервер. Их нельзя складывать для оценки общего числа ошибок.

В dockerfile-utils 0.16.3 объявлены 53 различных числовых кода. Число кодов, подтверждённых прогоном, — 52. ARGUMENT_REQUIRES_ONE (4) объявлен в публичном перечислении и отсутствует среди кодов, которые возвращает валидатор этой версии. В Sreda есть пояснения для всех 53. [Объявления кодов](https://github.com/rcjsuen/dockerfile-utils/blob/c6a0f2b1fc51d9de8010fafb250dd5b56db97165/src/main.ts) · [Исходник валидатора](https://github.com/rcjsuen/dockerfile-utils/blob/c6a0f2b1fc51d9de8010fafb250dd5b56db97165/src/dockerValidator.ts)

Манифесты и конфигурации проверяются через LanguageManager и YAML-сервер Sreda. Замечание привязано к полю и конкретному ограничению схемы. Для Ruff проверены парные примеры из установленного справочника через CLI и адаптер редактора. Для ShellCheck проверены пары из его wiki, где IDE даёт пояснение или анализатор предлагает правку. Pydantic проверяется настоящим валидатором и парсером журнала Sreda. Тест с Pyright и Ruff отдельно проверяет публикацию, несохранённые изменения и правку Alt+Enter.

## Что видит пользователь

- При ошибке компоновки Sreda открывает панель «Проблемы». В импортированных проектах CMake проверено примеров — 16, различных типов сообщений — 14. При опечатке в имени библиотеки IDE использует сведения CMake о конкретной цели и строке вызова target_link_libraries. Проверка включает подтверждение предлагаемого имени через Alt+Enter, отмену и повторный запуск программы. [CMake File API](https://cmake.org/cmake/help/latest/manual/cmake-file-api.7.html) · [Компоновка библиотек](https://cmake.org/cmake/help/latest/command/target_link_libraries.html)
- Для ошибок объявления и инициализации классов C++ редактор показывает пример до и после правки. Кодов clangd, подтверждённых в импортированной папке, — 30. Примеров, в которых прошли применение правки через Alt+Enter, сборка и запуск, — 10. Из них в прирост с подтверждённой клавиатурной правкой засчитано различных причин — 4. [Инициализация в C++](https://eel.is/c++draft/class.base.init)
- Заголовки C и C++ в существующих проектах. Примеров с проверенной диагностикой, пояснением, сборкой и запуском после исправления — 48. Из них с проверкой Alt+Enter в интерфейсе — 15. Среди примеров есть подключение заголовка, параметры макроса, условная компиляция и #line. [Руководство по препроцессору](https://gcc.gnu.org/onlinedocs/cpp/)
- При сборке C/C++ панель «Проблемы» показывает код предупреждения и пояснения компилятора к нему. Например, для sizeof параметра-массива она объясняет, почему результат равен размеру указателя и где получить число элементов. В редакторе доступные исправления clangd видны уже при наведении, выбрать правку можно через Alt+Enter. [Ключ Clang](https://clang.llvm.org/docs/DiagnosticsReference.html#wsizeof-array-argument) · [Пример из Stack Overflow](https://stackoverflow.com/questions/25680014)
- В декларативном Jenkinsfile команды внутри stage можно обернуть в steps через Alt+Enter. Проверка работает локально, в том числе для .groovy с блоком pipeline в проекте другого языка. Установленные на контроллере плагины, доступность агентов и выполнение сборки требуют самого Jenkins. [Синтаксис Pipeline](https://www.jenkins.io/doc/book/pipeline/syntax/#steps) · [Пример на Stack Overflow](https://stackoverflow.com/questions/50702655)
- В Java строка вывода после безусловного возврата из метода недостижима. На этой строке Alt+Enter предлагает перенос перед возвратом или удаление. Интерфейсный тест проверяет выполнение программы для обоих вариантов. [Спецификация Java](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.22) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/11488988)
- В Kubernetes поле httpGet.port принимает номер или имя порта. Для логического значения Sreda показывает расположение поля и допустимые типы. Номер рабочего порта зависит от конкретного контейнера. [Kubernetes Pod API](https://kubernetes.io/docs/reference/kubernetes-api/core/pod-v1/)
- В C# предупреждение CS8602 ведёт к разделу о разыменовании возможного null. В Go числовое обозначение ErrorCode(148) получает справку InvalidClear по таблице той же версии Go. Оригинальное сообщение сервера остаётся в технических деталях. [Microsoft Learn](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/nullable-warnings#possible-dereference-of-null) · [Коды Go](https://github.com/golang/go/blob/go1.27.4/src/internal/types/errors/codes.go)

## Границы проверки

При сборке Python-проекта Sreda передаёт файл зависимостей проектному pip. Он проверяет вложенные списки, ограничения и текущее окружение. Для диагностики в локальных файлах IDE использует путь и строку из сообщения. Если pip указал только пакет, переход к строке возможен при однозначном совпадении. Для удалённых архивов и файлов вне проекта в панели остаются сообщение установщика и детали. [Синтаксис файлов зависимостей pip](https://pip.pypa.io/en/stable/reference/requirements-file-format/)

Число подтверждённых диагностик показывает, что инструмент обнаружил конкретную проблему и перестал выдавать её после исправления. Только отдельные интерфейсные сценарии проверяют выбор и применение правки через Alt+Enter. В панели могут отображаться английские выдержки с отметкой языка. Ссылка на обсуждение Stack Overflow появляется для случаев, в которых разбор проверен по первоисточнику.

Для Kubernetes проверены структурные правила локальной схемы манифестов. Состояние кластера, права доступа, admission-политики и проблемы работающего контейнера требуют самостоятельных проверок. Для Grafana и компонентов Elastic Stack в IDE включена часть параметров конфигурации. Использованные схемы и их происхождение перечислены в [описании снимков](../resources/schemas/NOTICE.md).

## Языки

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| C | — | 134 | 66 |
| C++ | — | 423 | 233 |
| Java | — | 104 | 104 |
| C# | — | 181 | 181 |
| Python | — | 796 | 796 |
| Go | — | 73 | 73 |
| Lua | — | 94 | 94 |
| Bash | — | 24 | 24 |
| YAML | — | 1 | 1 |

## Фреймворки и библиотеки

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| FastAPI | — | 17 | 17 |
| Pydantic | 160 | 160 | 160 |
| Uvicorn | — | 13 | 13 |
| Spring Boot | — | 416 | 416 |
| Spring MVC | — | 14 | 14 |
| JUnit Jupiter | — | 38 | 38 |
| ASP.NET Core | 43 | 42 | 42 |
| Go net/http | — | 1 | 1 |

## Инфраструктура

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| Dockerfile | — | 52 | 52 |
| Docker Compose | — | 283 | 283 |
| Kubernetes | — | 2534 | 2534 |
| Helm | — | 43 | 43 |
| Helmfile | — | 160 | 160 |
| Ansible | — | 177 | 24 |
| Argo CD | — | 560 | 560 |
| Elasticsearch | — | 12 | 12 |
| Logstash | — | 13 | 13 |
| Kibana | — | 9 | 9 |
| Prometheus | — | 107 | 107 |
| Alertmanager | — | 270 | 270 |
| Grafana | — | 26 | 26 |
| GitHub Actions | — | 65 | 65 |
| GitLab CI | — | 190 | 190 |
| Jenkins Pipeline | — | 26 | 26 |

## Сборка и управление пакетами

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| CMake | 227 | 35 | 12 |
| Make | — | 1 | 1 |
| Ninja | — | 0 | 0 |
| Maven | — | 31 | 31 |
| Gradle | — | 1 | 1 |
| MSBuild | 760 | 32 | 32 |
| .NET SDK | 202 | 14 | 14 |
| NuGet | 198 | 15 | 15 |
| pip | — | 43 | 43 |
| Go modules | — | 29 | 29 |
| Git | — | 0 | 0 |

## Компиляторы, серверы и форматирование

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| Clang | 5109 | 295 | 115 |
| clangd | — | 428 | 248 |
| clang-tidy | 509 | 133 | 133 |
| clang-format | 184 | 185 | 185 |
| javac | — | 22 | 22 |
| JDT LS | 936 | 85 | 85 |
| Roslyn | 2027 | 181 | 181 |
| .NET analyzers | 441 | 58 | 58 |
| .NET trimming | 115 | 0 | 0 |
| csharp-ls | — | 2 | 2 |
| Pyright | 81 | 81 | 81 |
| Ruff | 956 | 796 | 796 |
| go/types | 145 | 39 | 39 |
| gopls | — | 72 | 72 |
| gofmt | — | 33 | 33 |
| LuaLS | 63 | 62 | 62 |
| StyLua | — | 32 | 32 |
| ShellCheck | 522 | 25 | 25 |
| shfmt | — | 0 | 0 |
| Bash Language Server | — | 1 | 1 |
| YAML Language Server | — | 1 | 1 |
| Dockerfile Language Server | — | 52 | 52 |
| Helm LS | — | 0 | 0 |

## Отладчики

| Компонент | Коды в справочнике | Проверено | Было в 0.4.18 |
|---|---:|---:|---:|
| LLDB DAP | — | 0 | 0 |
| CodeLLDB | — | 0 | 0 |
| debugpy | — | 0 | 0 |
| Delve | — | 0 | 0 |
| Java Debug | — | 0 | 0 |
| netcoredbg | — | 0 | 0 |
| Lua Debug | — | 0 | 0 |

## Аргументы модулей Ansible

В плейбуке внутри импортированного Java-проекта проверено 238 пар. Валидатор ansible-core 2.20.0 отклонил исходные аргументы и принял исправленные. В Sreda проверены пояснение, пример правки и обновление диагностики. С клавиатуры применено 149 правок. После объединения повторов аргументы модулей добавили 153 причин. [Параметры модулей](https://docs.ansible.com/projects/ansible-core/2.20/collections/ansible/builtin/index.html)

## Maven и pom.xml

В Maven 3.9.11 подтверждены 22 ошибок модели POM и 9 предупреждений. Sreda открывала вложенный pom.xml в проекте из трёх модулей без main. В каждом примере проверены пояснения на русском и английском и получение нового .class в исправленной сборке. Ошибки javac и тестов JUnit учитываются в своих разделах. [Модель POM](https://maven.apache.org/ref/3.9.11/maven-model/maven.html) · [Правила Maven 3.9.11](https://github.com/apache/maven/blob/maven-3.9.11/maven-model-builder/src/main/java/org/apache/maven/model/validation/DefaultModelValidator.java)

Для объявления модулей проверена замена packaging на pom. Для опечатки compil в scope проверена подстановка compile. Справка поясняет, когда нужны другие области зависимости. [Агрегация проектов](https://maven.apache.org/guides/introduction/introduction-to-the-pom.html#project-aggregation) · [Разбор ошибки packaging](https://stackoverflow.com/questions/31970032)

## Компилятор C#

В SDK 10.0.301 подтверждены 181 различных кодов Roslyn. Прогон проверяет расположение сообщения в исходном C#-файле, доступность пояснения в Sreda и компиляцию исправленного кода. Для пар из соседних блоков документации требуется явное описание исправления и соответствующая подсказка. На отобранных примерах ещё 11 кодов не прошли проверку. В частности, подтверждены возврат по ссылке статического readonly-поля (CS8161) и объявление локальной ссылки без инициализатора (CS8174). [CS8161](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/cs8161) · [CS8174](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/cs8174)

Проверены, в частности, предупреждение об отрицательном индексе массива (CS0251), разные имена свойств у элементов массива анонимных типов (CS0826) и различающиеся модификаторы вариантности у двух частей интерфейса (CS1067). Для групповых статей прогон требует рекомендацию по исправлению, доступную прямо в Sreda. Часть этих рекомендаций отображается на английском в выдержке Microsoft Learn. [Массивы и коллекции](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/array-declaration-errors) · [Объявления partial](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/partial-declarations) · [Пример CS0826 из Stack Overflow](https://stackoverflow.com/questions/54564060)

Для этих примеров установленный компилятор не выдал ожидаемый код с позицией в файле — CS0038, CS0143, CS0151, CS0429, CS0752, CS1594, CS3017, CS8092, CS8157, CS8163.

Для этих кодов проверка справки в Sreda выявила пробел — CS1520.

## ASP.NET Core

В SDK 10.0.301 подтверждены 42 из 43 правил с кодами ASP, BL и MVC, имеющих отдельные страницы в документации для .NET 10. В обычной сборке сработали 37. Ещё 5 потребовали включения правила через .editorconfig. Для каждого случая проверены файл и позиция, пояснения на русском и английском и сборка исправленного варианта. [Правила ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/diagnostics/code-analysis?view=aspnetcore-10.0)

Коды без подтверждения в сборке — ASP0021.

В обычном проекте .NET 10 Sreda запустила Kestrel. Запрос к двум одинаково подходящим маршрутам вернул HTTP 500. Пока сервер работал, в панели появилась AmbiguousMatchException с пояснением. После добавления ограничений int и alpha два запроса попали каждый в свой обработчик, вернули ожидаемые тела и HTTP 200. Предупреждения компилятора о тех же маршрутах отдельно в счётчик не входят. [Маршрутизация ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/59283210)

## CMake

В CMake 4.5.1 подтверждены 8 разных предупреждений совместимости. В каждом случае Sreda получила сообщение при настройке проекта, показала пояснения на русском и английском и ссылку на конкретную политику. После исправления прошли настройка и сборка. Проверенные коды — CMP0081, CMP0111, CMP0115, CMP0121, CMP0153, CMP0160, CMP0171, CMP0177.

Для CMP0121 проверены оба режима проекта. Старый режим предупреждает о посторонних символах в индексе списка, современный останавливает настройку. В обоих режимах применена предложенная редактором правка. Выбранный элемент и комментарий сохранены. Это одна причина в счётчике. [Документация CMake](https://cmake.org/cmake/help/v4.5/policy/CMP0121.html) · [Тесты Kitware](https://github.com/Kitware/CMake/tree/2803b0fd98c2b0e000d36ef834cf5c2d4992e653/Tests/RunCMake/CMP0121)

Для импортированной DLL в Windows IDE отдельно поясняет назначение IMPORTED_LOCATION и IMPORTED_IMPLIB. [Документация CMake](https://cmake.org/cmake/help/v4.5/policy/CMP0111.html) · [Случай с fmt на Stack Overflow](https://stackoverflow.com/questions/78962135)

## Проверка типов Python в смешанном проекте

В открытом файле Python внутри обычного Maven-проекта проверены правила Pyright 1.1.414. Всего подтверждено правил — 72. С настройками Sreda по умолчанию сработали 35, ещё 37 воспроизведены при включении соответствующего правила в файле. Сообщение каждого правила получено на несохранённом тексте. Проверены русское и английское пояснения и обе версии примера из интерфейса. После правки сообщение исчезло, Python 3.14.6 выполнил исправленный код с проверкой результата. Для 2 примеров применена правка из списка действий IDE. [Правила Pyright](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md) · [Пример обращения к атрибуту None](https://stackoverflow.com/questions/79747670)

| Правило | Режим | Проверенное исправление |
|---|---|---|
| [reportAbstractUsage](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportAbstractUsage) | Обычный | Правка из примера |
| [reportArgumentType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportArgumentType) | Обычный | Правка из примера |
| [reportAssertAlwaysTrue](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportAssertAlwaysTrue) | Обычный | Правка из примера |
| [reportAssertTypeFailure](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportAssertTypeFailure) | Обычный | Правка из примера |
| [reportAssignmentType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportAssignmentType) | Обычный | Правка из примера |
| [reportAttributeAccessIssue](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportAttributeAccessIssue) | Обычный | Правка из примера |
| [reportCallInDefaultInitializer](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportCallInDefaultInitializer) | Включено отдельно | Правка из примера |
| [reportCallIssue](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportCallIssue) | Обычный | Правка из примера |
| [reportConstantRedefinition](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportConstantRedefinition) | Включено отдельно | Правка из примера |
| [reportDeprecated](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportDeprecated) | Включено отдельно | Правка из примера |
| [reportDuplicateImport](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportDuplicateImport) | Включено отдельно | Remove definition: `math` |
| [reportFunctionMemberAccess](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportFunctionMemberAccess) | Включено отдельно | Правка из примера |
| [reportGeneralTypeIssues](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportGeneralTypeIssues) | Обычный | Правка из примера |
| [reportImplicitOverride](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportImplicitOverride) | Включено отдельно | Правка из примера |
| [reportImplicitStringConcatenation](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportImplicitStringConcatenation) | Включено отдельно | Правка из примера |
| [reportIncompatibleMethodOverride](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportIncompatibleMethodOverride) | Включено отдельно | Правка из примера |
| [reportIncompatibleVariableOverride](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportIncompatibleVariableOverride) | Включено отдельно | Правка из примера |
| [reportInconsistentConstructor](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInconsistentConstructor) | Включено отдельно | Правка из примера |
| [reportInconsistentOverload](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInconsistentOverload) | Обычный | Правка из примера |
| [reportIndexIssue](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportIndexIssue) | Обычный | Правка из примера |
| [reportInvalidStringEscapeSequence](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInvalidStringEscapeSequence) | Обычный | Правка из примера |
| [reportInvalidTypeArguments](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInvalidTypeArguments) | Обычный | Правка из примера |
| [reportInvalidTypeForm](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInvalidTypeForm) | Обычный | Правка из примера |
| [reportInvalidTypeVarUse](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInvalidTypeVarUse) | Обычный | Правка из примера |
| [reportMatchNotExhaustive](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMatchNotExhaustive) | Включено отдельно | Правка из примера |
| [reportMissingImports](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingImports) | Обычный | Правка из примера |
| [reportMissingParameterType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingParameterType) | Включено отдельно | Правка из примера |
| [reportMissingSuperCall](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingSuperCall) | Включено отдельно | Правка из примера |
| [reportMissingTypeArgument](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingTypeArgument) | Включено отдельно | Правка из примера |
| [reportNoOverloadImplementation](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportNoOverloadImplementation) | Обычный | Правка из примера |
| [reportOperatorIssue](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOperatorIssue) | Обычный | Правка из примера |
| [reportOptionalCall](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalCall) | Обычный | Правка из примера |
| [reportOptionalContextManager](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalContextManager) | Обычный | Правка из примера |
| [reportOptionalIterable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalIterable) | Обычный | Правка из примера |
| [reportOptionalMemberAccess](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalMemberAccess) | Обычный | Правка из примера |
| [reportOptionalOperand](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalOperand) | Обычный | Правка из примера |
| [reportOptionalSubscript](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOptionalSubscript) | Обычный | Правка из примера |
| [reportOverlappingOverload](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportOverlappingOverload) | Включено отдельно | Правка из примера |
| [reportPossiblyUnboundVariable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportPossiblyUnboundVariable) | Включено отдельно | Правка из примера |
| [reportPrivateUsage](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportPrivateUsage) | Включено отдельно | Правка из примера |
| [reportPropertyTypeMismatch](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportPropertyTypeMismatch) | Включено отдельно | Правка из примера |
| [reportRedeclaration](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportRedeclaration) | Обычный | Правка из примера |
| [reportReturnType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportReturnType) | Обычный | Правка из примера |
| [reportSelfClsParameterName](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportSelfClsParameterName) | Обычный | Правка из примера |
| [reportTypeCommentUsage](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportTypeCommentUsage) | Включено отдельно | Правка из примера |
| [reportTypedDictNotRequiredAccess](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportTypedDictNotRequiredAccess) | Обычный | Правка из примера |
| [reportUnboundVariable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnboundVariable) | Обычный | Правка из примера |
| [reportUndefinedVariable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUndefinedVariable) | Обычный | Правка из примера |
| [reportUnhashable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnhashable) | Обычный | Правка из примера |
| [reportUninitializedInstanceVariable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUninitializedInstanceVariable) | Включено отдельно | Правка из примера |
| [reportUnknownArgumentType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnknownArgumentType) | Включено отдельно | Правка из примера |
| [reportUnknownLambdaType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnknownLambdaType) | Включено отдельно | Правка из примера |
| [reportUnknownMemberType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnknownMemberType) | Включено отдельно | Правка из примера |
| [reportUnknownParameterType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnknownParameterType) | Включено отдельно | Правка из примера |
| [reportUnknownVariableType](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnknownVariableType) | Включено отдельно | Правка из примера |
| [reportUnnecessaryCast](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnnecessaryCast) | Включено отдельно | Правка из примера |
| [reportUnnecessaryComparison](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnnecessaryComparison) | Включено отдельно | Правка из примера |
| [reportUnnecessaryContains](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnnecessaryContains) | Включено отдельно | Правка из примера |
| [reportUnnecessaryIsInstance](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnnecessaryIsInstance) | Включено отдельно | Правка из примера |
| [reportUnnecessaryTypeIgnoreComment](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnnecessaryTypeIgnoreComment) | Включено отдельно | Правка из примера |
| [reportUnreachable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnreachable) | Включено отдельно | Правка из примера |
| [reportUnsupportedDunderAll](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnsupportedDunderAll) | Обычный | Правка из примера |
| [reportUntypedNamedTuple](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUntypedNamedTuple) | Включено отдельно | Правка из примера |
| [reportUnusedCallResult](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedCallResult) | Включено отдельно | Правка из примера |
| [reportUnusedClass](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedClass) | Включено отдельно | Правка из примера |
| [reportUnusedCoroutine](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedCoroutine) | Обычный | Правка из примера |
| [reportUnusedExcept](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedExcept) | Обычный | Правка из примера |
| [reportUnusedExpression](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedExpression) | Обычный | Правка из примера |
| [reportUnusedFunction](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedFunction) | Включено отдельно | Правка из примера |
| [reportUnusedImport](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedImport) | Включено отдельно | Remove unused import: `math` |
| [reportUnusedVariable](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUnusedVariable) | Включено отдельно | Правка из примера |
| [reportWildcardImportFromLibrary](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportWildcardImportFromLibrary) | Обычный | Правка из примера |

### Библиотеки, декораторы и файлы .pyi

В отдельных локальных проектах Pyright подтверждено ещё 9 правил. Для .pyi проверены распознавание языка по пути, повторная проверка открытого файла, синтаксис описания типов, импорт из типизированного клиента и выполнение реализации. При отсутствии реализации одного пакета Python сначала выдал ModuleNotFoundError. После добавления реализации в локальное окружение импорт прошёл. Для другого пакета локальный .pyi устранил предупреждение об отсутствующих описаниях типов. [Файлы описаний типов](https://typing.python.org/en/latest/spec/distributing.html#stub-files) · [PEP 561](https://peps.python.org/pep-0561/)

| Правило | Режим | Файл с исправлением в примере |
|---|---|---|
| [reportIncompleteStub](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportIncompleteStub) | Включено в файле | inventory.pyi |
| [reportInvalidStubStatement](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportInvalidStubStatement) | Включено в файле | inventory.pyi |
| [reportUntypedBaseClass](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUntypedBaseClass) | Включено в файле | models.py |
| [reportUntypedClassDecorator](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUntypedClassDecorator) | Включено в файле | models.py |
| [reportUntypedFunctionDecorator](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportUntypedFunctionDecorator) | Включено в файле | handlers.py |
| [reportPrivateImportUsage](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportPrivateImportUsage) | Обычный | main.py |
| [reportImportCycles](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportImportCycles) | Включено для проекта | aa_cycle.py |
| [reportMissingModuleSource](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingModuleSource) | Обычный | onlystub/__init__.py |
| [reportMissingTypeStubs](https://github.com/microsoft/pyright/blob/a28cce4077d87b80bead12de809f79845e39c8ba/docs/configuration.md#reportMissingTypeStubs) | Включено в файле | typings/plainhelpers/__init__.pyi |

Для всех правил установленного справочника Pyright проверено хотя бы по одному примеру. Число правил — 81.

## Python в открытом редакторе

В обычном проекте Python для 796 правил Ruff проверены публикация на несохранённом тексте, пояснение с официальным адресом и исчезновение сообщения после ввода документированного исправления. В тестовом ruff.toml выбраны все правила, preview и Python 3.12. Конфигурацию для пользователя задаёт его проект. [Настройка Ruff](https://docs.astral.sh/ruff/configuration/)

Для 348 правил проверено, что одна предложенная редактором правка с предпросмотром устраняет это правило в примере. Из них для 132 Ruff указывает возможность изменения поведения. Это допускает различия в результате выполнения даже при успешном разборе файла. [Безопасность исправлений](https://docs.astral.sh/ruff/linter/#fix-safety) · [Пример с форматированием строк](https://stackoverflow.com/questions/77358836)

Отдельно воспроизведено 81 диагностик других средств Python. В итоговой строке Python взята большая подтверждённая группа, чтобы общие причины у разных анализаторов не давали повторов.

При отдельном прогоне с пустым локальным ruff.toml и настройками Ruff по умолчанию воспроизведено 327 из этих правил. Список включённых правил считан командой ruff check --show-settings. Этот прогон показывает, какие замечания видны сразу после открытия проекта. Он не прибавляется к общему счётчику.

Для 126 правил Ruff пока отсутствует проверенная пара исходников. Число примеров, в которых исходник не вызвал ожидаемое замечание, — 32. Число примеров с проблемой после исправления — 2. Коды и причины пропусков записаны в ruff.json.

Табуляция, завершающие пробелы, невидимые символы в литералах и отсутствие перевода строки проверяются на фактических символах открытого буфера. Примеры в руководстве могут показывать их в печатной форме. Последний перевод строки важен, например, при объединении текстовых файлов. [Пробелы в конце строки](https://docs.astral.sh/ruff/rules/trailing-whitespace/) · [Последний перевод строки](https://docs.astral.sh/ruff/rules/missing-newline-at-end-of-file/) · [Разбор на Stack Overflow](https://stackoverflow.com/questions/729692)

## Отсутствующие обязательные поля в конфигурациях

На двух YAML-документах одного профиля проверялось, что редактор назвал отсутствующее поле, указал его путь, пояснил требование схемы и снял замечание после добавления поля. Учитывается сочетание поля, его типа и описания. Одинаковые требования в нескольких ветвях схемы учтены один раз для инструмента. Проверка отдельных полей допускает другие сообщения в документе. [Источники схем](../resources/schemas/NOTICE.md)

| Компонент | Подтверждённые обязательные поля |
|---|---:|
| Docker Compose | 5 |
| Helm | 3 |
| Helmfile | 2 |
| Ansible | 1 |
| GitHub Actions | 5 |
| GitLab CI | 13 |
| Prometheus | 10 |
| Alertmanager | 4 |
| Grafana | 2 |
| Logstash | 2 |
| Argo CD | 87 |

## Выбор допустимого значения в YAML

Для каждой строки схемы получено сообщение YAML Language Server, прочитаны пояснения на русском и английском, применена правка сервера с предпросмотром Sreda и повторно проверен исправленный документ. Один набор допустимых значений поля считается один раз, независимо от числа предложений в меню. Путь и тип проверены на разобранном YAML. [Compose](https://docs.docker.com/reference/compose-file/services/#cgroup) · [GitLab CI](https://docs.gitlab.com/ci/yaml/#when) · [Аннотации Helm для Artifact Hub](https://artifacthub.io/docs/topics/annotations/helm/)

| Компонент | Подтверждённые ограничения выбора значения |
|---|---:|
| Docker Compose | 11 |
| Helm | 6 |
| Helmfile | 5 |
| Ansible | 2 |
| GitHub Actions | 10 |
| GitLab CI | 16 |
| Prometheus | 5 |
| Alertmanager | 5 |
| Grafana | 1 |
| Elasticsearch | 1 |
| Logstash | 2 |
| Kibana | 1 |
| Argo CD | 2 |

## Ошибки типов и операторов Java

В открытом файле JDT LS выдал 78 различных кодов с пояснением на русском и английском. Для 34 кодов проверка запросила действие сервера, получила правку и применила её к исходнику. Остальные примеры исправлены вручную. До исправления javac отклонил файл. После исправления сервер снял ошибку и javac создал Main.class. Отдельное предупреждение с уникальным именем локальной переменной связывает ответ JDT с проверяемой версией текста. Оно исключено из подсчёта. [Коды компилятора Eclipse](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html) · [Спецификация Java 21](https://docs.oracle.com/javase/specs/jls/se21/html/index.html)

| Код JDT | Правило Java | Проверенная правка |
|---|---|---|
| [16777372](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IllegalCast) | [§ 5.5](https://docs.oracle.com/javase/specs/jls/se21/html/jls-5.html#jls-5.5) | Исправлен пример вручную |
| [16777373](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidClassInstantiation) | [§ 15.9.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.9.1) | Исправлен пример вручную |
| [16777384](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UnhandledException) | [§ 11.2.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-11.html#jls-11.2.3) | Add throws declaration |
| [16777524](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IllegalModifierCombinationFinalAbstractForClass) | [§ 8.1.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.1) | Исправлен пример вручную |
| [16777528](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#SuperclassMustBeAClass) | [§ 8.1.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.4) | Change 'extends' to 'implements' |
| [16777529](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ClassExtendFinalClass) | [§ 8.1.1.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.1.2) | Remove 'final' modifier of 'Item' |
| [16777530](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateSuperInterface) | [§ 8.1.5](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.5) | Исправлен пример вручную |
| [16777531](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#SuperInterfaceMustBeAnInterface) | [§ 8.1.5](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.5) | Исправлен пример вручную |
| [16777533](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#HierarchyCircularity) | [§ 8.1.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.4) | Исправлен пример вручную |
| [16777536](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#CannotThrowType) | [§ 11.1.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-11.html#jls-11.1.1) | Исправлен пример вручную |
| [16777741](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IncorrectArityForParameterizedType) | [§ 4.5.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-4.html#jls-4.5.1) | Исправлен пример вручную |
| [16777742](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#TypeArgumentMismatch) | [§ 4.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-4.html#jls-4.4) | Исправлен пример вручную |
| [16777743](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateMethodErasure) | [§ 8.4.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.2) | Исправлен пример вручную |
| [16777751](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IllegalGenericArray) | [§ 15.10.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.10.1) | Исправлен пример вручную |
| [16777821](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidAnnotationMemberType) | [§ 9.6.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.6.1) | Исправлен пример вручную |
| [16777825](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MissingValueForAnnotationMember) | [§ 9.7.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.7.1) | Add missing attributes |
| [16777838](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DisallowedTargetForAnnotation) | [§ 9.6.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.6.4.1) | Исправлен пример вручную |
| [16778087](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ResourceHasToImplementAutoCloseable) | [§ 14.20.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20.3) | Исправлен пример вручную |
| [16778113](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateAnnotationNotMarkedRepeatable) | [§ 9.7.5](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.7.5) | Исправлен пример вручную |
| [16778720](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#VarLocalInitializedToNull) | [§ 14.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.4.1) | Исправлен пример вручную |
| [16778722](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#VarLocalCannotBeArrayInitalizers) | [§ 14.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.4.1) | Исправлен пример вручную |
| [16778949](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#RecordNonStaticFieldDeclarationInRecord) | [§ 8.10.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.10.2) | Исправлен пример вручную |
| [16778961](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#RecordAccessorMethodShouldBePublic) | [§ 8.10.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.10.3) | Исправлен пример вручную |
| [33554502](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UndefinedField) | [§ 15.11.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.11.1) | Change to 'length' |
| [33554503](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NotVisibleField) | [§ 6.6](https://docs.oracle.com/javase/specs/jls/se21/html/jls-6.html#jls-6.6) | Change visibility of 'n' to 'protected' |
| [33554506](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NonStaticFieldFromStaticInvocation) | [§ 8.3.1.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.3.1.1) | Change 'n' to 'static' |
| [33554512](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#FinalFieldAssignment) | [§ 8.3.1.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.3.1.2) | Remove 'final' modifier of 'n' |
| [33554513](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UninitializedBlankFinalField) | [§ 8.3.1.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.3.1.2) | Initialize final field 'n' at declaration. |
| [33554602](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateCase) | [§ 14.11.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.11.1) | Исправлен пример вручную |
| [33554772](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateField) | [§ 8.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.3) | Rename field 'count' |
| [67108966](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#AmbiguousMethod) | [§ 15.12.2.5](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.2.5) | Исправлен пример вручную |
| [67108969](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#VoidMethodReturnsValue) | [§ 14.17](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.17) | Change method return type to 'int' |
| [67108970](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MethodReturnsVoid) | [§ 15.12.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.3) | Исправлен пример вручную |
| [67108978](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NoMessageSendOnBaseType) | [§ 15.12.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.1) | Исправлен пример вручную |
| [67108979](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ParameterMismatch) | [§ 15.12.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.2) | Change method 'put(int)' to 'put(String)' |
| [67109219](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateMethod) | [§ 8.4.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.2) | Rename method 'f' |
| [67109264](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#AbstractMethodMustBeImplemented) | [§ 8.1.1.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.1.1) | Add unimplemented methods |
| [67109265](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#FinalMethodCannotBeOverridden) | [§ 8.4.3.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.3.3) | Remove 'final' modifier of 'Item.f'(..) |
| [67109266](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IncompatibleExceptionInThrowsClause) | [§ 8.4.8.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.8.3) | Remove exceptions from 'f(..)' |
| [67109268](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#IncompatibleReturnType) | [§ 8.4.8.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.8.3) | Исправлен пример вручную |
| [67109270](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#CannotOverrideAStaticMethodWithAnInstanceMethod) | [§ 8.4.8.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.8.1) | Remove 'static' modifier of 'A.f'(..) |
| [67109271](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#CannotHideAnInstanceMethodWithAStaticMethod) | [§ 8.4.8.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.8.2) | Remove 'static' modifier of 'f'(..) |
| [67109273](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MethodReducesVisibility) | [§ 8.4.8.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.8.3) | Change method visibility to 'public' |
| [67109498](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MethodMustOverrideOrImplement) | [§ 9.6.4.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.6.4.4) | Remove '@Override' annotation |
| [83886247](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UnreachableCatch) | [§ 11.2.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-11.html#jls-11.2.3) | Remove catch clause |
| [134217858](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UndefinedConstructor) | [§ 15.9.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.9.3) | Add argument to match 'A(int)' |
| [134217865](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#RecursiveConstructorInvocation) | [§ 8.8.7.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.8.7.1) | Исправлен пример вручную |
| [134217868](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UndefinedConstructorInDefaultConstructor) | [§ 8.8.9](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.8.9) | Add constructor 'B(int)' |
| [536870967](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#RedefinedLocal) | [§ 6.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-6.html#jls-6.4) | Rename 'count' |
| [536870968](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#RedefinedArgument) | [§ 8.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.1) | Rename 'n' |
| [536870970](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NonBlankFinalLocalAssignment) | [§ 4.12.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-4.html#jls-4.12.4) | Remove 'final' modifier of 'v' |
| [536871009](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#LambdaRedeclaresArgument) | [§ 15.27.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.27.1) | Rename 'x' |
| [536871062](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ArrayReferenceRequired) | [§ 15.10.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.10.3) | Исправлен пример вручную |
| [536871065](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NonConstantExpression) | [§ 15.29](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.29) | Исправлен пример вручную |
| [536871070](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#CannotDefineDimensionExpressionsWithInit) | [§ 15.10.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.10.1) | Исправлен пример вручную |
| [536871071](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MustDefineEitherDimensionExpressionsOrInitializer) | [§ 15.10.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.10.1) | Исправлен пример вручную |
| [536871072](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidOperator) | [§ 15](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15) | Исправлен пример вручную |
| [536871078](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#DuplicateDefaultCase) | [§ 14.11.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.11.1) | Исправлен пример вручную |
| [536871084](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidBreak) | [§ 14.15](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.15) | Исправлен пример вручную |
| [536871085](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidContinue) | [§ 14.16](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.16) | Исправлен пример вручную |
| [536871086](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#UndefinedLabel) | [§ 14.7](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.7) | Исправлен пример вручную |
| [536871112](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ThisInStaticContext) | [§ 15.8.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.8.3) | Исправлен пример вручную |
| [536871434](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#NonStaticTypeFromStaticInvocation) | [§ 8.1.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.2) | Исправлен пример вручную |
| [536871493](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidTypeForCollection) | [§ 14.14.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.14.2) | Исправлен пример вручную |
| [536871586](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#LocalMustBeEffectivelyFinal) | [§ 15.27.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.27.2) | Исправлен пример вручную |
| [553648315](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidCatchBlockSequence) | [§ 11.2.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-11.html#jls-11.2.3) | Remove catch clause |
| [553648781](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#TargetTypeNotAFunctionalInterface) | [§ 9.8](https://docs.oracle.com/javase/specs/jls/se21/html/jls-9.html#jls-9.8) | Исправлен пример вручную |
| [553648784](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#lambdaSignatureMismatched) | [§ 15.27.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.27.3) | Исправлен пример вручную |
| [553649001](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#InvalidUnionTypeReferenceSequence) | [§ 14.20](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.20) | Remove exception |
| [603979883](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#MethodRequiresBody) | [§ 8.4.7](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.7) | Add body |
| [603979884](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ShouldReturnValue) | [§ 8.4.7](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.7) | Add return statement |
| [603979888](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#BodyForNativeMethod) | [§ 8.4.3.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.3.4) | Remove 'native' modifier |
| [603979889](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#BodyForAbstractMethod) | [§ 8.4.3.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.4.3.1) | Remove 'abstract' modifier |
| [603979977](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#StaticMethodRequested) | [§ 15.12.3](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.12.3) | Change 'g()' to 'static' |
| [1073743324](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#VarLocalMultipleDeclarators) | [§ 14.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.4.1) | Исправлен пример вручную |
| [1073743327](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#VarLocalWithoutInitizalier) | [§ 14.4.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.4.1) | Исправлен пример вручную |
| [1073743531](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#SwitchExpressionsYieldMissingDefaultCase) | [§ 15.28.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.28.1) | Исправлен пример вручную |
| [1610612959](https://help.eclipse.org/latest/topic/org.eclipse.jdt.doc.isv/reference/api/org/eclipse/jdt/core/compiler/IProblem.html#ExpressionShouldBeAVariable) | [§ 15.26](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.26) | Исправлен пример вручную |

## Модули и рабочие области Go

Проверка использует команду сборки Sreda, локальный модуль и отключённую сеть Go. В каждом исправленном проекте удалось собрать программу и получить от подключённой библиотеки ожидаемое значение. Если Go сообщает конфликт всего манифеста и несколько строк подходят, открывается начало файла. Проверены отдельные ошибки go.mod и go.work. [Справочник Go](https://go.dev/ref/mod) · [Разбор локальной замены на Stack Overflow](https://stackoverflow.com/questions/55533971)

| Причина в Sreda | Проверенный файл и строка | Применена правка редактора |
|---|---|---|
| [block-comment](https://go.dev/ref/mod#go-mod-file) | go.mod · 7 | Да |
| [block-trailing](https://go.dev/ref/mod#go-mod-file) | go.mod · 9 | Исправлен пример вручную |
| [dependency-arguments](https://go.dev/ref/mod#go-mod-file) | go.mod · 5 | Исправлен пример вручную |
| [duplicate-directive](https://go.dev/ref/mod#go-mod-file) | go.mod · 7 | Исправлен пример вручную |
| [go-version](https://go.dev/ref/mod#go-mod-file-go) | go.mod · 3 | Исправлен пример вручную |
| [godebug-syntax](https://go.dev/ref/mod#go-mod-file-godebug) | go.mod · 7 | Исправлен пример вручную |
| [godebug-unknown](https://go.dev/doc/godebug) | go.mod · 7 | Исправлен пример вручную |
| [local-version](https://go.dev/ref/mod#go-mod-file-replace) | go.mod · 6 | Да |
| [major-version](https://go.dev/ref/mod#major-version-suffixes) | go.mod · 5 | Исправлен пример вручную |
| [module-arguments](https://go.dev/ref/mod#go-mod-file-module) | go.mod · 1 | Исправлен пример вручную |
| [module-missing](https://go.dev/ref/mod#go-mod-file-module) | go.mod · 1 | Исправлен пример вручную |
| [open-block](https://go.dev/ref/mod#go-mod-file) | go.mod · 7 | Исправлен пример вручную |
| [replace-conflict](https://go.dev/ref/mod#go-mod-file-replace) | go.mod · 1 | Исправлен пример вручную |
| [replace-manifest](https://go.dev/ref/mod#go-mod-file-replace) | go.mod · 6 | Исправлен пример вручную |
| [replace-path](https://go.dev/ref/mod#go-mod-file-replace) | go.mod · 6 | Исправлен пример вручную |
| [replace-syntax](https://go.dev/ref/mod#go-mod-file-replace) | go.mod · 6 | Да |
| [retract-interval](https://go.dev/ref/mod#go-mod-file-retract) | go.mod · 7 | Исправлен пример вручную |
| [tool-arguments](https://go.dev/ref/mod#go-mod-file-tool) | go.mod · 7 | Исправлен пример вручную |
| [toolchain-minimum](https://go.dev/doc/toolchain) | go.mod · 3 | Исправлен пример вручную |
| [toolchain-name](https://go.dev/doc/toolchain) | go.mod · 7 | Исправлен пример вручную |
| [unclosed-string](https://go.dev/ref/mod#go-mod-file) | go.mod · 1 | Исправлен пример вручную |
| [unknown-directive](https://go.dev/ref/mod#go-mod-file) | go.mod · 5 | Да |
| [work-duplicate-module](https://go.dev/ref/mod#workspaces) | go.work · 1 | Исправлен пример вручную |
| [work-duplicate-path](https://go.dev/ref/mod#go-work-file-use) | go.work · 3 | Исправлен пример вручную |
| [work-missing](https://go.dev/ref/mod#go-work-file-use) | go.work · 3 | Исправлен пример вручную |
| [work-replace](https://go.dev/ref/mod#go-work-file-replace) | go.work · 4 | Исправлен пример вручную |
| [work-unlisted](https://go.dev/ref/mod#go-work-file-use) | go.work · 1 | Исправлен пример вручную |
| [work-use](https://go.dev/ref/mod#go-work-file-use) | go.work · 2 | Исправлен пример вручную |
| [work-version](https://go.dev/doc/toolchain) | go.work · 1 | Исправлен пример вручную |

## Установка зависимостей Python

В pip 26.1.2 воспроизведено 43 различных причин. Для каждой проверены исходное сообщение, конкретная строка вложенного файла зависимостей или pyproject.toml и пояснения на русском и английском. После исправления установленная библиотека была загружена интерпретатором проекта и вернула ожидаемую версию. В 8 случаях применена правка редактора. Остальные исправления проверены после ручного изменения тестового файла. Команда прогона — `node --import tsx scripts/diagnostics/check-pip.ts`. Идентификаторы в таблице обозначают причины в Sreda. [Спецификация зависимостей](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) · [Разбор конфликта зависимостей](https://stackoverflow.com/questions/74190982)

<details><summary>Проверенные причины и источники</summary>

| Причина и источник | Файл | Сообщение | Исправление в примере |
|---|---|---|---|
| [backend-unavailable](https://packaging.python.org/en/latest/specifications/pyproject-toml/#the-build-system-table) | pyproject.toml | Ошибка | Вручную |
| [build-dependency-install](https://pip.pypa.io/en/stable/reference/build-system/pyproject-toml/#build-time-dependencies) | pyproject.toml | Ошибка | Вручную |
| [build-requires-missing](https://packaging.python.org/en/latest/specifications/pyproject-toml/#the-build-system-table) | pyproject.toml | Ошибка | Вручную |
| [build-requires-specifier](https://packaging.python.org/en/latest/specifications/pyproject-toml/#the-build-system-table) | pyproject.toml | Ошибка | Вручную |
| [build-requires-type](https://packaging.python.org/en/latest/specifications/pyproject-toml/#the-build-system-table) | pyproject.toml | Ошибка | Быстрая правка редактора |
| [build-toml](https://toml.io/en/v1.0.0) | pyproject.toml | Ошибка | Вручную |
| [constraint-editable](https://pip.pypa.io/en/stable/user_guide/#constraints-files) | deps.in | Ошибка | Вручную |
| [constraint-extra](https://pip.pypa.io/en/stable/user_guide/#constraints-files) | deps.in | Ошибка | Вручную |
| [direct-url](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [distribution-missing](https://pip.pypa.io/en/stable/cli/pip_install/#finding-packages) | deps.in | Ошибка | Вручную |
| [editable-target](https://pip.pypa.io/en/stable/topics/local-project-installs/) | deps.in | Ошибка | Вручную |
| [extra-name](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [extras-bracket](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [extras-separator](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [hash-algorithm](https://pip.pypa.io/en/stable/topics/secure-installs/) | deps.in | Ошибка | Вручную |
| [hash-format](https://pip.pypa.io/en/stable/topics/secure-installs/) | deps.in | Ошибка | Вручную |
| [hash-mismatch](https://pip.pypa.io/en/stable/topics/secure-installs/) | deps.in | Ошибка | Вручную |
| [hash-missing](https://pip.pypa.io/en/stable/topics/secure-installs/) | deps.in | Ошибка | Вручную |
| [hash-unpinned](https://pip.pypa.io/en/stable/topics/secure-installs/) | deps.in | Ошибка | Вручную |
| [include-cycle](https://pip.pypa.io/en/stable/reference/requirements-file-format/) | deps.in | Ошибка | Вручную |
| [include-missing](https://pip.pypa.io/en/stable/reference/requirements-file-format/) | deps.in | Ошибка | Вручную |
| [invalid-wheel](https://packaging.python.org/en/latest/specifications/binary-distribution-format/) | deps.in | Ошибка | Вручную |
| [local-version](https://packaging.python.org/en/latest/specifications/version-specifiers/) | deps.in | Ошибка | Вручную |
| [marker-end](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [marker-not-in](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [marker-operand](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [marker-operator](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [marker-parenthesis](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [option-argument](https://pip.pypa.io/en/stable/reference/requirements-file-format/) | deps.in | Ошибка | Вручную |
| [option-quotes](https://pip.pypa.io/en/stable/reference/requirements-file-format/) | deps.in | Ошибка | Вручную |
| [project-metadata](https://pip.pypa.io/en/stable/topics/local-project-installs/) | deps.in | Ошибка | Вручную |
| [python-version](https://packaging.python.org/en/latest/specifications/core-metadata/#requires-python) | deps.in | Ошибка | Вручную |
| [requirement-name](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [resolution-conflict](https://pip.pypa.io/en/stable/topics/dependency-resolution/#dealing-with-dependency-conflicts) | deps.in | Ошибка | Вручную |
| [specifier-separator](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [unknown-extra](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Предупреждение | Вручную |
| [unknown-option](https://pip.pypa.io/en/stable/reference/requirements-file-format/) | deps.in | Ошибка | Вручную |
| [unsupported-wheel](https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/) | deps.in | Ошибка | Вручную |
| [url-marker](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Вручную |
| [version-operator](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [version-parenthesis](https://packaging.python.org/en/latest/specifications/dependency-specifiers/) | deps.in | Ошибка | Быстрая правка редактора |
| [wheel-filename](https://packaging.python.org/en/latest/specifications/binary-distribution-format/) | deps.in | Ошибка | Вручную |
| [wildcard-comparison](https://packaging.python.org/en/latest/specifications/version-specifiers/) | deps.in | Ошибка | Вручную |

</details>

## Ошибки .NET SDK, MSBuild и NuGet

Во вложенных C#-проектах с кириллицей в пути проверено 61 отдельных кодов. Для каждого редактор получил сообщение сборщика с путём к проекту или импорту, пояснением на русском и английском и ссылкой Microsoft. После изменения XML приложение прошло восстановление зависимостей, сборку и запуск с проверкой вывода. Для NuGet тест собирает пакеты с разными версиями и платформами в локальный источник. Исправленное приложение обращается к коду из пакета. [Диагностика .NET SDK](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/) · [Диагностика MSBuild](https://learn.microsoft.com/en-us/visualstudio/msbuild/msbuild-errors) · [Диагностика NuGet](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings)

При повторном включении файла Sreda проверяет имя элемента и конкретный путь. Замена Include на Update сохраняет Link и другие метаданные. Во время прогона такая правка и другие действия редактора применялись только к проверенной версии файла. [NETSDK1022](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1022) · [Пример с повторным Compile](https://stackoverflow.com/questions/75998879)

<details><summary>Подтверждённые коды и этапы проверки</summary>

| Код и источник | Сообщение | Когда проверено | Исправление в примере |
|---|---|---|---|
| [MSB3022](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb3022) | Ошибка | В результате сборки | Вручную |
| [MSB3023](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb3023) | Ошибка | В результате сборки | Вручную |
| [MSB3024](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb3024) | Ошибка | В результате сборки | Вручную |
| [MSB3030](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb3030) | Ошибка | В результате сборки | Вручную |
| [MSB4003](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4003) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4004](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4004) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4006](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4006) | Ошибка | В результате сборки | Вручную |
| [MSB4011](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4011) | Предупреждение | В результате сборки | Вручную |
| [MSB4012](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4012) | Ошибка | В результате сборки | Вручную |
| [MSB4019](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4019) | Ошибка | В результате сборки | Вручную |
| [MSB4021](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4021) | Ошибка | В результате сборки | Вручную |
| [MSB4025](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4025) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4030](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4030) | Ошибка | В результате сборки | Вручную |
| [MSB4033](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4033) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4035](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4035) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4036](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4036) | Ошибка | В результате сборки | Вручную |
| [MSB4041](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4041) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4044](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4044) | Ошибка | В результате сборки | Вручную |
| [MSB4057](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4057) | Ошибка | В результате сборки | Вручную |
| [MSB4064](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4064) | Ошибка | В результате сборки | Вручную |
| [MSB4066](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4066) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4067](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4067) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4092](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4092) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4111](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4111) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4113](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4113) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4116](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4116) | Ошибка | В результате сборки | Вручную |
| [MSB4130](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4130) | Предупреждение | В результате сборки | Вручную |
| [MSB4184](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4184) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4186](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4186) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4210](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4210) | Предупреждение | В результате сборки | Вручную |
| [MSB4232](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4232) | Ошибка | При восстановлении зависимостей | Вручную |
| [MSB4236](https://learn.microsoft.com/en-us/visualstudio/msbuild/errors/msb4236) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1013](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1013) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1022](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1022) | Ошибка | В результате сборки | Быстрая правка редактора |
| [NETSDK1032](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1032) | Ошибка | В результате сборки | Вручную |
| [NETSDK1045](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1045) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1073](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1073) | Ошибка | В результате сборки | Вручную |
| [NETSDK1080](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1080) | Предупреждение | В результате сборки | Вручную |
| [NETSDK1083](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1083) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1135](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1135) | Ошибка | В результате сборки | Вручную |
| [NETSDK1136](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1136) | Ошибка | В результате сборки | Быстрая правка редактора |
| [NETSDK1137](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1137) | Предупреждение | В результате сборки | Быстрая правка редактора |
| [NETSDK1139](https://github.com/dotnet/docs/blob/baf3a848bead7f554235be482a8ad6a30db122f5/docs/core/tools/sdk-errors/index.md#L307) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1147](https://learn.microsoft.com/en-us/dotnet/core/tools/sdk-errors/netsdk1147) | Ошибка | При восстановлении зависимостей | Вручную |
| [NETSDK1189](https://github.com/dotnet/docs/blob/baf3a848bead7f554235be482a8ad6a30db122f5/docs/core/tools/sdk-errors/index.md#L356) | Предупреждение | В результате сборки | Вручную |
| [NETSDK1199](https://github.com/dotnet/docs/blob/baf3a848bead7f554235be482a8ad6a30db122f5/docs/core/tools/sdk-errors/index.md#L366) | Ошибка | В результате сборки | Вручную |
| [NU1008](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1008) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1010](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1010) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1015](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1015) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1100](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1100) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1101](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1101) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1102](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1102) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1103](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1103) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1108](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1108) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1201](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1201) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1202](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1202) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1301](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1301) | Ошибка | При восстановлении зависимостей | Вручную |
| [NU1504](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1504) | Предупреждение | В результате сборки | Вручную |
| [NU1603](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1603) | Предупреждение | В результате сборки | Быстрая правка редактора |
| [NU1604](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1604) | Предупреждение | В результате сборки | Вручную |
| [NU1605](https://learn.microsoft.com/en-us/nuget/reference/errors-and-warnings/nu1605) | Ошибка | При восстановлении зависимостей | Вручную |

</details>

## Lua и StyLua

При форматировании несохранённого Lua-файла во вложенной папке Maven-проекта подтверждено 32 разных нарушений грамматики. Для каждого проверены исходное сообщение StyLua 2.6.0, строка и позиция в редакторе, пояснения на русском и английском и соответствующий раздел справочника. Lua 5.4.8 отклонила каждый исходный пример и приняла исправленный код после форматирования. [Справочник Lua](https://www.lua.org/manual/5.4/manual.html#9) · [Реализация CLI StyLua](https://github.com/JohnnyMorganz/StyLua/blob/v2.6.0/src/cli/main.rs)

Для 5 случаев проверена точечная правка через механизм быстрых исправлений. В остальных примерах исправление из пояснения внесено в буфер проверочным сценарием. Эти результаты относятся к команде форматирования. Отдельные проверки LuaLS относятся к диагностике при вводе. [Разбор пропущенного end](https://stackoverflow.com/questions/39477108) · [Оператор неравенства](https://stackoverflow.com/questions/34713203)

<details><summary>Пояснения и источники для каждого случая StyLua</summary>

| Ошибка | Что проверить | Правка Alt+Enter в примере | Источники |
|---|---|---|---|
| `after-return` | Предыдущий оператор завершает блок. Если это return, перенесите нужное действие перед ним или поместите условный возврат в отдельную ветвь. | Вручную | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `assignment-value` | Укажите выражение справа от =. Для объявления локальной переменной с начальным значением nil можно оставить только local и имя. | Вручную | [Lua §3.3.3](https://www.lua.org/manual/5.4/manual.html#3.3.3) |
| `attribute-close` | В Lua 5.4 атрибут локальной переменной записывается в угловых скобках, например local limit <const> = 5. | Вручную | [Lua §3.3.7](https://www.lua.org/manual/5.4/manual.html#3.3.7) |
| `block-end` | Сопоставьте вложенные блоки с их end, начиная с самого внутреннего. Для функции end ставится после последнего оператора тела. | Вручную | [Lua §9](https://www.lua.org/manual/5.4/manual.html#9) · [Stack Overflow](https://stackoverflow.com/questions/39477108) |
| `closing-bracket` | Закройте выражение ключа квадратной скобкой. При объявлении поля таблицы за ней следуют = и значение. | Вручную | [Lua §9](https://www.lua.org/manual/5.4/manual.html#9) |
| `closing-paren` | Проверьте парную закрывающую скобку. Если внутри несколько аргументов, разделите их запятыми до закрытия списка. | Вручную | [Lua §9](https://www.lua.org/manual/5.4/manual.html#9) |
| `comment` | Закройте длинный комментарий скобками того же уровня, например --[=[ текст ]=]. | Вручную | [Lua §3.1](https://www.lua.org/manual/5.4/manual.html#3.1) |
| `condition` | Запишите проверяемое выражение после ключевого слова. У repeat условие стоит после until. | Вручную | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `for-in` | В обобщённом for отделите имена переменных от выражения итератора словом in, например for k, v in pairs(t) do. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `for-iterator` | Между in и do укажите итератор, например pairs(t) для перебора таблицы. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `for-limit` | После начального значения укажите через запятую границу цикла, например for i = 1, n do. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `for-name` | После for укажите имя локальной переменной цикла, например for i = 1, n do. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `for-start` | Укажите начальное значение числового цикла после знака равенства. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `for-step` | После второй запятой укажите шаг. Для шага 1 можно убрать вторую запятую. | Вручную | [Lua §3.3.5](https://www.lua.org/manual/5.4/manual.html#3.3.5) |
| `function-body` | После имени функции откройте список параметров скобками. Даже функция без параметров объявляется с (). | Вручную | [Lua §3.4.11](https://www.lua.org/manual/5.4/manual.html#3.4.11) |
| `function-name` | Укажите имя объявляемой функции. Анонимную функцию можно присвоить переменной как выражение function(...) ... end. | Вручную | [Lua §3.4.11](https://www.lua.org/manual/5.4/manual.html#3.4.11) |
| `index` | В квадратных скобках укажите выражение ключа, например t[key]. | Вручную | [Lua §3.2](https://www.lua.org/manual/5.4/manual.html#3.2) |
| `label` | Объявите метку в виде ::имя:: и укажите это имя в goto. Переход должен вести к видимой метке. | Вручную | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `local-name` | После local укажите имя переменной или объявите именованную функцию через local function. | Вручную | [Lua §3.3.7](https://www.lua.org/manual/5.4/manual.html#3.3.7) |
| `loop-do` | Перед первым оператором тела цикла поставьте do. У while сначала идёт условие, у for — параметры обхода. | Да | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `member-name` | После точки укажите имя поля, после двоеточия — имя метода. Для вычисляемого имени поля используйте t[key]. | Вручную | [Lua §3.4.10](https://www.lua.org/manual/5.4/manual.html#3.4.10) |
| `method-arguments` | Завершите вызов метода аргументами, например obj:run(). Чтобы получить функцию как значение, используйте obj.run. | Вручную | [Lua §3.4.10](https://www.lua.org/manual/5.4/manual.html#3.4.10) |
| `not-equal` | Для сравнения на неравенство в Lua используется ~=. | Да | [Lua §3.4.4](https://www.lua.org/manual/5.4/manual.html#3.4.4) · [Stack Overflow](https://stackoverflow.com/questions/34713203) |
| `number` | Проверьте запись числа. После 0x нужны шестнадцатеричные цифры, а после показателя степени — цифры показателя. | Вручную | [Lua §3.1](https://www.lua.org/manual/5.4/manual.html#3.1) |
| `operand` | Допишите операнд после оператора. Для отрицания условия в Lua используется not выражение. | Вручную | [Lua §3.4](https://www.lua.org/manual/5.4/manual.html#3.4) |
| `parameters` | В списке параметров укажите имена через запятую. Для переменного числа аргументов используйте ... в конце списка. | Вручную | [Lua §3.4.11](https://www.lua.org/manual/5.4/manual.html#3.4.11) |
| `repeat-until` | Завершите блок repeat словом until и условием выхода. Условие проверяется после выполнения тела. | Вручную | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `string` | Закройте строку парной кавычкой. В длинной строке число знаков = между закрывающими скобками должно совпадать с открывающим разделителем. | Вручную | [Lua §3.1](https://www.lua.org/manual/5.4/manual.html#3.1) |
| `table-fields` | Если поле последнее, закройте таблицу фигурной скобкой. Если дальше идёт ещё одно поле, разделите их запятой или точкой с запятой. | Вручную | [Lua §3.4.9](https://www.lua.org/manual/5.4/manual.html#3.4.9) |
| `table-key-equals` | Поле с вычисляемым ключом записывается как [ключ] = значение. Поставьте знак равенства после закрывающей скобки. | Да | [Lua §3.4.9](https://www.lua.org/manual/5.4/manual.html#3.4.9) |
| `then` | После условия if или elseif поставьте then перед первым оператором ветви. | Да | [Lua §3.3.4](https://www.lua.org/manual/5.4/manual.html#3.3.4) |
| `trailing-comma` | После запятой в списке аргументов, параметров или имён должен быть следующий элемент. Уберите завершающую запятую или допишите элемент. | Да | [Lua §9](https://www.lua.org/manual/5.4/manual.html#9) |

</details>

## Предупреждения LuaLS в редакторе

На открытом Lua-файле подтверждено 62 разных предупреждений и замечаний. При настройках Sreda по умолчанию получено 52, ещё 10 проверено с явным включением правил в проектном файле `.luarc.json`. Для каждого кода проверялись две версии одного буфера, диапазон сообщения и описание из справочника LuaLS на английском. [Правила LuaLS](https://luals.github.io/wiki/diagnostics/) · [Настройки проверок](https://luals.github.io/wiki/settings/#diagnosticsneededfilestatus)

В справочнике версии 3.19.2 есть 63 именованных правила семантики и стиля. В реестре сервера включены по умолчанию 52 правила, ещё 10 требуют настройки. Строка регистрации `unnecessary-assert` закомментирована. Эта запись осталась в справочнике и исключена из счётчика проверенных диагностик. Ошибки синтаксического разбора самого LuaLS требуют отдельной проверки. [Реестр LuaLS 3.19.2](https://github.com/LuaLS/lua-language-server/blob/3.19.2/script/proto/diagnostic.lua)

Например, цикл от 4 до 1 требует отрицательного шага. Для повторных ключей в конструкторе таблицы следует выбрать отдельные имена или явно присвоить новое значение после создания таблицы. Порядок присваиваний внутри конструктора Lua не гарантирует. [Числовой for](https://www.lua.org/manual/5.4/manual.html#3.3.5) · [Конструкторы таблиц](https://www.lua.org/manual/5.4/manual.html#3.4.9) · [Пример с повторным индексом](https://stackoverflow.com/questions/56182914)

<details><summary>Проверенные правила LuaLS и условия включения</summary>

| Правило | Когда появляется |
|---|---|
| [ambiguity-1](https://luals.github.io/wiki/diagnostics/#ambiguity-1) | По умолчанию |
| [assign-type-mismatch](https://luals.github.io/wiki/diagnostics/#assign-type-mismatch) | По умолчанию |
| [await-in-sync](https://luals.github.io/wiki/diagnostics/#await-in-sync) | Включено в настройках тестового проекта |
| [cast-local-type](https://luals.github.io/wiki/diagnostics/#cast-local-type) | По умолчанию |
| [cast-type-mismatch](https://luals.github.io/wiki/diagnostics/#cast-type-mismatch) | По умолчанию |
| [circle-doc-class](https://luals.github.io/wiki/diagnostics/#circle-doc-class) | По умолчанию |
| [close-non-object](https://luals.github.io/wiki/diagnostics/#close-non-object) | По умолчанию |
| [code-after-break](https://luals.github.io/wiki/diagnostics/#code-after-break) | По умолчанию |
| [codestyle-check](https://luals.github.io/wiki/diagnostics/#codestyle-check) | Включено в настройках тестового проекта |
| [count-down-loop](https://luals.github.io/wiki/diagnostics/#count-down-loop) | По умолчанию |
| [deprecated](https://luals.github.io/wiki/diagnostics/#deprecated) | По умолчанию |
| [different-requires](https://luals.github.io/wiki/diagnostics/#different-requires) | По умолчанию |
| [discard-returns](https://luals.github.io/wiki/diagnostics/#discard-returns) | По умолчанию |
| [doc-field-no-class](https://luals.github.io/wiki/diagnostics/#doc-field-no-class) | По умолчанию |
| [duplicate-doc-alias](https://luals.github.io/wiki/diagnostics/#duplicate-doc-alias) | По умолчанию |
| [duplicate-doc-field](https://luals.github.io/wiki/diagnostics/#duplicate-doc-field) | По умолчанию |
| [duplicate-doc-param](https://luals.github.io/wiki/diagnostics/#duplicate-doc-param) | По умолчанию |
| [duplicate-index](https://luals.github.io/wiki/diagnostics/#duplicate-index) | По умолчанию |
| [duplicate-set-field](https://luals.github.io/wiki/diagnostics/#duplicate-set-field) | По умолчанию |
| [empty-block](https://luals.github.io/wiki/diagnostics/#empty-block) | По умолчанию |
| [global-element](https://luals.github.io/wiki/diagnostics/#global-element) | Включено в настройках тестового проекта |
| [global-in-nil-env](https://luals.github.io/wiki/diagnostics/#global-in-nil-env) | По умолчанию |
| [incomplete-signature-doc](https://luals.github.io/wiki/diagnostics/#incomplete-signature-doc) | Включено в настройках тестового проекта |
| [inject-field](https://luals.github.io/wiki/diagnostics/#inject-field) | По умолчанию |
| [invisible](https://luals.github.io/wiki/diagnostics/#invisible) | По умолчанию |
| [lowercase-global](https://luals.github.io/wiki/diagnostics/#lowercase-global) | По умолчанию |
| [missing-fields](https://luals.github.io/wiki/diagnostics/#missing-fields) | По умолчанию |
| [missing-global-doc](https://luals.github.io/wiki/diagnostics/#missing-global-doc) | Включено в настройках тестового проекта |
| [missing-local-export-doc](https://luals.github.io/wiki/diagnostics/#missing-local-export-doc) | Включено в настройках тестового проекта |
| [missing-parameter](https://luals.github.io/wiki/diagnostics/#missing-parameter) | По умолчанию |
| [missing-return](https://luals.github.io/wiki/diagnostics/#missing-return) | По умолчанию |
| [missing-return-value](https://luals.github.io/wiki/diagnostics/#missing-return-value) | По умолчанию |
| [name-style-check](https://luals.github.io/wiki/diagnostics/#name-style-check) | Включено в настройках тестового проекта |
| [need-check-nil](https://luals.github.io/wiki/diagnostics/#need-check-nil) | По умолчанию |
| [newfield-call](https://luals.github.io/wiki/diagnostics/#newfield-call) | По умолчанию |
| [newline-call](https://luals.github.io/wiki/diagnostics/#newline-call) | По умолчанию |
| [no-unknown](https://luals.github.io/wiki/diagnostics/#no-unknown) | Включено в настройках тестового проекта |
| [not-yieldable](https://luals.github.io/wiki/diagnostics/#not-yieldable) | Включено в настройках тестового проекта |
| [param-type-mismatch](https://luals.github.io/wiki/diagnostics/#param-type-mismatch) | По умолчанию |
| [redefined-local](https://luals.github.io/wiki/diagnostics/#redefined-local) | По умолчанию |
| [redundant-parameter](https://luals.github.io/wiki/diagnostics/#redundant-parameter) | По умолчанию |
| [redundant-return](https://luals.github.io/wiki/diagnostics/#redundant-return) | По умолчанию |
| [redundant-return-value](https://luals.github.io/wiki/diagnostics/#redundant-return-value) | По умолчанию |
| [redundant-value](https://luals.github.io/wiki/diagnostics/#redundant-value) | По умолчанию |
| [return-type-mismatch](https://luals.github.io/wiki/diagnostics/#return-type-mismatch) | По умолчанию |
| [spell-check](https://luals.github.io/wiki/diagnostics/#spell-check) | Включено в настройках тестового проекта |
| [trailing-space](https://luals.github.io/wiki/diagnostics/#trailing-space) | По умолчанию |
| [unbalanced-assignments](https://luals.github.io/wiki/diagnostics/#unbalanced-assignments) | По умолчанию |
| [undefined-doc-class](https://luals.github.io/wiki/diagnostics/#undefined-doc-class) | По умолчанию |
| [undefined-doc-name](https://luals.github.io/wiki/diagnostics/#undefined-doc-name) | По умолчанию |
| [undefined-doc-param](https://luals.github.io/wiki/diagnostics/#undefined-doc-param) | По умолчанию |
| [undefined-env-child](https://luals.github.io/wiki/diagnostics/#undefined-env-child) | По умолчанию |
| [undefined-field](https://luals.github.io/wiki/diagnostics/#undefined-field) | По умолчанию |
| [undefined-global](https://luals.github.io/wiki/diagnostics/#undefined-global) | По умолчанию |
| [unknown-cast-variable](https://luals.github.io/wiki/diagnostics/#unknown-cast-variable) | По умолчанию |
| [unknown-diag-code](https://luals.github.io/wiki/diagnostics/#unknown-diag-code) | По умолчанию |
| [unknown-operator](https://luals.github.io/wiki/diagnostics/#unknown-operator) | По умолчанию |
| [unreachable-code](https://luals.github.io/wiki/diagnostics/#unreachable-code) | По умолчанию |
| [unused-function](https://luals.github.io/wiki/diagnostics/#unused-function) | По умолчанию |
| [unused-label](https://luals.github.io/wiki/diagnostics/#unused-label) | По умолчанию |
| [unused-local](https://luals.github.io/wiki/diagnostics/#unused-local) | По умолчанию |
| [unused-vararg](https://luals.github.io/wiki/diagnostics/#unused-vararg) | По умолчанию |

</details>

## Синтаксис Go и gofmt

Проверено 33 отдельных ограничений при форматировании открытого буфера. Для 33 тот же разбор получен от gopls во время редактирования. Все исправленные примеры приняли gofmt и компилятор Go 1.27.4. Повторения одной ошибки при разных основаниях чисел или использовании go и defer объединены. [Спецификация Go](https://go.dev/ref/spec) · [gofmt](https://pkg.go.dev/cmd/gofmt)

В многострочном литерале и вызове функции для строки с простым значением Alt+Enter предлагает запятую перед переносом. При наличии комментария запятая вставляется перед ним. [Пример на Stack Overflow](https://stackoverflow.com/questions/34956202)

## FastAPI

Для FastAPI 0.165.0 проверено 17 ошибок объявления маршрутов, зависимостей и моделей ответа. После исправления исходника повторно запускалась обнаруженная IDE цель FastAPI на Uvicorn и выполнялся запрос к объявленному маршруту. Обе правки литерала префикса APIRouter проверены на результате действия редактора. Для включения роутера с пустыми путём и префиксом доступен разбор примера. [APIRouter](https://fastapi.tiangolo.com/tutorial/bigger-applications/) · [Модели ответа](https://fastapi.tiangolo.com/tutorial/response-model/) · [Разбор пустого пути](https://stackoverflow.com/questions/78828757)

## Uvicorn

Для Uvicorn 0.54.0 подтверждено 13 разных ошибок и предупреждений. Проверка запускает Python-проект через Sreda, получает диагностику через события работающего приложения и после правки проверяет ответ HTTP 200 с ожидаемым телом на локальном порту.

Среди проверок есть ошибки импорта, вызова фабрики и отправки ответа ASGI, а также предупреждения о перезагрузке и рабочих процессах. [Настройка Uvicorn](https://uvicorn.dev/settings/) · [Ответ приложения ASGI](https://asgi.readthedocs.io/en/stable/specs/www.html#http) · [Разбор ошибки импорта](https://stackoverflow.com/questions/60819376)

## Pydantic

Командой запуска Python-проекта проверено 120 ошибок валидации, вызова функций и объявления моделей в Pydantic 2.14.4 (pydantic-core 2.50.5). Проверка требует исходной строки проекта, пояснения на двух языках и успешного выполнения исправленного примера. Ещё 40 кодов проверены через SchemaValidator и обработчик вывода Sreda. Совпадающие коды учитываются один раз.

Для typed-dict-version и frozen_dict_type применяются отдельные интерпретаторы CPython 3.11.18 и 3.15.2. В панели есть пояснение на выбранном языке, выдержка и ссылка на соответствующую редакцию документации. Значение input_value остаётся в исходном журнале процесса. [Ошибки деклараций](https://docs.pydantic.dev/latest/errors/usage_errors/) · [Коды валидации](https://docs.pydantic.dev/latest/errors/validation_errors/) · [Разбор вложенного discriminator](https://stackoverflow.com/questions/77170542)

## Анализаторы .NET

На .NET SDK 10.0.301 подтверждено предупреждений — 58. Для каждого правила собраны две версии C#-файла кнопкой сборки проекта. Проверка требует правильных координат, русского пояснения, английской рекомендации Microsoft и исчезновения исходного предупреждения после исправления. Хеши собранных DLL подтверждают повторную компиляцию.

В проверочном проекте правила включены по одному через .editorconfig для соответствующих файлов. При работе с пользовательским проектом состав предупреждений определяют его настройки. Проверены CA1002, CA1008, CA1012, CA1024, CA1031, CA1032, CA1044, CA1051, CA1062, CA1069, CA1304, CA1305, CA1307, CA1309, CA1310, CA1311, CA1805, CA1813, CA1819, CA1821, CA1822, CA1825, CA1826, CA1827, CA1829, CA1830, CA1831, CA1832, CA1833, CA1834, CA1835, CA1836, CA1837, CA1839, CA1840, CA1841, CA1842, CA1843, CA1846, CA1847, CA1853, CA1854, CA1855, CA1858, CA1860, CA1864, CA1868, CA2007, CA2016, CA2018, CA2019, CA2021, CA2022, CA2200, CA2201, CA2208, CA2211, CA2250.

При LangVersion=12 отдельно проверены CA1842, CA1843. Те же однопараметрические вызовы Task.WhenAll и Task.WaitAll в конфигурации SDK по умолчанию прошли без этих предупреждений. [Выбор перегрузки params в C#](https://learn.microsoft.com/en-us/dotnet/core/compatibility/core-libraries/9.0/params-overloads) · [Настройка анализаторов](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/configuration-options) · [Правило для пустого массива](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/quality-rules/ca1825) · [Пример на Stack Overflow](https://stackoverflow.com/a/58949939)

## JUnit Jupiter

В Maven и Gradle проверены JUnit Jupiter 5.11.4 и 6.1.3. В каждой конфигурации отдельный тест сверяет версии загруженных API и движка. Ошибка учитывается один раз после проверки исходной позиции, пояснения и успешного выполнения исправленного теста во всех четырёх конфигурациях.

Подтверждённые случаи (38): `argument-conversion`, `arguments-empty`, `arguments-source-missing`, `assertAll`, `assertArrayEquals`, `assertDoesNotThrow`, `assertEquals`, `assertFalse`, `assertInstanceOf`, `assertIterableEquals`, `assertLinesMatch`, `assertNotEquals`, `assertNotNull`, `assertNotSame`, `assertNull`, `assertSame`, `assertThrows.none`, `assertThrows.type`, `assertThrowsExactly.none`, `assertThrowsExactly.type`, `assertTimeout`, `assertTimeoutPreemptively`, `assertTrue`, `csv-delimiter`, `dynamic-result`, `enum-name`, `fail`, `lifecycle-static`, `method-source-missing`, `method-source-signature`, `method-source-static`, `null-primitive`, `repetition-count`, `resolver-competing`, `resolver-missing`, `single-constructor`, `template-provider`, `value-source-types`.

Команда «Запустить тесты» также доступна проектам без main. Sreda читает новые отчёты Surefire и Gradle из стандартных каталогов. Если обнаружение тестов остановилось до создания XML, проверяется сообщение самого движка. Когда имя метода потеряно, переход возможен к однозначно найденному тесту или к его классу.

Для @RepeatedTest(0) доступна замена на одно повторение. Для сравнения значений панель показывает фактический и ожидаемый результаты и предлагает проверить расчёт. [Утверждения](https://docs.junit.org/6.1.3/writing-tests/assertions.html) · [Параметризованные тесты](https://docs.junit.org/6.1.3/writing-tests/parameterized-classes-and-tests.html) · [Разбор ParameterResolver на Stack Overflow](https://stackoverflow.com/questions/51867650)

## Сборка Java

Обычные Java-проекты проверены той же командой сборки, которую вызывает кнопка IDE. Число подтверждённых диагностик для javac 21.0.13.1 — 22. Для каждой пары проверяются файл и позиция, сообщение для панели «Проблемы», пояснения на двух языках и сборка исправленного варианта без предупреждений. Каждая категория -Xlint учтена один раз. Ошибки, которые воспроизвели и javac, и JDT LS, учитываются в строке Java один раз.

Для 19 категорий отдельно проверен вывод Maven Compiler Plugin 3.16.0. Проверка требует компиляции каждого файла в обоих прогонах. Sreda распознаёт предупреждения, для которых плагин опускает ключ -Xlint. Повторная проверка тех же случаев через Maven сохраняет прежнее число диагностик Java.

В Windows Sreda задаёт кодировку потоков JVM, чтобы сохранить русские имена файлов и вывод в консоли. Для Maven учитываются уровень сообщения и координаты из журнала компиляции. [Справочник javac](https://docs.oracle.com/en/java/javase/21/docs/specs/man/javac.html#examples-of-using-xlint-keys) · [Обобщённые типы в Java](https://stackoverflow.com/questions/2770321)

## Spring Boot и Spring MVC

Проверены запуск Spring Boot и обработка запросов Spring MVC на зависимостях версии Boot 4.2.0. Подтверждено сценариев запуска — 7, сценариев MVC — 14. Для MVC MockMvc передаёт запрос настоящему DispatcherServlet. После изменения запроса или обработчика проверка требует успешного ответа.

Справочник содержит 1064 настроек с типом из JAR и ссылкой на соответствующее поле в руководстве Spring. Для 410 полей отдельный прогон подтвердил ошибку привязки и пояснение Sreda. Для каждого проверенного поля JVM загружает настоящий класс @ConfigurationProperties, читает ошибочный файл, затем читает исправленный и проверяет значение через свойство компонента. Проверки одного поля в разных профилях и форматах не увеличивают счётчик. Подсказки по конфигурации относятся к модулю Spring Boot, который интерпретирует настройку.

Для 290 из этих настроек проверена подстановка значения по умолчанию из официальных метаданных. Проверка применяет правку Sreda к тексту файла и сравнивает результат с вариантом, значение которого было прочитано в работающем контексте Spring. Эти исправления входят в число подтверждённых полей. Общая ошибка привязки уже учтена в проверках отдельных полей. Если журнал показывает другую версию Spring Boot, IDE оставляет исходное пояснение инструмента.

В приложении изменение настроек может дополнительно зависеть от активного профиля и набора библиотек. Переход к исходному файлу проверяется на сообщениях, в которых Spring указывает Origin. [Механизм анализа сбоев запуска](https://docs.spring.io/spring-boot/reference/features/spring-application.html) · [Официальный справочник настроек](https://docs.spring.io/spring-boot/appendix/application-properties/index.html) · [Маршруты Spring MVC](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-requestmapping.html)

## Проверки C и C++

| Вид проверки | C | C++ |
|---|---:|---:|
| Предупреждения Clang с пояснением при сборке | 34 | 42 |
| Правила clang-tidy на примерах LLVM | 8 | 129 |
| Проверена конкретная правка clangd через Alt+Enter на уровне протокола | 24 | 57 |

Каждая пара предупреждений проходит сборку с повышением предупреждения до ошибки, затем повторный запуск компилятора после исправления. Отдельный прогон проверяет код и справку при редактировании. Проверки clang-tidy явно включаются в тестовом проекте. Пары засчитываются при получении предупреждения в редакторе и успешной компиляции исправленного файла.

При включённых -Wall и -Wextra дополнительный ключ потребовался для 7 предупреждений на C и 7 на C++. У clang-tidy проверено 450 сочетаний языка и правила. Для 313 из них подтвердить пару на выбранных примерах не удалось. Причины указаны в clang-tidy.json.

Для собственных исправлений clangd прогон использует исходные тесты Clang. Из исправного варианта возвращается одна группа исходных правок. Редактор должен показать конкретное исправление, вернуть его через textDocument/codeAction и снять диагностику после применения. Исправленный текст проверяет компилятор. Одна ошибка в нескольких файлах, режимах или путях IDE засчитывается один раз в пределах строки. [Тесты LLVM](https://github.com/llvm/llvm-project/tree/5b10d2d74929eae78912771222c9855af97496f4/clang/test/FixIt) · [Протокол исправлений clangd](https://clangd.llvm.org/extensions#inline-fixes-for-diagnostics)

Обработано файлов LLVM — 150. Для 34 файлов компилятор принял исправленный пример целиком или самостоятельную часть исходника. По каждому файлу результат доступен в clang-fixits.json.

## Проверка ShellCheck в редакторе

На примерах из wiki командная строка дала 25 кандидатов. Через Bash Language Server подтверждено 25, из них 5 с включёнными дополнительными проверками. В 25 случаях сервер вернул текстовую правку и повторный анализ подтвердил её действие. Для примеров с несколькими вхождениями правка применялась к каждому по очереди.

В строку Bash входят только подтверждённые редактором примеры с интерпретатором Bash. Коды с одним источником объединяются перед подсчётом. [Официальный справочник ShellCheck](https://www.shellcheck.net/wiki/)

## Полнота проверки Jenkins

В закреплённой версии плагина обнаружено 114 идентификаторов в группах Parser, ModelParser и ModelValidatorImpl. В Sreda на парах файлов подтверждено 26. На 45 исходных примерах ValidatorTest воспроизведено хотя бы одно ожидаемое сообщение. Полные и частичные расхождения по примерам перечислены в missedFixtures файла jenkins.json.

Анализатор проверяет структуру завершённого декларативного блока pipeline верхнего уровня. Он пропускает блоки, которые используемая грамматика Groovy не разобрала, и оставляет содержимое script и пользовательских шагов плагинам Jenkins. Внешний контроллер не используется. [Тесты Jenkins](https://github.com/jenkinsci/pipeline-model-definition-plugin/blob/6e7193cec599b402ee79ee9afc5b8a417eb43967/pipeline-model-definition/src/test/java/org/jenkinsci/plugins/pipeline/modeldefinition/ValidatorTest.java)

## Ошибки в конфигурации clang-format

Для clang-format 23.1.6 проверены ограничения 184 именованных параметров. Каждая проверка воспроизводит отказ установленного форматтера, переход к параметру и успешное повторное форматирование после исправления. Для 148 скалярных значений использовано исправление редактора. Результаты форматирования этих примеров проверены компилятором C++. [Параметры LLVM](https://clang.llvm.org/docs/ClangFormatStyleOptions.html)

Опечатки в именах параметров дают один общий случай unknown-key. Нарушения одного и того же ограничения на разных входных значениях повторно не учитываются. При несовпадении версий помогает проверить, когда в LLVM появился параметр. [Разбор на Stack Overflow](https://stackoverflow.com/questions/66426477)

## Форматирование открытого документа

Прогон передаёт несохранённый текст в функцию форматирования Sreda, сравнивает весь результат с ожидаемым и форматирует его второй раз. Количество ниже показывает воспроизведённые преобразования. В порог диагностик входят только замечания, которые IDE умеет объяснить.

| Форматтер | Проверено преобразований | Расхождения с ожидаемым результатом |
|---|---:|---:|
| [gofmt](https://pkg.go.dev/cmd/gofmt) | 4 | 0 |
| [Ruff](https://docs.astral.sh/ruff/formatter/) | 5 | 0 |
| [StyLua](https://github.com/JohnnyMorganz/StyLua) | 4 | 0 |
| [clang-format](https://clang.llvm.org/docs/ClangFormatStyleOptions.html) | 5 | 0 |

## Повторение проверки

Для проверки исправлений в интерфейсе укажите в переменной окружения SREDA_PACKAGED_EXE абсолютный путь к собранному исполняемому файлу Sreda. В Windows файл этой версии находится в release-0.4.26/win-unpacked/Sreda.exe. Интерфейсные тесты сохраняют подтверждения отдельно от прогонов компилятора и компоновщика.

В корне проекта с установленными инструментами выполните команды ниже. Прогоны сохраняют проверенные случаи и пропуски в каталоге .sreda/diagnostic-audit. Последняя команда возвращает код 1, пока общий прирост от базы 0.4.18 меньше 3 500 различных подтверждённых причин.

```sh
node --import tsx scripts/diagnostics/check-editors.ts
node --import tsx scripts/diagnostics/check-clang-warnings.ts
node --import tsx scripts/diagnostics/check-clang-tidy.ts
node --import tsx scripts/diagnostics/check-clang-fixits.ts
node --import tsx scripts/diagnostics/check-jenkins.ts
node --import tsx scripts/diagnostics/check-builds.ts
node --import tsx scripts/diagnostics/check-spring.ts
node --import tsx scripts/diagnostics/check-junit.ts
node --import tsx scripts/diagnostics/check-junit-engine.ts
node --import tsx scripts/diagnostics/check-spring-properties.ts
node --import tsx scripts/diagnostics/check-javac.ts
node --import tsx scripts/diagnostics/check-java-semantics.ts
node --import tsx scripts/diagnostics/check-formatters.ts
node --import tsx scripts/diagnostics/check-gofmt.ts
node --import tsx scripts/diagnostics/check-stylua.ts
node --import tsx scripts/diagnostics/check-clang-format-options.ts
node --import tsx scripts/diagnostics/check-cpp-classes.ts
node --import tsx scripts/diagnostics/check-cpp-templates.ts
node --import tsx scripts/diagnostics/check-c-flow.ts
node --import tsx scripts/diagnostics/check-c-array.ts
python scripts/diagnostics/check-ansible-specs.py <ansible_core-2.20.0-py3-none-any.whl>
pnpm exec playwright test ansible.spec.ts go-navigation.spec.ts
pnpm exec playwright test c-flow.spec.ts
pnpm exec playwright test c-array.spec.ts
pnpm exec playwright test cpp-templates.spec.ts
node --import tsx scripts/diagnostics/check-preprocessor.ts
node --import tsx scripts/diagnostics/check-cmake-configure.ts
pnpm exec playwright test cmake-configure.spec.ts
pnpm exec playwright test preprocessor.spec.ts
node --import tsx scripts/diagnostics/check-link-projects.ts
pnpm exec playwright test link-projects.spec.ts
pnpm exec playwright test cpp-classes.spec.ts
node --import tsx scripts/diagnostics/check-roslyn.ts
node --import tsx scripts/diagnostics/check-dotnet-analyzers.ts
node --import tsx scripts/diagnostics/check-manifests.ts
node --import tsx scripts/diagnostics/check-configs.ts
node --import tsx scripts/diagnostics/check-configs.ts --required
node --import tsx scripts/diagnostics/check-config-enums.ts
node --import tsx scripts/diagnostics/check-cmake-policies.ts
node --import tsx scripts/diagnostics/check-aspnet-routing.ts
node --import tsx scripts/diagnostics/check-aspnet-analyzers.ts
node --import tsx scripts/diagnostics/check-maven-model.ts
node --import tsx scripts/diagnostics/check-dotnet-projects.ts
node --import tsx scripts/diagnostics/check-pip.ts
node --import tsx scripts/diagnostics/check-go-modules.ts
node --import tsx scripts/diagnostics/check-ruff.ts
node --import tsx scripts/diagnostics/check-pyright.ts
node --import tsx scripts/diagnostics/check-pyright-projects.ts
node --import tsx scripts/diagnostics/check-ruff-editor.ts
node --import tsx scripts/diagnostics/check-ruff-editor.ts --defaults
node --import tsx scripts/diagnostics/check-shellcheck.ts
node --import tsx scripts/diagnostics/check-shell-syntax.ts
pnpm exec playwright test shell-syntax.spec.ts
node scripts/diagnostics/shell-syntax-evidence.mjs
node --import tsx scripts/diagnostics/check-ninja.ts
pnpm exec playwright test ninja.spec.ts
node scripts/diagnostics/ninja-evidence.mjs
node --import tsx scripts/diagnostics/check-pydantic.ts
node --import tsx scripts/diagnostics/check-pydantic-models.ts
node --import tsx scripts/diagnostics/check-uvicorn.ts
node --import tsx scripts/diagnostics/check-fastapi.ts
node scripts/diagnostics/audit.mjs --write-report --check
```

Происхождение справочников и редакции источников указаны в [атрибуции](../resources/diagnostics/NOTICE.md). Ссылки на источники схем приведены в [описании снимков](../resources/schemas/NOTICE.md).
