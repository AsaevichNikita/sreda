type Advice = {
  url: string;
  discussion?: string;
  ru: [cause: string, action: string];
  en: [cause: string, action: string];
};
const core = "https://docs.spring.io/spring-framework/reference/core/beans/";
const mvc =
  "https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/";
const config =
  "https://docs.spring.io/spring-boot/reference/features/external-config.html";
const mapping = mvc + "ann-requestmapping.html";
export const springBootRules: Record<string, Advice> = {
  "missing-bean": {
    url: core + "annotation-config/autowired.html",
    discussion: "https://stackoverflow.com/questions/61713091",
    ru: [
      "Spring не нашёл компонент указанного типа для внедрения зависимости.",
      "Проверьте, чем создаётся объект. Для своего класса проверьте @Component и пакет сканирования, для объекта библиотеки — метод @Bean. Если регистрация условная, проверьте активный профиль.",
    ],
    en: [
      "Spring could not find a component of the required type.",
      "Check how the dependency is registered. Verify component scanning for application classes, a @Bean factory for library objects and the active profile for conditional registration.",
    ],
  },
  "ambiguous-bean": {
    url: core + "annotation-config/autowired-qualifiers.html",
    discussion: "https://stackoverflow.com/questions/28814306",
    ru: [
      "В точке внедрения нужен один объект, а Spring нашёл несколько подходящих компонентов.",
      "Выберите нужный компонент через @Qualifier. Если один вариант должен быть основным для всего приложения, пометьте его @Primary.",
    ],
    en: [
      "A single injection point has several eligible beans.",
      "Select the intended bean with @Qualifier, or use @Primary if there is an application-wide default.",
    ],
  },
  "dependency-cycle": {
    url: core + "dependencies/factory-collaborators.html",
    ru: [
      "Spring не может создать компоненты в указанном порядке. Каждый ожидает зависимость, которая ещё создаётся.",
      "Проследите цепочку имён в отчёте Spring. Разорвите одну из зависимостей, например вынесите общую операцию в отдельный компонент.",
    ],
    en: [
      "Spring cannot construct these beans because the dependency chain returns to a bean still being created.",
      "Follow the chain in the Spring report. Remove one dependency, for example by moving shared behavior into a separate component.",
    ],
  },
  "duplicate-bean": {
    url: core + "definition.html",
    ru: [
      "Две конфигурации регистрируют компоненты под одним именем.",
      "Сверьте оба места регистрации из отчёта. Удалите повторную регистрацию или задайте разные имена двум самостоятельным компонентам.",
    ],
    en: [
      "Two definitions register beans under the same name.",
      "Compare both registration sites in the report. Remove a duplicate registration or give distinct components distinct names.",
    ],
  },
  "property-binding": {
    url: config,
    ru: [
      "Spring Boot не смог преобразовать значение настройки в тип, который ожидает приложение.",
      "Проверьте имя свойства, тип и причину в отчёте Spring. Исправьте значение в источнике, указанном в Origin. Если там указан профиль, проверьте именно его файл.",
    ],
    en: [
      "Spring Boot could not bind the property to the application's target type.",
      "Check the property name, target type and reason in the Spring report. Correct the source identified by Origin, including the profile-specific file when applicable.",
    ],
  },
  "missing-config-resource": {
    url: config,
    ru: [
      "Spring Boot не нашёл обязательный файл конфигурации.",
      "Проверьте путь spring.config.import и включение ресурса в сборку. Префикс optional: подходит, только если приложение рассчитано на работу без этого файла.",
    ],
    en: [
      "Spring Boot could not load a required configuration resource.",
      "Check spring.config.import and whether the build includes the resource. Use the optional: prefix only if the application can operate without it.",
    ],
  },
  "port-in-use": {
    url: "https://docs.spring.io/spring-boot/reference/features/spring-application.html",
    ru: [
      "Встроенный сервер не смог занять порт. Его уже слушает другой процесс.",
      "Проверьте номер порта в отчёте Spring и запущенные экземпляры приложения. Выберите свободный server.port или завершите нужный вам предыдущий экземпляр.",
    ],
    en: [
      "Another listener is using the port requested by the embedded server.",
      "Check the port in Spring's report and any running application instances. Choose an available server.port or stop the previous instance if appropriate.",
    ],
  },
};

