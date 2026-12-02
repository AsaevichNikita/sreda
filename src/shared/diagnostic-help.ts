import { documentLanguage } from "./languages";
import {kustomizeHelp,kustomizeUrls,kustomizeManual} from "./kustomize-help";
import {prometheusRuleHelp,prometheusRuleUrls} from "./prometheus-rule-help";
import {promConfigHelp,promConfigUrls} from "./prometheus-config-help";
import {hadolintHelp,hadolintUrls} from "./hadolint-help";
import {gitLabPipelineHelp,gitLabPipelineUrls} from "./gitlab-pipeline-help";
import {promTestHelp,testDocs} from "./prometheus-test-help";
import {operatorHelp,operatorDocs,extraRuleHelp,ruleFeatureDocs} from "./prometheus-operator-help";
import {monitorHelp,monitorDocs,discoveryDocs} from "./prometheus-monitor-help";
import {workflowHelp,workflowUrls} from "./actions-workflow-help";
import {helmHelp,helmUrls} from "./helm-chart-help";
import type { DiagnosticLocation } from "./types";
import { linkerHelp, linkerRules } from "./linker-diagnostics";
import { composeServiceHelp, composeServiceUrls } from "./compose-service-help";
import { workloadHelp, workloadUrls } from "./kubernetes-workload-help";
import { presetHelp,presetUrls } from "./cmake-preset-help";
import { junitRules } from "./junit-diagnostics";
import { uvicornRules } from "./uvicorn-diagnostics";
import { fastapiRules } from "./fastapi-diagnostics";
import { goSyntaxRule } from "./go-syntax";
import { luaManual, styluaManual, styluaRules } from "./stylua-syntax";
import { dotnetProjectAdvice, duplicateItemsDiscussion } from "./dotnet-project-help";
import { nugetAdvice, nugetSourceDiscussion } from "./nuget-help";
import { pipRules, pipBuildRules, pipConflictDiscussion } from "./pip-help";
import { goModuleRules, goReplaceDiscussion } from "./go-module-help";
import { javaSemanticHelp } from "./java-semantic-help";
import { cmakePolicyAdvice } from "./cmake-policies";
import { cmakeConfigureHelp, configureDocumentation } from "./cmake-configure";
import { makeHelp, makeDocumentation, makeTabDiscussion } from "./make-diagnostics";
import { ninjaHelp, ninjaManual, ninjaEscapeDiscussion } from "./ninja-diagnostics";
import { shellSyntaxHelp } from "./shell-syntax";
import { shellPortabilityHelp } from "./shell-portability";
import { aspnetAdvice } from "./aspnet-analyzer-help";
import { mavenModelRules } from "./maven-model";
import { ruffAdviceRu, ruffFormatDiscussion } from "./ruff-help";
import {pydanticAdvice,discriminatorDiscussion} from "./pydantic-help";
import {analyzerAdviceRu, emptyArrayDiscussion} from "./dotnet-analyzer-help";
import { javacWarnings, javacLintManual, rawTypesDiscussion } from "./javac-warnings";
import { infrastructureProfile } from "./infrastructure";
import { errorMessage } from "./error-message";
import {cppRuntimeHelp,cppRuntimeUrls} from "./cpp-runtime";
import { javaPrintStatement } from "./java-statements";
import { dockerfileAdvice } from "./dockerfile-diagnostics";
import { jenkinsSource, jenkinsRules, jenkinsDiscussion } from "./jenkins-rules";
import {logstashDocumentation,logstashHelp,logstashSource} from "./logstash-rules";
import {lokiHelp, lokiManual, lokiSource, lokiUrls} from "./loki-help";
import {alloyHelp, alloySource, alloyUrls} from "./alloy-help";
import { clangFixTitle, cppWarnings, cppWarningDiscussions } from "./cpp-warnings";
import { springBootRules, springMvcRules } from "./spring-diagnostics";

