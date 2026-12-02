const application = "https://uvicorn.dev/settings/#application";
const development = "https://uvicorn.dev/settings/#development";
const response = "https://asgi.readthedocs.io/en/stable/specs/www.html#http";

interface UvicornRule {
  code: string;
  pattern: RegExp;
  severity: "error" | "warning";
  url: string;
  ru: string;
  en: string;
}

export const uvicornRules: UvicornRule[] = [
  {
    code: "module",
    pattern: /^Error loading ASGI app\. Could not import module /,
    severity: "error",
    url: application,
    ru: "Проверьте рабочий каталог и импорт модуля слева от двоеточия. Если файл лежит в src, используйте полное имя пакета либо укажите --app-dir src.",
    en: "Verify that the module to the left of the colon can be imported from the server's working directory. For a src layout, use the package name or set --app-dir src.",
  },
  {
    code: "import-format",
    pattern:
      /^Error loading ASGI app\. Import string .* must be in format "<module>:<attribute>"\./,
    severity: "error",
    url: application,
    ru: "Укажите модуль Python и имя объекта приложения через двоеточие. Например, если в main.py объявлено app = FastAPI(), строка импорта будет main:app.",
    en: "Separate the Python module from the application attribute with a colon. If main.py defines app = FastAPI(), use main:app.",
  },
  {
    code: "attribute",
    pattern: /^Error loading ASGI app\. Attribute .* not found in module /,
    severity: "error",
    url: application,
    ru: "Модуль найден. Сверьте имя справа от двоеточия с объектом, который он экспортирует. Если приложение объявлено как api = FastAPI(), используйте имя api.",
    en: "The module was imported. Match the name after the colon to the exported application. For api = FastAPI(), the attribute is api.",
  },
  {
    code: "factory-call",
    pattern: /^Error loading ASGI app factory:/,
    severity: "error",
    url: application,
    ru: "С флагом --factory Uvicorn вызывает фабрику без аргументов. Проверьте её сигнатуру и исключение при вызове. Для уже созданного приложения уберите --factory.",
    en: "With --factory Uvicorn calls the factory with zero arguments. Check its signature and any exception from its body. For an existing app instance remove --factory.",
  },
  {
    code: "factory-implicit",
    pattern:
      /^ASGI app factory detected\. Using it, but please consider setting the --factory flag explicitly\./,
    severity: "warning",
    url: application,
    ru: "Uvicorn вызвал функцию и получил приложение. Укажите --factory в параметрах запуска, чтобы конфигурация явно описывала эту функцию.",
    en: "Uvicorn called the function and received an app. Pass --factory to explicitly configure the function as an application factory.",
  },
  {
    code: "reload-import",
    pattern:
      /^You must pass the application as an import string to enable 'reload' or 'workers'\./,
    severity: "warning",
    url: "https://uvicorn.dev/settings/#configuration-methods",
    ru: "Дочернему процессу нужно заново импортировать приложение. Передайте uvicorn.run строку вида main:app и поместите запуск под if __name__ == '__main__'.",
    en: "Child processes need to import the application. Pass an import string such as main:app to uvicorn.run and guard the call with if __name__ == '__main__'.",
  },
  {
    code: "workers-reload",
    pattern: /^"workers" flag is ignored when reloading is enabled\./,
    severity: "warning",
    url: "https://uvicorn.dev/settings/#production",
    ru: "При автоперезагрузке Uvicorn игнорирует количество рабочих процессов. Для разработки оставьте reload с одним процессом. Для запуска нескольких процессов отключите reload.",
    en: "Reload mode ignores the worker count. Use one worker for development with reload, or disable reload to start multiple workers.",
  },
  {
    code: "reload-disabled",
    pattern:
      /^Current configuration will not reload as not all conditions are met, please refer to documentation\./,
    severity: "warning",
    url: development,
    ru: "Заданы каталоги или шаблоны слежения. Для перезагрузки включите reload и укажите приложение строкой импорта. Если слежение не нужно, уберите эти параметры.",
    en: "Reload paths or patterns were supplied. Enable reload and use an import string to watch files, or remove the watch options when reload is disabled.",
  },
  {
    code: "reload-directory",
    pattern:
      /^Provided reload directories .* did not contain valid directories, watching current working directory\./,
    severity: "warning",
    url: development,
    ru: "Uvicorn переключил слежение на рабочий каталог. Проверьте, что путь --reload-dir существует и разрешается из каталога запуска.",
    en: "Uvicorn fell back to watching the working directory. Point --reload-dir to an existing directory relative to the process's working directory or use an absolute path.",
  },
  {
    code: "loop-import",
    pattern: /^Error loading custom loop setup function\./,
    severity: "error",
    url: "https://uvicorn.dev/concepts/event-loop/",
    ru: "Проверьте путь импорта функции настройки цикла событий. Если проекту подходит стандартный цикл asyncio, выберите --loop asyncio.",
    en: "Check the import path to the configured event loop factory. Use --loop asyncio when the standard asyncio loop meets the application's needs.",
  },
  {
    code: "response-start",
    pattern: /^ASGI callable returned without starting response\./,
    severity: "error",
    url: response,
    ru: "Обработчик HTTP завершился до отправки статуса и заголовков. Проверьте все ветви обработчика и отправьте http.response.start перед http.response.body.",
    en: "The HTTP handler returned before sending a status and headers. Send http.response.start before http.response.body on every response path.",
  },
  {
    code: "response-body",
    pattern: /^ASGI callable returned without completing response\./,
    severity: "error",
    url: response,
    ru: "Заголовки ответа отправлены, но тело осталось незавершённым. Отправьте последнее событие http.response.body с more_body=False, в том числе для пустого тела.",
    en: "The response started but its body is incomplete. Send the final http.response.body with more_body=False, including for an empty response.",
  },
  {
    code: "return-value",
    pattern: /^ASGI callable should return None, but returned /,
    severity: "error",
    url: "https://asgi.readthedocs.io/en/stable/specs/main.html#applications",
    ru: "Приложение ASGI передаёт ответ через await send(...). Удалите возвращаемое значение после отправки ответа или используйте обычный return.",
    en: "An ASGI application delivers its response using await send(...). After sending the response, use a bare return or let the function finish.",
  },
];

export function uvicornIssue(line: string) {
  const text = line.trim().replace(/^(?:ERROR|WARNING):\s*/, "");
  return uvicornRules.find((rule) => rule.pattern.test(text));
}