export function springBootCode(why: string) {
  if (
    /\brequired a(?:n)? bean (?:of type|named) '.+' that could not be found\b/i.test(
      why,
    )
  )
    return "missing-bean";
  if (/\brequired a single bean, but \d+ were found\b/i.test(why))
    return "ambiguous-bean";
  if (/dependencies of some of the beans .* form a cycle/i.test(why))
    return "dependency-cycle";
  if (
    /bean with that name has already been defined[\s\S]+overriding is disabled/i.test(
      why,
    )
  )
    return "duplicate-bean";
  if (/^Failed to bind properties under '.+?' to /m.test(why))
    return "property-binding";
  if (/^Config data resource .+ does not exist/m.test(why))
    return "missing-config-resource";
  if (/\bport \d+ (?:was|is) already in use\b/i.test(why)) return "port-in-use";
}

export const springMvcRules: Record<string, Advice> = {
  "ambiguous-mapping": {
    url: mapping,
    discussion: "https://stackoverflow.com/questions/54958690",
    ru: [
      "Два метода контроллера зарегистрированы для одного маршрута с одинаковыми условиями запроса.",
      "Сверьте пути класса и методов, HTTP-методы, params и типы содержимого. Различите условия маршрутов или уберите повторную регистрацию.",
    ],
    en: [
      "Two controller methods registered the same request mapping.",
      "Compare the combined class and method paths, HTTP methods, parameter conditions and media types. Distinguish the mappings or remove the duplicate.",
    ],
  },
  "missing-parameter": {
    url: mvc + "ann-methods/requestparam.html",
    ru: [
      "Обработчик ожидает обязательный параметр запроса.",
      "Передайте параметр под именем из @RequestParam в строке запроса или форме. Если значение необязательно по контракту, укажите подходящее значение по умолчанию или Optional.",
    ],
    en: [
      "A required request parameter is missing.",
      "Supply the @RequestParam name in the query or form. Use an appropriate default or Optional only when omission is part of the API contract.",
    ],
  },
  "missing-header": {
    url: mvc + "ann-methods/requestheader.html",
    ru: [
      "Обработчик требует заголовок, которого нет в HTTP-запросе.",
      "Сверьте имя в @RequestHeader и добавьте заголовок при вызове. При работе за прокси проверьте, передаёт ли он заголовок приложению.",
    ],
    en: [
      "The handler requires an HTTP header missing from the request.",
      "Check the @RequestHeader name and supply it on the client. If a proxy is involved, verify that it forwards the header.",
    ],
  },
  "missing-cookie": {
    url: mvc + "ann-methods/cookievalue.html",
    ru: [
      "Обработчик ожидает cookie с указанным именем.",
      "Сверьте имя в @CookieValue. Проверьте заголовок Cookie, домен и путь cookie при вызове из браузера.",
    ],
    en: [
      "A cookie required by the handler is missing.",
      "Check the @CookieValue name. Inspect the Cookie header and the cookie's domain and path when making browser requests.",
    ],
  },
  "argument-type": {
    url: mvc + "ann-methods/typeconversion.html",
    ru: [
      "Spring MVC не смог преобразовать значение аргумента контроллера в объявленный тип.",
      "Сверьте имя и тип параметра с фактическим запросом. Для собственного формата задайте подходящий Converter или Formatter.",
    ],
    en: [
      "Spring MVC could not convert a controller argument to its declared type.",
      "Compare the parameter name and type with the incoming value. Register a Converter or Formatter for a custom format.",
    ],
  },
  "unsupported-method": {
    url: mapping,
    ru: [
      "Путь найден, но маршрут не принимает HTTP-метод запроса.",
      "Сверьте метод клиента с @GetMapping, @PostMapping или method в @RequestMapping. Ответ 405 может перечислять доступные методы в Allow.",
    ],
    en: [
      "The path exists but its mappings do not accept the request's HTTP method.",
      "Check the client method against @GetMapping, @PostMapping or the method on @RequestMapping. A 405 response can list allowed methods in Allow.",
    ],
  },
  "unsupported-media-type": {
    url: mapping,
    discussion: "https://stackoverflow.com/questions/18102452",
    ru: [
      "Обработчик не принимает тип содержимого запроса или для него отсутствует преобразователь тела.",
      "Сверьте Content-Type с фактическим форматом тела, условием consumes и доступными HttpMessageConverter.",
    ],
    en: [
      "The endpoint cannot consume the request's media type or lacks a reader for the body.",
      "Match Content-Type to the actual body format, the mapping's consumes condition and the available HttpMessageConverters.",
    ],
  },
  "not-acceptable": {
    url: mapping,
    ru: [
      "Сервер не смог сформировать ответ в формате, который запросил клиент.",
      "Сопоставьте заголовок Accept, условие produces и преобразователи для возвращаемого типа.",
    ],
    en: [
      "The server could not produce a representation accepted by the client.",
      "Compare the Accept header, the mapping's produces condition and converters for the return type.",
    ],
  },
  "missing-body": {
    url: mvc + "ann-methods/requestbody.html",
    ru: [
      "Метод контроллера ожидает тело запроса, но не получил его.",
      "Проверьте, что клиент отправил тело с подходящим Content-Type. Если тело действительно необязательно, отразите это в @RequestBody и обработайте отсутствие значения.",
    ],
    en: [
      "The controller method expected a request body and received none.",
      "Verify that the client sent a body with an appropriate Content-Type. For an optional body, declare that in @RequestBody and handle its absence.",
    ],
  },
  "unreadable-body": {
    url: mvc + "ann-methods/requestbody.html",
    ru: [
      "Преобразователь Spring MVC не смог прочитать тело запроса.",
      "Проверьте синтаксис тела, Content-Type, структуру DTO и типы полей. Причина преобразования обычно указана после имени исключения.",
    ],
    en: [
      "Spring MVC's message converter could not read the request body.",
      "Check the body syntax, Content-Type, DTO structure and field types. The exception message usually identifies the conversion failure.",
    ],
  },
  "missing-part": {
    url: mvc + "ann-methods/multipart-forms.html",
    discussion: "https://stackoverflow.com/questions/67783280",
    ru: [
      "В multipart-запросе не найдена обязательная часть.",
      "Сверьте имя файла или поля с @RequestPart, проверьте способ отправки формы и наличие границы частей в Content-Type.",
    ],
    en: [
      "A required multipart request part is missing.",
      "Match the uploaded file or form field name to @RequestPart. Verify multipart encoding and the boundary in Content-Type.",
    ],
  },
  "missing-path-variable": {
    url: mapping,
    ru: [
      "Метод ожидает переменную пути, которую выбранный шаблон маршрута не предоставил.",
      "Сверьте имя @PathVariable и имя в фигурных скобках в @RequestMapping. Проверьте каждый путь, если метод обслуживает несколько шаблонов.",
    ],
    en: [
      "The handler expects a path variable that the selected URI pattern did not supply.",
      "Match the @PathVariable name to a placeholder in the mapping. Check every route pattern served by the method.",
    ],
  },
  "unwritable-response": {
    url: mvc + "ann-methods/responsebody.html",
    ru: [
      "Spring MVC не смог записать результат метода в тело HTTP-ответа.",
      "Сверьте возвращаемый тип с produces и проверьте, какой HttpMessageConverter может его записать. Если преобразователь найден, проверьте причину ошибки сериализации в журнале.",
    ],
    en: [
      "Spring MVC could not write the handler result to the response body.",
      "Match the return type and the mapping's produces condition to an available HttpMessageConverter. If a writer is installed, inspect the serialization cause in the log.",
    ],
  },
  "converted-null": {
    url: mvc + "ann-methods/typeconversion.html",
    ru: [
      "Запрос содержит обязательное значение, но после преобразования получился null.",
      "Проверьте пустую строку и работу зарегистрированного Converter. Передайте значение в формате целевого типа или явно разрешите отсутствие значения в контракте.",
    ],
    en: [
      "A required argument was present but its converted value was null.",
      "Check for an empty string and the behavior of any registered Converter. Supply a valid representation of the target type or make absence an explicit part of the contract.",
    ],
  },
};
const mvcExceptions = new Map(
  Object.entries({
    "http.converter.HttpMessageNotWritableException": "unwritable-response",
    "web.bind.MissingServletRequestParameterException": "missing-parameter",
    "web.bind.MissingRequestHeaderException": "missing-header",
    "web.bind.MissingRequestCookieException": "missing-cookie",
    "web.method.annotation.MethodArgumentTypeMismatchException":
      "argument-type",
    "web.HttpRequestMethodNotSupportedException": "unsupported-method",
    "web.HttpMediaTypeNotSupportedException": "unsupported-media-type",
    "web.HttpMediaTypeNotAcceptableException": "not-acceptable",
    "web.multipart.support.MissingServletRequestPartException": "missing-part",
    "web.bind.MissingPathVariableException": "missing-path-variable",
  }),
);
export function springMvcIssue(line: string) {
  const match =
    /(?:^|\s)Resolved \[org\.springframework\.([\w.]+Exception): (.+)\]\s*$/.exec(
      line,
    );
  if (!match) return;
  const code =
    match[1] === "http.converter.HttpMessageNotReadableException"
      ? match[2].startsWith("Required request body is missing")
        ? "missing-body"
        : "unreadable-body"
      : mvcExceptions.get(match[1]);
  if (code)
    return {
      code:
        /present but converted to null/i.test(match[2]) &&
        match[1].startsWith("web.bind.Missing")
          ? "converted-null"
          : code,
      message: match[2],
    };
}