export interface HelpContext {
  documentLanguage?: string;
  message: string;
  path?: string;
  source?: string;
  code?: string | number;
  content?: string;
  line?: number;
  reportedSourceLine?: string;
  reference?: DiagnosticReference;
  sourceDocumentation?: string;
  relatedNotes?: string[];
  relatedLocations?: DiagnosticLocation[];
  nativeFixes?: string[];
  nativeAdvice?: { explanation: string; action: string };
}
export interface DiagnosticReference {
  provider: string;
  code: string;
  summary: string;
  reason?: string;
  action?: string;
  url: string;
  fieldType?: { name: string; types: string[] };
  requiredField?: string;
  enumField?: { name: string; values: (string | number | boolean | null)[] };
  propertyType?: string;
  propertyDefault?: string;
  providerVersion?: string;
  formatOption?: { kind: string; values?: string[]; example?: string };
}
export interface DiagnosticHelp {
  id: string;
  title: string;
  explanation: string;
  action: string;
  documentation?: string;
  discussion?: string;
  sourceExcerpt?: string;
  matched: boolean;
}
const docs: Record<string, string> = {
  "clang-format": "https://clang.llvm.org/docs/ClangFormatStyleOptions.html",
  cpp: "https://clang.llvm.org/docs/DiagnosticsReference.html",
  c: "https://clang.llvm.org/docs/DiagnosticsReference.html",
  python: "https://docs.python.org/3/tutorial/errors.html",
  java: "https://docs.oracle.com/javase/specs/jls/se21/html/index.html",
  csharp:
    "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/",
  go: "https://go.dev/ref/spec",
  lua: "https://www.lua.org/manual/5.4/manual.html",
  yaml: "https://json-schema.org/understanding-json-schema/reference/type",
  kubernetes: "https://kubernetes.io/docs/concepts/configuration/overview/",
  compose: "https://docs.docker.com/reference/compose-file/services/",
  dockerfile: "https://docs.docker.com/reference/dockerfile/",
  helm: "https://helm.sh/docs/chart_template_guide/debugging/",
  chart: "https://helm.sh/docs/topics/charts/",
  helmfile: "https://helmfile.readthedocs.io/en/latest/configuration/",
  "ansible-playbook":
    "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_error_handling.html",
  "ansible-tasks":
    "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_error_handling.html",
  "github-workflow":
    "https://docs.github.com/en/actions/reference/workflow-syntax-for-github-actions",
  "gitlab-ci": "https://docs.gitlab.com/ci/yaml/",
  jenkins: "https://www.jenkins.io/doc/book/pipeline/syntax/",
  prometheus:
    "https://prometheus.io/docs/prometheus/latest/configuration/configuration/",
  "prometheus-rules":
    "https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/",
  "prometheus-tests":testDocs,
  "prometheus-operator":operatorDocs,
  "prometheus-monitors":monitorDocs,
  alertmanager: "https://prometheus.io/docs/alerting/latest/configuration/",
  "grafana-datasources":
    "https://grafana.com/docs/grafana/latest/administration/provisioning/",
  "grafana-dashboards":
    "https://grafana.com/docs/grafana/latest/administration/provisioning/",
  loki: lokiManual,
  elasticsearch:
    "https://www.elastic.co/docs/deploy-manage/deploy/self-managed/configure-elasticsearch",
  kibana:
    "https://www.elastic.co/docs/deploy-manage/deploy/self-managed/configure-kibana",
  logstash:
    "https://www.elastic.co/docs/reference/logstash/configuration-file-structure",
  "argocd-application":
    "https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/",
  "argocd-applicationset":
    "https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Template/",
  "argocd-project":
    "https://argo-cd.readthedocs.io/en/stable/user-guide/projects/",
  "logstash-settings":
    "https://www.elastic.co/docs/reference/logstash/logstash-settings-file",
  "logstash-pipelines":
    "https://www.elastic.co/docs/reference/logstash/multiple-pipelines",
  bash: "https://www.gnu.org/software/bash/manual/bash.html",
  shell: "https://www.gnu.org/software/bash/manual/bash.html",
  maven:
    "https://maven.apache.org/guides/introduction/introduction-to-dependency-mechanism.html",
  gradle: "https://docs.gradle.org/current/userguide/troubleshooting.html",
  "Spring Boot":
    "https://docs.spring.io/spring-boot/reference/features/spring-application.html#features.spring-application.startup-failure",
  cmake: "https://cmake.org/cmake/help/latest/manual/cmake.1.html",
  make: "https://www.gnu.org/software/make/manual/make.html",
  dotnet: "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-build",
};
type Text = [title: string, explanation: string, action: string];
interface Rule {
  id: string;
  pattern: RegExp;
  languages?: string[];
  ru: Text;
  en: Text;
  url?: string;
}
const rules: Rule[] = [
  {
    id: "cmake-package-config",
    pattern:
      /could not find a package configuration file provided by|did not find one.*package configuration|By not providing "Find[^"]+\.cmake"/is,
    ru: [
      "CMake не нашёл конфигурацию пакета",
      "find_package не нашёл описание запрошенной библиотеки в доступных каталогах для этой конфигурации.",
      "Проверьте имя, версию и наличие пакета разработки. Для Config-пакета задайте <PackageName>_DIR как каталог его Config.cmake или добавьте префикс установки в CMAKE_PREFIX_PATH.",
    ],
    en: [
      "CMake could not find the package configuration",
      "find_package did not locate a suitable package description on its search path.",
      "Check the package name, version and development files. For a config package, point <PackageName>_DIR to its Config.cmake directory or add the installation prefix to CMAKE_PREFIX_PATH.",
    ],
    url: "https://cmake.org/cmake/help/latest/command/find_package.html",
  },
  {
    id: "cmake-link-target",
    pattern:
      /Cannot specify link libraries for target .+ which is not built by this project/is,
    ru: [
      "Цель ещё не объявлена в CMake",
      "Первый аргумент target_link_libraries должен называть уже созданную цель.",
      "Проверьте имя и порядок add_executable, add_library и add_subdirectory. После объявления цели укажите её зависимости через target_link_libraries.",
    ],
    en: [
      "The link target has not been declared",
      "The first argument to target_link_libraries must name an existing target.",
      "Check the target name and the order of add_executable, add_library and add_subdirectory before attaching dependencies.",
    ],
    url: "https://cmake.org/cmake/help/latest/command/target_link_libraries.html",
  },
  {
    id: "cmake-sources",
    pattern: /No SOURCES given to target|Cannot find source file:/,
    ru: [
      "CMake не нашёл исходники цели",
      "При генерации сборки у цели отсутствует исходный файл либо список исходников пуст.",
      "Проверьте пути относительно CMakeLists.txt, в котором объявлена цель, и содержимое переменных. Для генерируемого файла проверьте OUTPUT команды и его путь.",
    ],
    en: [
      "CMake could not locate the target's sources",
      "At generation time the target has a missing source file or an empty source list.",
      "Check paths relative to the defining CMakeLists.txt and inspect variables that expand to source lists. Verify the OUTPUT path for generated files.",
    ],
    url: "https://cmake.org/cmake/help/latest/command/add_executable.html",
  },
  {
    id: "cmake-command",
    pattern: /Unknown CMake command "/,
    ru: [
      "Команда CMake недоступна",
      "В момент вызова такого имени среди команд, функций и макросов нет.",
      "Проверьте написание и версию CMake. Если команда объявлена в модуле проекта, подключите его через include до первого вызова.",
    ],
    en: [
      "CMake does not know this command",
      "No available command, function or macro has this name at the point of the call.",
      "Check spelling and the CMake version. Include the module that defines a project-specific command before invoking it.",
    ],
    url: "https://cmake.org/cmake/help/latest/command/include.html",
  },
  {
    id: "go-nil-map",
    pattern: /panic: assignment to entry in nil map\b/,
    ru: [
      "Запись в неинициализированную map",
      "Объявленная без начального значения map равна nil. Чтение разрешено, запись по ключу вызывает панику.",
      "Создайте map через make(map[K]V) или литерал перед первой записью. Для вложенной map проверьте также значение по внешнему ключу.",
    ],
    en: [
      "Writing to a nil map",
      "A map without an initial value is nil. Looking up a key succeeds, but assigning to a key panics.",
      "Initialize the map with make(map[K]V) or a map literal before the first write. For nested maps, also initialize the value at the outer key.",
    ],
    url: "https://go.dev/blog/maps",
  },
  {
    id: "cxx-copy-unique-ptr",
    languages: ["cpp"],
    pattern: /(?=.*\bunique_ptr\b)(?=.*\bdeleted\b)(?=.*\bcopy\b)/i,
    ru: [
      "Попытка скопировать std::unique_ptr",
      "У объекта с единоличным владением удалён конструктор копирования. Передача указателя по значению тоже может потребовать копию.",
      "Если получатель принимает владение, передайте std::move(ptr) и учтите, что исходный указатель станет пустым. Для чтения объекта передайте ссылку на него.",
    ],
    en: [
      "Copying a std::unique_ptr",
      "A unique owner has a deleted copy constructor. Passing the pointer by value can request a copy.",
      "Use std::move(ptr) only when transferring ownership and account for the moved-from pointer. For read-only access, pass a reference to the object.",
    ],
    url: "https://eel.is/c++draft/unique.ptr.single",
  },
  {
    id: "make-missing-separator",
    pattern: /\*\*\* missing separator\b/i,
    ru: [
      "Make не распознал строку правила",
      "Такое сообщение часто появляется, когда команда рецепта начинается с пробелов. Стандартный префикс команды в GNU Make — табуляция.",
      "Если это команда, проверьте первый символ и настройку .RECIPEPREFIX. Если это строка цели, проверьте двоеточие перед списком зависимостей.",
    ],
    en: [
      "Make could not parse a rule line",
      "A common cause is indentation with spaces before a recipe command. GNU Make uses a tab by default.",
      "Check the leading character and .RECIPEPREFIX for recipe commands. For a target declaration, check the colon before its prerequisites.",
    ],
    url: "https://www.gnu.org/software/make/manual/html_node/Error-Messages.html",
  },
  {
    id: "uvicorn-import",
    pattern: /Error loading ASGI app\.\s*Could not import module/i,
    ru: [
      "Uvicorn не смог импортировать модуль приложения",
      "При запуске Uvicorn ищет модуль в окружении Python с учётом рабочего каталога.",
      "В записи package.module:app слева укажите импортируемый модуль, справа — имя объекта приложения. Проверьте импорт в том же окружении и каталоге. Если исходники лежат в src, укажите --app-dir src либо полный путь пакета.",
    ],
    en: [
      "Uvicorn could not import the app module",
      "Python resolves the module using the server's environment and import path.",
      "Check the module and object on either side of the colon in package.module:app. Test the import from the same working directory and interpreter. For a src layout, set --app-dir src or use the package-qualified name.",
    ],
    url: "https://uvicorn.dev/settings/#application",
  },
  {
    id: "spring-bean-ambiguous",
    pattern:
      /\borg\.springframework\.beans\.factory\.NoUniqueBeanDefinitionException\b/,
    ru: [
      "Spring нашёл несколько подходящих бинов",
      "Для одной точки внедрения Spring нашёл несколько кандидатов указанного типа.",
      "Сверьте имена кандидатов в сообщении. Если нужен конкретный бин, укажите @Qualifier у параметра внедрения. Если один бин должен выбираться по умолчанию для этого типа, пометьте его @Primary.",
    ],
    en: [
      "Multiple Spring beans match the injection point",
      "Spring found several candidates where a single bean of this type is required.",
      "Inspect the candidates named in the message. Select one with @Qualifier at the injection point, or use @Primary on the intended default bean.",
    ],
    url: "https://docs.spring.io/spring-framework/reference/core/beans/annotation-config/autowired-qualifiers.html",
  },
  {
    id: "aspnet-route-ambiguous",
    pattern:
      /\bMicrosoft\.AspNetCore\.Routing\.Matching\.AmbiguousMatchException\b/,
    ru: [
      "Запрос подходит нескольким маршрутам ASP.NET Core",
      "Маршрутизатор нашёл несколько конечных точек с одинаковым приоритетом для этого запроса.",
      "Сопоставьте HTTP-методы и шаблоны перечисленных маршрутов. Задайте различные пути либо подходящие ограничения параметров, например {id:int}, если параметр действительно целочисленный.",
    ],
    en: [
      "Multiple ASP.NET Core endpoints match",
      "The router found equally eligible endpoints for this request.",
      "Compare the listed endpoints' HTTP methods and route templates. Distinguish the paths or apply an appropriate parameter constraint such as {id:int} for an integer identifier.",
    ],
    url: "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing",
  },
  {
    id: "go-http-header",
    pattern:
      /\bhttp: (?:superfluous response\.WriteHeader call|multiple response\.WriteHeader calls)/,
    ru: [
      "Заголовок HTTP-ответа уже отправлен",
      "Первый вызов Write может неявно отправить статус 200. Повторная попытка задать окончательный статус вызывает это предупреждение.",
      "Установите заголовки и окончательный статус до записи тела. Проверьте выход из обработчика после http.Error или Redirect и использование ResponseWriter после возврата из обработчика.",
    ],
    en: [
      "The final HTTP status was already sent",
      "Writing the response body can implicitly send status 200. A later attempt to set a final status produces this warning.",
      "Set headers and status before writing the body. Check for a missing return after http.Error or Redirect and avoid writing after the handler returns.",
    ],
    url: "https://pkg.go.dev/net/http#ResponseWriter",
  },
  {
    id: "python-unbound-local",
    languages: ["python"],
    pattern: /UnboundLocalError|reportUnboundVariable/,
    ru: [
      "Локальная переменная ещё не получила значение",
      "Присваивание внутри функции обычно делает имя локальным во всей функции. Чтение этого имени до присваивания вызывает ошибку.",
      "Проверьте пути до чтения. Передайте исходное значение аргументом либо присвойте его на каждой ветке. Для намеренного изменения переменной внешней функции используется nonlocal, для переменной модуля — global.",
    ],
    en: [
      "Local variable read before assignment",
      "Assignment usually makes the name local throughout the function, including code before the assignment.",
      "Pass the initial value as a parameter or assign it on every path. Use nonlocal or global only if modifying that particular outer binding is intended.",
    ],
    url: "https://docs.python.org/3/faq/programming.html#why-am-i-getting-an-unboundlocalerror-when-the-variable-has-a-value",
  },
  {
    id: "dotnet-null-reference",
    pattern: /\b(?:System\.)?NullReferenceException\b/,
    ru: [
      "Обращение к объекту со значением null",
      "Один из объектов в выражении равен null в момент обращения к его члену.",
      "Остановитесь на строке исключения, проверьте каждый объект в цепочке и проследите, откуда пришло значение. Если отсутствие допустимо, обработайте этот случай отдельно.",
    ],
    en: [
      "Dereferencing a null object",
      "A receiver in this expression is null at the point of member access.",
      "Break on the exception and inspect each receiver. Trace the null back to its source or handle an allowed missing value explicitly.",
    ],
    url: "https://learn.microsoft.com/en-us/dotnet/api/system.nullreferenceexception",
  },
  {
    id: "java-outside-method",
    languages: ["java"],
    pattern: /SREDA_JAVA_OUTSIDE_METHOD/,
    ru: [
      "Инструкция находится вне метода",
      "Внутри класса Java нельзя размещать отдельный вызов println между методами.",
      "Поместите вызов в main или другой метод. Alt+Enter может перенести его в начало main, чтобы выполнить при запуске.",
    ],
    en: [
      "Statement outside a method",
      "A standalone println call cannot appear between Java methods.",
      "Move it into main or another method. Alt+Enter can move it to the beginning of main.",
    ],
    url: "https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.1.7",
  },
  {
    id: "unreachable",
    languages: ["java"],
    pattern: /Unreachable code|unreachable statement/i,
    ru: [
      "Недостижимый код",
      "До этой инструкции выполнение не дойдёт, например из-за return или throw перед ней.",
      "Выберите, нужно ли выполнить эту строку до выхода из метода или удалить её.",
    ],
    en: [
      "Unreachable code",
      "Execution cannot reach this statement, for example because of an earlier return or throw.",
      "Move the operation before the exit if it is needed, or remove it.",
    ],
    url: "https://docs.oracle.com/javase/specs/jls/se21/html/jls-14.html#jls-14.22",
  },
  {
    id: "python-import",
    languages: ["python"],
    pattern:
      /No module named|Import.*could not be resolved|reportMissingImports|ModuleNotFoundError/,
    ru: [
      "Python не нашёл модуль",
      "Модуль недоступен выбранному интерпретатору; установка в другом окружении не помогает этому проекту.",
      "Проверьте имя импорта и .venv. Установите нужный пакет в окружение проекта; имя пакета PyPI может отличаться от импорта.",
    ],
    en: [
      "Python cannot find a module",
      "The selected interpreter cannot access this module.",
      "Check its spelling and the project's virtual environment. The PyPI package name may differ from the import.",
    ],
    url: "https://docs.python.org/3/library/exceptions.html#ModuleNotFoundError",
  },
  {
    id: "python-indent",
    languages: ["python"],
    pattern:
      /IndentationError|TabError|unexpected indent|expected an indented block|unindent/,
    ru: [
      "Неверный отступ",
      "В Python отступы определяют границы блоков.",
      "Проверьте отступ после if, for, def и других блоков. Не смешивайте табуляцию с пробелами.",
    ],
    en: [
      "Invalid indentation",
      "Indentation defines Python blocks.",
      "Check block indentation and avoid mixing tabs and spaces.",
    ],
  },
  {
    id: "python-colon",
    languages: ["python"],
    pattern: /Expected ["']:["']|expected ':'/,
    ru: [
      "Пропущено двоеточие",
      "Заголовок блока Python должен завершаться двоеточием.",
      "Проверьте конец строки if, for, def или другого блока. Alt+Enter может предложить вставку ':' .",
    ],
    en: [
      "Missing colon",
      "A Python block header must end with a colon.",
      "Check the end of the block header. Alt+Enter may offer to insert ':'.",
    ],
  },
  {
    id: "python-name",
    languages: ["python"],
    pattern: /NameError|is not defined|reportUndefinedVariable/,
    ru: [
      "Имя не определено",
      "В этой области видимости нет переменной или функции с таким именем.",
      "Проверьте опечатку, импорт и выполнение присваивания до обращения к имени.",
    ],
    en: [
      "Name is not defined",
      "No variable or function with this name is available here.",
      "Check spelling, imports and whether assignment happens before use.",
    ],
  },
  {
    id: "python-value",
    languages: ["python"],
    pattern: /ValueError/,
    ru: [
      "Недопустимое значение",
      "Функция получила значение подходящего типа, которое она не может обработать.",
      "Проверьте входные данные и аргументы вызова, указанного в traceback.",
    ],
    en: [
      "Invalid value",
      "The argument has an acceptable type but an unsupported value.",
      "Check inputs and the call identified in the traceback.",
    ],
  },
  {
    id: "python-index",
    languages: ["python"],
    pattern: /IndexError|KeyError/,
    ru: [
      "Элемент не найден",
      "Индекс выходит за границы последовательности или ключ отсутствует в словаре.",
      "Проверьте длину, границы индекса и наличие ключа; пустой контейнер требует отдельной обработки.",
    ],
    en: [
      "Item not found",
      "An index is out of bounds or a dictionary key is missing.",
      "Check bounds and key existence, including empty collections.",
    ],
  },
  {
    id: "go-import",
    languages: ["go"],
    pattern: /imported and not used|UnusedImport/,
    ru: [
      "Неиспользуемый импорт",
      "Go не допускает обычные импорты, которые не используются в файле.",
      "Используйте пакет или удалите импорт через Alt+Enter. Импорт '_' нужен только для намеренных побочных эффектов.",
    ],
    en: [
      "Unused import",
      "Go rejects ordinary imports that are not used in this file.",
      "Use the package or remove the import through Alt+Enter. Blank imports are for intentional side effects.",
    ],
    url: "https://go.dev/ref/spec#Import_declarations",
  },
  {
    id: "go-unused",
    languages: ["go"],
    pattern: /declared and not used|UnusedVar/,
    ru: [
      "Переменная не используется",
      "Локальная переменная объявлена, но её значение не читается.",
      "Используйте результат или удалите лишнее объявление. Проверьте, не пропущено нужное действие.",
    ],
    en: [
      "Unused variable",
      "A local variable is declared but never read.",
      "Use the result or remove the unnecessary declaration.",
    ],
  },
  {
    id: "go-module",
    languages: ["go"],
    pattern:
      /no required module provides package|go.mod file not found|cannot find module/,
    ru: [
      "Не найдена зависимость Go",
      "Пакет не входит в доступные зависимости модуля или открыт неверный каталог.",
      "Проверьте go.mod и путь импорта. Для внешней библиотеки добавьте зависимость; для существующего модуля откройте его корневую папку.",
    ],
    en: [
      "Go dependency not found",
      "The package is unavailable to the current module, or the wrong folder is open.",
      "Check go.mod and the import path, then add the dependency or open the module root.",
    ],
    url: "https://go.dev/ref/mod",
  },
  {
    id: "csharp-import",
    languages: ["csharp"],
    pattern:
      /CS0246|CS0234|type or namespace name .* could not be found|does not exist in the namespace/,
    ru: [
      "Не найден тип или пространство имён",
      "Не хватает using, ссылки на проект/пакет либо имя написано неверно.",
      "Проверьте Alt+Enter для добавления using. Если сборка не содержит тип, добавьте соответствующий NuGet-пакет или ProjectReference.",
    ],
    en: [
      "Type or namespace not found",
      "A using directive, project/package reference, or correct spelling is missing.",
      "Try Alt+Enter for a using directive; otherwise add the correct NuGet package or project reference.",
    ],
  },
  {
    id: "java-symbol",
    languages: ["java"],
    pattern:
      /cannot find symbol|cannot be resolved to a type|cannot be resolved|package .* does not exist/,
    ru: [
      "Java не нашла имя или тип",
      "Имя недоступно в текущем классе: возможны опечатка, отсутствующий import или зависимость.",
      "Проверьте import и пакет класса. Для библиотеки добавьте зависимость в pom.xml/build.gradle и обновите сборку.",
    ],
    en: [
      "Java cannot resolve a name or type",
      "The name is unavailable due to spelling, an import, or a dependency.",
      "Check imports and packages; add missing libraries to the build manifest.",
    ],
    url: "https://docs.oracle.com/javase/tutorial/java/package/usepkgs.html",
  },
  {
    id: "java-public-class",
    languages: ["java"],
    pattern:
      /public.*should be declared in a file named|public type .* must be defined in its own file/,
    ru: [
      "Имя файла не совпадает с классом",
      "Публичный класс Java должен находиться в файле с тем же именем.",
      "Переименуйте файл или публичный класс, сохранив расширение .java.",
    ],
    en: [
      "Class and file names differ",
      "A public Java class must use a matching source filename.",
      "Rename the file or public class, keeping the .java extension.",
    ],
    url: "https://docs.oracle.com/javase/tutorial/java/package/createpkgs.html",
  },
  {
    id: "java-version",
    pattern:
      /UnsupportedClassVersionError|invalid target release|release version .* not supported|Unsupported class file major version/,
    ru: [
      "Несовместимая версия Java",
      "JDK сборки или запуска не поддерживает выбранную версию байткода.",
      "Согласуйте версию JDK с release/toolchain в Maven или Gradle. Запускайте программу на совместимой Java.",
    ],
    en: [
      "Incompatible Java version",
      "The compiler or runtime does not support the selected bytecode version.",
      "Align the JDK with the Maven release or Gradle toolchain and use a compatible runtime.",
    ],
    url: "https://docs.oracle.com/en/java/javase/21/docs/specs/man/javac.html",
  },
  {
    id: "lua-symbol",
    languages: ["lua"],
    pattern: /!=|Lua should use.*~=/,
    ru: [
      "Неверный оператор Lua",
      "В Lua оператор неравенства записывается как ~=.",
      "Замените != на ~=; проверьте предложение Alt+Enter.",
    ],
    en: [
      "Invalid Lua operator",
      "Lua uses ~= for inequality.",
      "Replace != with ~=; check Alt+Enter.",
    ],
  },
  {
    id: "lua-nil",
    languages: ["lua"],
    pattern: /attempt to (index|call|perform arithmetic).*nil|undefined-global/,
    ru: [
      "Значение отсутствует (nil)",
      "Переменная, поле или функция не получила ожидаемого значения.",
      "Проверьте объявление, require, имя поля и результат вызова до использования.",
    ],
    en: [
      "Missing value (nil)",
      "A variable, field or function did not receive the expected value.",
      "Check declarations, require, field spelling and return values before use.",
    ],
  },
  {
    id: "java-definite-assignment",
    languages: ["java"],
    pattern: /(?:local )?variable .+ (?:may|might) not have been initialized/i,
    ru: [
      "Локальная переменная может остаться без значения",
      "В месте чтения компилятор Java должен видеть присвоенное значение на каждом пути выполнения.",
      "Проверьте ветку, в которой присваивание пропускается. Присвойте там подходящее значение или завершите метод до чтения. Если начальное значение известно заранее, задайте его при объявлении переменной.",
    ],
    en: [
      "Local variable may be read before assignment",
      "Java requires definite assignment on every path that reaches this read.",
      "Check the branch that skips the assignment. Assign a suitable value there or return before reading it. If the initial value is known, set it when declaring the local variable.",
    ],
    url: "https://docs.oracle.com/javase/specs/jls/se21/html/jls-16.html",
  },
  {
    id: "uninitialized",
    pattern:
      /uninitiali[sz]ed|indeterminate value|C4700|CS0165|might not have been initialized/,
    ru: [
      "Чтение до инициализации",
      "Переменная используется до присваивания значения на всех возможных путях выполнения.",
      "Задайте начальное значение каждой переменной. В 'int a, b = 15' значение 15 получает только b.",
    ],
    en: [
      "Read before initialization",
      "A variable is read before assignment on every possible execution path.",
      "Initialize each variable. In 'int a, b = 15', only b receives 15.",
    ],
  },
  {
    id: "missing-semicolon",
    languages: ["cpp", "c", "java", "csharp"],
    pattern: /expected.*';'|';'.*expected|CS1002|insert ";"/i,
    ru: [
      "Пропущена точка с запятой",
      "Парсер ожидает завершение инструкции; ошибка иногда отмечается уже на следующей строке.",
      "Проверьте предыдущую инструкцию и скобки. Alt+Enter может предложить вставку ';'.",
    ],
    en: [
      "Missing semicolon",
      "The parser expects a statement terminator, sometimes reporting it on the following line.",
      "Check the preceding statement and brackets. Alt+Enter may insert ';'.",
    ],
  },
  {
    id: "missing-header",
    languages: ["c", "cpp"],
    pattern: /file not found|No such file|cannot open include/,
    ru: [
      "Не найден заголовок",
      "Компилятор не видит файл из #include по доступным путям поиска.",
      "Для #include в кавычках нажмите Alt+Enter на имени файла. Sreda предложит подходящие заголовки проекта и покажет новый путь. Для внешней библиотеки проверьте её установку и каталоги поиска выбранной цели.",
    ],
    en: [
      "Header not found",
      "The compiler cannot find an included file on its search paths.",
      "For a quoted #include, press Alt+Enter on the filename to see matching project headers and their replacement paths. For an external library, check its installation and the selected target’s include directories.",
    ],
    url: "https://gcc.gnu.org/onlinedocs/cpp/Search-Path.html",
  },
  {
    id: "duplicate-main",
    pattern:
      /multiple definition.*main|duplicate symbol.*main|LNK2005.*main|CS0017/,
    ru: [
      "Несколько точек входа",
      "В одну программу попало несколько функций main или подходящих методов Main.",
      "Выберите одну запускаемую цель и исключите исходники других самостоятельных программ из её сборки.",
    ],
    en: [
      "Multiple entry points",
      "One program includes multiple main/Main entry points.",
      "Select one target and exclude sources belonging to other standalone programs.",
    ],
  },
  {
    id: "linker",
    pattern:
      /undefined reference|undefined symbol|unresolved external|LNK2019|LNK2001/,
    ru: [
      "Не найдена реализация при компоновке",
      "Объявление видно, но компоновщик не нашёл подходящую реализацию функции или переменной.",
      "Добавьте нужный исходник или библиотеку в сборку; проверьте сигнатуру и условную компиляцию.",
    ],
    en: [
      "Implementation missing at link time",
      "A declaration is available, but its matching implementation cannot be linked.",
      "Add the required source or library and check signatures and conditional compilation.",
    ],
    url: "https://clang.llvm.org/docs/Toolchain.html",
  },
  {
    id: "types",
    pattern:
      /incompatible types|cannot.*convert|CS0029|CS1503|unsupported operand|operator .*not supported|Operator .*not supported|cannot use .* as .* value|TypeError/,
    ru: [
      "Несовместимые типы",
      "Операция или параметр функции не принимает переданный тип значения.",
      "Сравните фактический и ожидаемый типы в сообщении. Выполните осмысленное преобразование или исправьте источник данных; приведение само по себе не гарантирует верный результат.",
    ],
    en: [
      "Incompatible types",
      "An operation or function parameter cannot accept this value's type.",
      "Compare actual and expected types; correct the input or use an intentional conversion.",
    ],
  },
  {
    id: "null",
    pattern:
      /NullPointerException|NullReferenceException|CS8602|possibly null|possibly 'None'/,
    ru: [
      "Возможно отсутствующее значение",
      "Код обращается к объекту, который может быть null/None.",
      "Проверьте создание объекта и результат поиска; обработайте отсутствие значения до обращения к нему.",
    ],
    en: [
      "Possibly missing value",
      "Code accesses an object that may be null or None.",
      "Check initialization and lookup results; handle absence before dereferencing.",
    ],
  },
  {
    id: "yaml-duplicate",
    languages: ["yaml"],
    pattern: /duplicat|unique keys|keys must be unique/i,
    ru: [
      "Повторяющийся ключ YAML",
      "В одном отображении один и тот же ключ указан несколько раз.",
      "Объедините значения или удалите лишний ключ. Одинаковые ключи в разных объектах допустимы.",
    ],
    en: [
      "Duplicate YAML key",
      "The same key occurs more than once in one mapping.",
      "Merge the values or remove the duplicate. Keys in separate objects may share a name.",
    ],
  },
  {
    id: "yaml-type",
    languages: ["yaml"],
    pattern:
      /Incorrect type|Expected.*(?:string|integer|number|array|object|boolean)|must be (?:string|integer|array|object)|is not of.*type/i,
    ru: [
      "Тип YAML не соответствует схеме",
      "Схема ожидает другой тип значения: например число, строку, список или объект.",
      "Проверьте ожидаемый тип, кавычки и отступы.",
    ],
    en: [
      "YAML type does not match its schema",
      "The schema expects a different value type.",
      "Check the expected type, quotes and indentation.",
    ],
  },
  {
    id: "yaml-required",
    languages: ["yaml"],
    pattern: /Missing property|required propert|must have required/i,
    ru: [
      "Не хватает обязательного поля",
      "По схеме у этого объекта отсутствует необходимое поле.",
      "Добавьте указанное поле на правильном уровне отступа. Посмотрите допустимые поля через Ctrl+Space.",
    ],
    en: [
      "Required field is missing",
      "The object's schema requires an additional field.",
      "Add it at the correct indentation level; Ctrl+Space shows available fields.",
    ],
  },
  {
    id: "yaml-property",
    languages: ["yaml"],
    pattern:
      /Property .*not allowed|additional propert|unknown field|field .*not found/i,
    ru: [
      "Поле не распознано схемой",
      "Ключ не предусмотрен для этого объекта или находится не на своём уровне.",
      "Проверьте написание, отступ, версию API и выбранный профиль. Для CRD или нестандартной конфигурации может понадобиться её собственная схема.",
    ],
    en: [
      "Field not recognized by the schema",
      "The key is unsupported here or is placed at the wrong level.",
      "Check spelling, indentation, API version and schema. Custom resources may need their own schema.",
    ],
  },
  {
    id: "yaml-enum",
    languages: ["yaml"],
    pattern: /Value is not accepted|must be equal to one of|not.*enum/i,
    ru: [
      "Недопустимое значение поля",
      "Поле принимает ограниченный список значений.",
      "Выберите допустимое значение из сообщения или подсказок. Alt+Enter может исправить опечатку.",
    ],
    en: [
      "Unsupported field value",
      "This field accepts only a defined set of values.",
      "Choose an allowed value from the message or completions; Alt+Enter may fix a typo.",
    ],
  },
  {
    id: "yaml-syntax",
    languages: ["yaml"],
    pattern:
      /bad indentation|mapping values|block collection|implicit map keys|flow sequence|can not read|could not find expected|Unexpected.*(?:scalar|token)|tab characters/i,
    ru: [
      "Нарушена структура YAML",
      "Парсер не может разобрать отступы, ключи или границы списка/объекта.",
      "Проверьте строку ошибки и предыдущую: отступы пробелами, ':' после ключа, '-' у элементов списка и закрывающие скобки.",
    ],
    en: [
      "Invalid YAML structure",
      "The parser cannot read indentation, keys or collection boundaries.",
      "Check this line and the preceding one: spaces, colons, list dashes and closing brackets.",
    ],
  },
  {
    id: "shell-quoting",
    languages: ["shell"],
    pattern: /SC2086|\b2086\b|Double quote to prevent globbing/,
    ru: [
      "Подстановка оболочки без кавычек",
      "Без двойных кавычек значение может разделиться на слова, а '*' — раскрыться в имена файлов.",
      "Если нужно передать одно значение, используйте двойные кавычки вокруг подстановки. Для набора аргументов используйте массив.",
    ],
    en: [
      "Unquoted shell expansion",
      "An unquoted value can undergo word splitting and pathname expansion.",
      "Double-quote expansions intended as one value; use arrays for separate arguments.",
    ],
    url: "https://www.shellcheck.net/wiki/SC2086",
  },
  {
    id: "docker-instruction",
    languages: ["dockerfile"],
    pattern:
      /Unknown instruction|unknown instruction|instruction.*arguments|requires.*arguments/,
    ru: [
      "Некорректная инструкция Dockerfile",
      "Имя инструкции или число её аргументов не соответствует синтаксису Dockerfile.",
      "Проверьте FROM, RUN, COPY и другие инструкции, переносы строк и аргументы по справочнику.",
    ],
    en: [
      "Invalid Dockerfile instruction",
      "The instruction name or argument count does not match Dockerfile syntax.",
      "Check the instruction, line continuation and arguments against the reference.",
    ],
  },
  {
    id: "helm-template",
    languages: ["helm"],
    pattern:
      /nil pointer|can't evaluate field|unexpected.*(?:end|EOF)|function .*not defined|template:/,
    ru: [
      "Ошибка шаблона Helm",
      "Шаблон обращается к недоступному значению или содержит некорректное выражение Go template.",
      "Проверьте values.yaml, область '.' внутри range/with, имена функций и пары if/end. Просмотрите результат helm template --debug.",
    ],
    en: [
      "Helm template error",
      "A template accesses a missing value or contains an invalid expression.",
      "Check values, dot scope inside range/with, function names and if/end pairs. Inspect helm template --debug output.",
    ],
  },
  {
    id: "dependency",
    pattern:
      /Could not resolve.*(?:artifact|dependencies|files)|Could not find artifact|Non-resolvable parent POM|Could not find .*:[^ ]*:|NU1101|NU1102|No matching distribution found/,
    ru: [
      "Зависимость недоступна",
      "Менеджер пакетов не смог получить указанную библиотеку или её версию.",
      "Проверьте имя, версию, репозиторий, доступ к сети и параметры прокси. Не подменяйте библиотеку случайным пакетом с похожим именем.",
    ],
    en: [
      "Dependency unavailable",
      "The package manager could not retrieve the library or requested version.",
      "Check coordinates, version, repository, network and proxy configuration.",
    ],
  },
  {
    id: "address-in-use",
    pattern:
      /EADDRINUSE|Address already in use|address already in use|Only one usage of each socket address/,
    ru: [
      "Порт уже занят",
      "Другой процесс уже слушает выбранный адрес и порт.",
      "Проверьте ранее запущенный экземпляр приложения. Остановите его штатно или выберите другой свободный порт.",
    ],
    en: [
      "Port already in use",
      "Another process is listening on this address and port.",
      "Check for an existing application instance, stop it normally or choose another port.",
    ],
  },
  {
    id: "permission",
    pattern: /EACCES|EPERM|Permission denied|Access is denied/,
    ru: [
      "Нет доступа к ресурсу",
      "Операционная система запретила чтение, запись или запуск.",
      "Проверьте путь, владельца/права и блокировку файла другим процессом. Не меняйте права всей системы ради одного файла.",
    ],
    en: [
      "Access denied",
      "The operating system rejected a read, write or execution request.",
      "Check the path, permissions and file locks.",
    ],
  },
  {
    id: "tool-missing",
    pattern: /TOOL_MISSING:|spawn .* ENOENT|CMAKE_.*COMPILER.*not|No CMAKE_/,
    ru: [
      "Не найден инструмент",
      "Для операции нужен установленный компилятор, интерпретатор или вспомогательная программа.",
      "Проверьте список инструментов в настройках IDE и укажите путь к нужному исполняемому файлу.",
    ],
    en: [
      "Required tool not found",
      "This operation needs an installed compiler, interpreter or helper.",
      "Check IDE tool settings and configure its executable path.",
    ],
  },
  {
    id: "syntax",
    pattern:
      /SyntaxError|syntax error|unexpected token|unexpected end|expected expression|CS1525|CS1513/i,
    ru: [
      "Синтаксическая ошибка",
      "Текст не соответствует грамматике языка. Место обнаружения может быть позже самой ошибки.",
      "Проверьте строку и предыдущий блок: скобки, кавычки, разделители и завершение инструкции. Сначала исправьте самую раннюю ошибку.",
    ],
    en: [
      "Syntax error",
      "The text violates the language grammar; detection may occur after the actual mistake.",
      "Check brackets, quotes, separators and statement endings, starting with the earliest error.",
    ],
  },
];

export function diagnosticHelp(
  context: HelpContext,
  locale: "ru" | "en" = "ru",
): DiagnosticHelp | undefined {
  const help = explain(context, locale);
  if (!context.nativeFixes?.length) return help;
  const actions = (locale === "ru" ? "Исправления clangd (Alt+Enter)" : "clangd fixes (Alt+Enter)") + "\n" + context.nativeFixes.map(title=>locale === "ru" ? clangFixTitle(title) : title).join("\n");
  return {
    id: "clang/" + (context.code ?? "fix"), title: String(context.code ?? "clangd"), explanation: "",
    ...help, action: [help?.action, actions].filter(Boolean).join("\n"), matched: true,
  };
}
function explain(context: HelpContext, locale: "ru" | "en"): DiagnosticHelp | undefined {
  if (context.source==="CMake Presets") return presetHelp(context.code,locale);
  if (context.source === "Kubernetes API") return workloadHelp(context.code, locale);
  if (context.source === "Kustomize") return kustomizeHelp(context.code,locale);
  if (context.source==="promtool" && typeof context.code==="string" && context.code.startsWith("test/"))return promTestHelp(context.code.slice(5),locale);
  if(context.source==="Prometheus Operator")return String(context.code).startsWith("monitor/")?
    monitorHelp(String(context.code).slice(8),locale):operatorHelp(String(context.code).slice(9),locale);
  if(context.source==="promtool" && !String(context.code).startsWith("config/")){
    const extra=extraRuleHelp(context.message,locale);if(extra)return extra;
  }
  if (context.source === "promtool") return typeof context.code==="string" && context.code.startsWith("config/") ?
    promConfigHelp(context.code.slice(7),locale) : prometheusRuleHelp(context.code,locale);
  if (context.source === "actionlint" || context.source === "Sreda workflow") return workflowHelp(context.code,locale);
  if (context.source === "GitLab CI") {
    const help=gitLabPipelineHelp(context.code,locale);
    if(help)return help;
  }
  if (context.source === "Hadolint") {
    const help=hadolintHelp(context.code,locale);
    if(help)return help;
  }
  if (context.source === "Helm CLI") return helmHelp(context.code,locale);
  if (context.source==="C++ runtime") return cppRuntimeHelp(context.code,locale);
  if (context.source === "Docker Compose") {
    const help = composeServiceHelp(context.code,locale);
    if (help) return help;
  }
  if (context.reference?.provider === "shellcheck" || context.source?.toLowerCase() === "shellcheck") {
    const code = context.reference?.code ?? context.code;
    const help = shellSyntaxHelp(code,locale) ?? shellPortabilityHelp(code,locale);
    if (help) return help;
  }
  if (context.source === "Ninja") return ninjaHelp(context.code, locale);
  if (context.source === "Make") {
    const help = makeHelp(context.code, locale);
    if (help) return help;
  }
  const message = errorMessage(context.message);
  const linked = linkerHelp(context.source, context.code, locale);
  if (linked) return linked;
  if (context.source === "CMake") {
    const configure = cmakeConfigureHelp(context.code, locale);
    if (configure) return configure;
  }
  if (context.reference?.provider === "jdt") {
    const key=context.reference.code;
    if (Object.hasOwn(javaSemanticHelp,key)) {
      const rule=javaSemanticHelp[key];
      return {id:"jdt/"+key,title:context.reference.url.split("#").at(-1) ?? key,explanation:rule[locale],action:"",
        documentation:rule.url,discussion:rule.discussion,matched:true};
    }
  }
  if (context.source === "Go modules") {
    const rule = goModuleRules.find(r => r.id === context.code);
    if (rule) return { id:"go-modules/"+rule.id, title:"Go modules", explanation:rule[locale], action:"", documentation:rule.url,
      discussion:rule.id === "replace-path" ? goReplaceDiscussion : undefined, matched:true };
  }
  if (context.source === "pip") {
    const rule = pipRules.find(r=>r.id===context.code) ?? pipBuildRules.find(r=>r.id===context.code);
    if (rule) return {id:"pip/"+rule.id,title:"pip",explanation:rule[locale],action:"",documentation:rule.url,
      discussion:rule.id==="resolution-conflict" ? pipConflictDiscussion : undefined,matched:true};
  }
  if (context.source === "Maven") {
    const rule = mavenModelRules.find(item=>item.id===context.code);
    if (rule) return {id:"maven/"+rule.id,title:"Maven · pom.xml",explanation:rule[locale],action:"",
      documentation:rule.url,discussion:rule.discussion,matched:true};
  }
  if (context.reference?.provider === "msbuild" || context.reference?.provider === "dotnet-sdk") {
    const ref = context.reference, advice = dotnetProjectAdvice[ref.code];
    return {id: ref.provider + "/" + ref.code, title: ref.code, explanation: advice?.[locale === "ru" ? 0 : 1] ?? "",
      action: "", sourceExcerpt: [ref.summary,ref.reason].filter(Boolean).join("\n"), documentation: ref.url,
      discussion: ref.code === "NETSDK1022" ? duplicateItemsDiscussion : undefined, matched: !!(advice || ref.summary)};
  }
  if (context.reference?.provider === "nuget") {
    const ref = context.reference, advice = nugetAdvice[ref.code];
    return {id: "nuget/" + ref.code, title: ref.code, explanation: advice?.[locale === "ru" ? 0 : 1] ?? "",
      action: "", sourceExcerpt: [ref.summary,ref.reason,ref.action].filter(Boolean).join("\n"), documentation: ref.url,
      discussion: ref.code === "NU1102" ? nugetSourceDiscussion : undefined, matched: !!(advice || ref.reason || ref.action)};
  }
  if (context.reference?.provider === "aspnet-analyzers") {
    const ref = context.reference;
    const advice = Object.hasOwn(aspnetAdvice, ref.code) && aspnetAdvice[ref.code];
    if (advice) return {
      id: "aspnet-analyzers/" + ref.code, title: ref.code, explanation: advice[locale === "ru" ? 0 : 1],
      action: "", documentation: ref.url, sourceExcerpt: ref.reason || ref.summary,
      discussion: ref.code === "ASP0000" ? discussions["aspnet-service-provider"] :
        ref.code === "ASP0022" || ref.code === "ASP0023" ? discussions["aspnet-route-ambiguous"] : undefined,
      matched: true,
    };
  }
  if (context.source === "CMake" && context.reference?.provider === "cmake") {
    const ref = context.reference;
    if (Object.hasOwn(cmakePolicyAdvice, ref.code)) return {
      id: "cmake/" + ref.code, title: ref.code, explanation: cmakePolicyAdvice[ref.code][locale],
      action: "", documentation: ref.url, sourceExcerpt: ref.summary,
      discussion: ref.code === "CMP0111" ? discussions["cmake-import-location"] : undefined, matched: true,
    };
  }
  if (context.reference?.provider === "ruff" && context.source === "Ruff") {
    const ref = context.reference;
    const excerpt = [ref.summary,ref.reason,ref.action].filter(Boolean).join("\n");
    return {id:"ruff/"+ref.code,title:ref.code,explanation:locale==="ru"?ruffAdviceRu[ref.code] ?? "":"",
      action:"",sourceExcerpt:excerpt,documentation:ref.url,
      discussion:["UP031","UP032"].includes(ref.code)?ruffFormatDiscussion:undefined,matched:!!excerpt};
  }
  if (context.source === "StyLua") {
    const rule = styluaRules.find(([id]) => id === context.code);
    return rule
      ? { id: "stylua/" + rule[0], title: "StyLua", explanation: rule[locale === "ru" ? 3 : 4],
          action: "", documentation: luaManual + "#" + rule[2], discussion: rule[5], matched: true }
      : { id: "stylua/parser", title: "StyLua", explanation: locale === "ru"
          ? "Форматтер остановился при разборе Lua. Проверьте указанную позицию и повторите форматирование после правки."
          : "StyLua stopped while parsing the file. Check the reported position and format again after editing.",
          action: "", documentation: styluaManual, matched: false };
  }
  if (context.source === "gofmt" || (/\.go$/i.test(context.path ?? "") && /^(?:syntax|compiler|gopls|go list)$/i.test(context.source ?? ""))) {
    const rule = goSyntaxRule(message);
    if (rule) return { id: "go-syntax/" + rule.id, title: context.source ?? "Go",
      explanation: rule[locale], action: "", documentation: "https://go.dev/ref/spec#" + rule.section,
      discussion: rule.discussion, matched: true };
    if (context.source === "gofmt") return { id:"gofmt/parser", title:"gofmt",
      explanation:locale === "ru" ? "Форматтер остановился при разборе Go. Начните с первого сообщения по порядку строк и повторите форматирование после исправления." :
        "The formatter could not parse the Go source. Start at the first reported position, then format again.",
      action:"", documentation:"https://pkg.go.dev/cmd/gofmt", matched:false };
  }
  if (context.source === "clang-format") {
    if (/^unknown key '/.test(message)) return {id:"clang-format/unknown-key",title:"clang-format",
      explanation:locale==="ru"?"Установленный clang-format не распознал параметр. Проверьте его написание и вложенность. Сравните clang-format --version с версией, в которой параметр появился в руководстве LLVM.":"The installed clang-format does not recognize this option. Check its spelling and nesting, and compare clang-format --version with the version that introduced the option.",
      action:"",documentation:docs["clang-format"],discussion:discussions["clang-format/unknown-key"],matched:true};
    const ref = context.reference;
    const option = ref?.formatOption;
    const expected: Record<string, [string, string]> = {
      Boolean: ["логическое значение true или false", "a boolean, true or false"],
      Unsigned: ["целое число от нуля", "a nonnegative integer"],
      Integer: ["целое число", "an integer"],
      String: ["строка", "a string"],
      "List of Strings": ["список строк YAML", "a YAML list of strings"],
    };
    const kind = option && expected[option.kind]?.[locale === "ru" ? 0 : 1];
    const example = option?.example;
    const help = option?.values?.length
      ? (locale === "ru" ? "Варианты в руководстве LLVM: " : "Values in the LLVM manual: ") + option.values.join(", ") + "."
      : kind ? (locale === "ru" ? "Ожидается " : "Expected ") + kind + "."
      : locale === "ru" ? "Сверьте структуру значения с описанием параметра и строкой, указанной форматтером."
      : "Check the structure of the value against the option documentation and the line reported by the formatter.";
    return {id: "clang-format/" + (context.code ?? "config"), title: ref?.code ?? "clang-format",
      explanation: help, action: example === undefined ? "" : (locale === "ru" ? "В стиле LLVM используется " : "The LLVM style uses ") + example + ".",
      documentation: ref?.url ?? docs["clang-format"], sourceExcerpt: ref?.summary, matched: !!ref};
  }
  if (context.source === "FastAPI") {
    const rule = fastapiRules.find(issue => issue.code === context.code);
    if (rule) return {id: "fastapi/" + rule.code, title: "FastAPI", explanation: rule[locale],
      action: "", documentation: rule.url, discussion: rule.discussion, matched: true};
  }
  if (context.source === "Uvicorn") {
    const rule = uvicornRules.find(issue => issue.code === context.code);
    if (rule) return {
      id: rule.code === "module" ? "uvicorn-import" : "uvicorn/" + rule.code,
      title: "Uvicorn", explanation: rule[locale], action: "", documentation: rule.url,
      discussion: rule.code === "module" ? discussions["uvicorn-import"] : undefined, matched: true,
    };
  }
  if(context.reference?.provider==="pydantic"){
    const ref=context.reference;
    const advice=pydanticAdvice.get(ref.code);
    if(advice)return {id:"pydantic/"+ref.code,title:ref.code,explanation:advice[locale],action:"",sourceExcerpt:ref.summary,
      documentation:ref.url,discussion:ref.code==="union_tag_not_found"?discriminatorDiscussion:undefined,matched:true};
  }
  const analyzer=context.reference;
  if(analyzer?.provider==="dotnet-analyzers" && Object.hasOwn(analyzerAdviceRu,analyzer.code))
    return {id:"dotnet-analyzers/"+analyzer.code,title:analyzer.code,explanation:locale==="ru"?analyzerAdviceRu[analyzer.code]:analyzer.summary,
      action:locale==="en"?(analyzer.action??""):"",documentation:analyzer.url,discussion:analyzer.code==="CA1825"?emptyArrayDiscussion:undefined,matched:true};
  if (context.source === "JUnit Jupiter") {
    const code=String(context.code ?? "");
    const rule=junitRules.get(code);
    if(rule) return {id:"junit/"+code,title:code.includes("-")?"JUnit Jupiter":"JUnit Jupiter · "+code.split(".")[0],explanation:rule[locale],action:"",documentation:rule.url,discussion:rule.discussion,matched:true};
  }
  if (context.source === "javac") {
    const key = String(context.code ?? "");
    const warning = javacWarnings.get(key);
    if (warning) return {
      id: "javac/" + key, title: "javac · -Xlint:" + key, explanation: warning[locale], action: "",
      documentation: javacLintManual, discussion: key === "rawtypes" ? rawTypesDiscussion : undefined, matched: true,
    };
  }
  if (context.source === "Spring Boot" || context.source === "Spring MVC") {
    const rules = context.source === "Spring Boot" ? springBootRules : springMvcRules;
    const rule = Object.hasOwn(rules,String(context.code)) && rules[String(context.code)];
    if (rule) {
      const [explanation,action]=rule[locale];
      const ref = context.reference;
      if (ref?.provider === "spring-boot" && ref.propertyType && context.code === "property-binding") {
        const kind = ref.propertyType;
        const suggestions: Record<string,[string,string]> = {
          "java.lang.Boolean":["Укажите true или false в соответствии с нужным поведением.","Choose true or false according to the intended behavior."],
          "java.lang.Integer":["Укажите целое число в пределах типа int и проверьте ограничения этого свойства.","Supply an integer in the int range and check the property's constraints."],
          "java.lang.Long":["Укажите целое число в пределах типа long и проверьте ограничения этого свойства.","Supply an integer in the long range and check the property's constraints."],
          "java.time.Duration":["Укажите длительность с единицей измерения, например 2s. Сверьте допустимый формат в описании настройки.","Use a duration with a unit, such as 2s. Check the property's documented format."],
          "org.springframework.util.unit.DataSize":["Укажите объём данных с единицей измерения, например 2MB. Сверьте допустимый диапазон.","Use a data size with a unit, such as 2MB. Check the supported range."],
          "java.nio.charset.Charset":["Укажите поддерживаемую кодировку Java, например UTF-8, если в ней записаны эти данные.","Choose a Java-supported charset such as UTF-8 if it matches the encoding of the data."],
        };
        return {id:"spring-boot/"+ref.code,title:ref.code,
          explanation:locale==="ru" ? "Для этой настройки Spring Boot ожидает тип "+kind+"." : "Spring Boot expects this property to have type "+kind+".",
          action:suggestions[kind]?.[locale==="ru"?0:1] ?? action,sourceExcerpt:ref.summary,documentation:ref.url,matched:true};
      }
      return {id:context.source+"/"+context.code,title:context.source,explanation,action,documentation:rule.url,discussion:rule.discussion,matched:true};
    }
  }
  if (/^(?:clangd?|gcc|C\/C\+\+)$/i.test(context.source ?? "")) {
    const code = String(context.code ?? "");
    const warning = cppWarnings.get(code);
    if (warning) return {id:"c-cpp/"+code, title:code, explanation:warning[locale], action:"",
      documentation:warning.url, discussion:cppWarningDiscussions[code], matched:true};
  }
  if (context.source===logstashSource) {
    const code=String(context.code),rule=logstashHelp(code,locale);
    if(rule)return {id:logstashSource+"/"+code,title:logstashSource,...rule,action:"",matched:true};
  }
  if (context.source===lokiSource) {
    const code=String(context.code),rule=lokiHelp(code,locale);
    if(rule)return {id:lokiSource+"/"+code,title:lokiSource,...rule,matched:true};
  }
  if (context.source===alloySource) {
    const code=String(context.code),rule=alloyHelp(code,locale);
    if(rule)return {id:alloySource+"/"+code,title:alloySource,...rule,matched:true};
  }
  if (context.source === jenkinsSource) {
    const rule = jenkinsRules.get(String(context.code));
    if (rule) return {id: jenkinsSource + "/" + context.code, title: "Jenkins Pipeline", explanation: rule[locale], action: "",
      documentation: rule.url, discussion: context.code === "ModelParser.UnknownStageSection" ? jenkinsDiscussion : undefined, matched: true};
  }
  if (
    context.nativeAdvice &&
    (context.source === "Spring Boot" || context.source === "Gradle")
  ) {
    return {
      id: context.source + "/report",
      title: context.source,
      explanation: context.nativeAdvice.explanation,
      action: context.nativeAdvice.action,
      documentation:
        docs[context.source === "Gradle" ? "gradle" : "Spring Boot"],
      matched: true,
    };
  }
  const docker =
    context.source === "dockerfile-utils" &&
    dockerfileAdvice.get(String(context.code));
  if (docker)
    return {
      id: "dockerfile-utils/" + context.code,
      title: "Dockerfile · " + context.code,
      explanation: docker[locale],
      action: "",
      documentation: docker.url,
      matched: true,
    };
  const file = context.path ?? "";
  const language =
    documentLanguage(file, context.content ?? "") ??
    (/Pyright|python/i.test(context.source ?? "")
      ? "python"
      : /clang/i.test(context.source ?? "")
        ? "cpp"
        : /java|jdt/i.test(context.source ?? "")
          ? "java"
          : /yaml/i.test(context.source ?? "")
            ? "yaml"
            : undefined);
  const profile = infrastructureProfile(file, context.content);
  const build =
    /pom.xml$/.test(file) || /Maven|POM|artifact/.test(message)
      ? "maven"
      : /\.gradle(?:\.kts)?$/.test(file) || /Gradle/.test(message)
        ? "gradle"
        : undefined;
  const family = profile ?? build ?? language;
  const outside =
    language === "java" &&
    context.content &&
    context.line &&
    javaPrintStatement(context.content, context.line - 1)?.kind === "outside";
  const rule = rules.find(
    (rule) =>
      (!rule.languages || (!!language && rule.languages.includes(language))) &&
      rule.pattern.test(
        `${outside ? "SREDA_JAVA_OUTSIDE_METHOD " : ""}${context.code ?? ""} ${message.replace(/\s+/g, " ")}`,
      ),
  );
  const url =
    rule?.url ?? (family && docs[family]) ?? (language && docs[language]);
  const ref = context.reference;
  if (ref?.enumField) {
    const {name,values} = ref.enumField;
    const allowed = values.map(v=>JSON.stringify(v)).join(", ");
    return {id:ref.provider + "/" + ref.code,title:name,
      explanation:locale === "ru" ? "Допустимые значения поля — " + allowed + "." : "This field accepts " + allowed + ".",
      action:locale === "ru" ? "Выберите значение через Alt+Enter. При ручном вводе сохраните тип и регистр." : "Choose a value with Alt+Enter. Match its case and data type.",
      discussion:ref.url==="https://docs.gitlab.com/ci/yaml/#when" ? "https://stackoverflow.com/questions/75852822/gitlab-ci-is-there-a-difference-between-a-rule-with-whenalways-to-a-rule-with" : undefined,
      documentation:ref.url,sourceExcerpt:ref.summary,matched:true};
  }
  if (ref?.requiredField)
    return {
      id: ref.provider + "/" + ref.code,
      title: ref.requiredField,
      explanation:
        locale === "ru"
          ? "В этом объекте отсутствует обязательное поле."
          : "A required field is missing from this object.",
      action:
        locale === "ru"
          ? "Добавьте поле по указанному пути."
          : "Add the field at the indicated path.",
      sourceExcerpt: ref.summary,
      documentation: ref.url,
      matched: true,
    };
  if (ref?.fieldType) {
    const { name, types } = ref.fieldType;
    const names: Record<string, string> = {
      string: "строка",
      integer: "целое число",
      number: "число",
      boolean: "логическое значение",
      object: "объект",
      array: "список",
      null: "null",
    };
    const ru = locale === "ru";
    const port = ref.provider === "kubernetes" && /(?:^|\.)(?:containerPort|hostPort)$/.test(name);
    const instructions: Record<string,[string,string]> = {
      integer: ["Запишите целое число без кавычек.", "Enter a whole number without quotes."],
      boolean: ["Используйте true или false без кавычек.", "Use true or false without quotes."],
      string: ["Заключите значение в кавычки, если оно выглядит как число или логическое значение.",
        "Quote values that look like numbers or booleans."],
      object: ["Добавьте вложенные ключи и значения с отступом.", "Indent the nested keys and their values."],
      array: ["Запишите элементы списком, начав каждый элемент с дефиса и пробела.", "Write a list with a hyphen and a space before each item."],
    };
    const action = port ? ["Укажите номер порта от 1 до 65535 без кавычек. Сверьте его с портом приложения.",
      "Enter an unquoted port number from 1 to 65535 and check it against the application port."] :
      types.length === 1 && Object.hasOwn(instructions, types[0]) ? instructions[types[0]] : undefined;
    return {
      id: ref.provider + "/" + ref.code,
      title: name,
      explanation: ru
        ? "Для этого поля схема допускает " +
          types.map((type) => names[type] ?? type).join(" или ") +
          "."
        : "This field accepts " + types.join(" or ") + ".",
      action: action?.[ru ? 0 : 1] ?? "",
      sourceExcerpt: ref.summary,
      documentation: ref.url,
      matched: true,
    };
  }
  if (!rule && !ref)
    return context.sourceDocumentation
      ? {
          id: String(context.code ?? context.source ?? "documentation"),
          title: String(context.code ?? context.source ?? ""),
          explanation: "",
          action: "",
          documentation: context.sourceDocumentation,
          matched: false,
        }
      : undefined;
  if (!rule && ref)
    return {
      id: ref.provider + "/" + ref.code,
      title: ref.code,
      explanation: "",
      action: "",
      sourceExcerpt: [ref.summary, ref.reason, ref.action]
        .filter(Boolean)
        .join("\n"),
      documentation: ref.url,
      matched: Boolean(ref.summary || ref.reason || ref.action),
    };
  const [title, explanation, action] = rule![locale];
  return {
    id: rule!.id,
    title,
    explanation,
    action,
    sourceExcerpt: ref
      ? [ref.summary, ref.reason, ref.action].filter(Boolean).join("\n")
      : undefined,
    documentation: rule!.url ?? context.sourceDocumentation ?? ref?.url ?? url,
    discussion: discussions[rule!.id],
    matched: true,
  };
}

const discussions: Record<string, string> = {
  "aspnet-service-provider": "https://stackoverflow.com/questions/58999401",
  "cmake-import-location": "https://stackoverflow.com/questions/78962135",
  "clang-format/unknown-key":"https://stackoverflow.com/questions/66426477",
  linker: "https://stackoverflow.com/questions/12573816",
  "go-nil-map": "https://stackoverflow.com/questions/49715499",
  "cxx-copy-unique-ptr": "https://stackoverflow.com/questions/26505899",
  "uvicorn-import": "https://stackoverflow.com/questions/60819376",
  "spring-bean-ambiguous": "https://stackoverflow.com/questions/28814306",
  "aspnet-route-ambiguous": "https://stackoverflow.com/questions/59283210",
  "go-http-header": "https://stackoverflow.com/questions/27972715",
  unreachable: "https://stackoverflow.com/questions/11488988",
  "java-definite-assignment": "https://stackoverflow.com/questions/24152351",
  "python-unbound-local": "https://stackoverflow.com/questions/370357",
  "dotnet-null-reference": "https://stackoverflow.com/questions/4660142",
};
export const documentationUrls = new Set([
  ...cppRuntimeUrls,
  ...composeServiceUrls,
  ...workloadUrls,
  ...kustomizeUrls,
  ...helmUrls,
  ...workflowUrls,
  ...prometheusRuleUrls,
  ...promConfigUrls,
  ...hadolintUrls,
  ...gitLabPipelineUrls,
  ruleFeatureDocs,
  discoveryDocs,
  ...presetUrls,
  ninjaManual, ninjaEscapeDiscussion,
  ...makeDocumentation, makeTabDiscussion,
  ...configureDocumentation,
  ...Object.values(linkerRules).flatMap(rule => "discussion" in rule ? [rule.url, rule.discussion] : [rule.url]),
  ...Object.values(javaSemanticHelp).flatMap(rule => rule.discussion ? [rule.url, rule.discussion] : [rule.url]),
  ...goModuleRules.map(rule => rule.url), goReplaceDiscussion,
  ...pipRules.map(r=>r.url),...pipBuildRules.map(r=>r.url),pipConflictDiscussion,
  nugetSourceDiscussion,
  duplicateItemsDiscussion,
  styluaManual, ...styluaRules.flatMap(rule => [luaManual + "#" + rule[2], ...(rule[5] ? [rule[5]] : [])]),
  ...mavenModelRules.flatMap(rule=>rule.discussion?[rule.url,rule.discussion]:[rule.url]),
  ...fastapiRules.flatMap(rule => rule.discussion ? [rule.url,rule.discussion] : [rule.url]),
  ...uvicornRules.map(rule => rule.url),
  discriminatorDiscussion,
  emptyArrayDiscussion,
  ...Array.from(junitRules.values()).flatMap(rule=>rule.discussion?[rule.url,rule.discussion]:[rule.url]),
  javacLintManual, rawTypesDiscussion,
  ...Object.values({...springBootRules,...springMvcRules}).flatMap(rule => rule.discussion ? [rule.url,rule.discussion] : [rule.url]),
  ...Array.from(cppWarnings.values(), warning => warning.url),
  ...Object.values(cppWarningDiscussions),
  ...Array.from(jenkinsRules.values(), rule => rule.url),
  jenkinsDiscussion,
  ...logstashDocumentation,
  ...lokiUrls,
  ...alloyUrls,
  ...Array.from(dockerfileAdvice.values(), (item) => item.url),
  ...Object.values(discussions),
  ...Object.values(docs),
  ...rules.flatMap((rule) => (rule.url ? [rule.url] : [])),
]);
export function schemaDocumentation(profile: string) {
  if(profile==="kustomize")return kustomizeManual;
  return docs[profile];
}
