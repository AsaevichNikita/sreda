const route = "https://fastapi.tiangolo.com/tutorial/bigger-applications/";
const query =
  "https://fastapi.tiangolo.com/tutorial/query-params-str-validations/";
const pathParams =
  "https://fastapi.tiangolo.com/tutorial/path-params-numeric-validations/";
const dependencies = "https://fastapi.tiangolo.com/tutorial/dependencies/";
const response = "https://fastapi.tiangolo.com/tutorial/response-model/";

export interface FastApiRule {
  code: string;
  pattern: RegExp;
  url: string;
  ru: string;
  en: string;
  discussion?: string;
}

export const fastapiRules: FastApiRule[] = [
  {
    code: "path-default",
    pattern: /^Path parameters cannot have (?:a default value|default values)/,
    url: pathParams,
    ru: "Значение параметра пути приходит из обязательного сегмента URL. Уберите значение по умолчанию из Path и из сигнатуры. Для адреса без сегмента объявите отдельный маршрут.",
    en: "The URL supplies a path parameter on every matching request. Remove its default from Path and the signature. Register a separate route if the segment can be omitted.",
  },
  {
    code: "path-source",
    pattern: /^Cannot use `\w+` for path param /,
    url: pathParams,
    ru: "Имя параметра есть в фигурных скобках маршрута. Получайте его из пути через Path или обычную аннотацию типа. Для отдельного query-параметра используйте другое имя.",
    en: "The name occurs in braces in the route. Use Path or a plain type annotation to read it. Give an independent query parameter its own name.",
  },
  {
    code: "path-type",
    pattern: /^Path params must be of one of the supported types/,
    url: "https://fastapi.tiangolo.com/tutorial/path-params/",
    ru: "Один сегмент пути должен преобразовываться в скалярный тип, например int или UUID. Для списка используйте query-параметры или модель тела запроса.",
    en: "Choose a scalar type such as int or UUID for one path segment. Represent a list with query parameters or a request body model.",
  },
  {
    code: "annotated-default",
    pattern: /^`\w+` default value cannot be set in `Annotated`/,
    url: query,
    ru: "Оставьте ограничения в Annotated, а значение по умолчанию задайте после знака равенства в сигнатуре функции. Например, q: Annotated[int, Query(ge=1)] = 1.",
    en: "Keep constraints inside Annotated and put the default after the equals sign in the function signature, for example q: Annotated[int, Query(ge=1)] = 1.",
  },
  {
    code: "depends-twice",
    pattern: /^Cannot specify `Depends` in `Annotated` and default value/,
    url: dependencies,
    ru: "Зависимость указана дважды. Оставьте один Depends с нужной функцией, например в Annotated, и уберите второй из значения по умолчанию.",
    en: "The dependency is declared twice. Keep one Depends with the intended callable, for example in Annotated, and remove the duplicate default.",
  },
  {
    code: "depends-field",
    pattern:
      /^Cannot specify a FastAPI annotation in `Annotated` and `Depends` as a default value/,
    url: dependencies,
    ru: "Один аргумент объявлен и полем запроса, и результатом зависимости. Выберите его источник. Если зависимость читает query-параметр, объявите Query в сигнатуре самой зависимости.",
    en: "The argument has both request-field metadata and a dependency. Choose its source. A dependency can declare its own Query parameter if it reads the request.",
  },
  {
    code: "field-twice",
    pattern:
      /^Cannot specify FastAPI annotations in `Annotated` and default value/,
    url: query,
    ru: "Параметр описан двумя объектами FastAPI. Оставьте параметры в одном Query, Header или Cookie внутри Annotated. Для необязательного значения используйте обычное значение по умолчанию.",
    en: "Use one Query, Header or Cookie descriptor in Annotated. If a default is needed, supply the plain default value in the function signature.",
  },
  {
    code: "injected-type",
    pattern: /^Cannot specify FastAPI annotation for type /,
    url: "https://fastapi.tiangolo.com/advanced/using-request-directly/",
    ru: "FastAPI сам передаёт служебный объект по его типу, например request: Request. Уберите Query, Header или Body у этого аргумента и объявите поля запроса отдельно.",
    en: "FastAPI injects a special object such as request: Request by type. Remove Query, Header or Body from that argument and declare request fields separately.",
  },
  {
    code: "dependency-callable",
    pattern: /^A parameter-less dependency must have a callable dependency/,
    url: "https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-in-path-operation-decorators/",
    ru: "Для элемента dependencies=[...] передайте функцию в Depends, например Depends(check). FastAPI вызовет её при обработке запроса.",
    en: "For a dependencies=[...] entry, pass the dependency function to Depends, for example Depends(check). FastAPI calls it while handling the request.",
  },
  {
    code: "response-type",
    pattern: /^Invalid args for response field!/,
    url: response,
    ru: "Проверьте тип из сообщения в объявлении маршрута и его зависимостях. Для данных укажите тип, поддерживаемый Pydantic. Если обработчик сам формирует Response, выберите подходящий response_model или явно отключите его через response_model=None.",
    en: "Inspect the named type in the route and its dependencies. Use a Pydantic-compatible data type. When returning a Response directly, choose a suitable response_model or explicitly disable inference with response_model=None.",
  },
  {
    code: "status-body",
    pattern: /^Status code \d+ must not have a response body/,
    url: "https://fastapi.tiangolo.com/tutorial/response-status-code/",
    ru: "Для выбранного HTTP-статуса тело ответа запрещено. Уберите модель тела и верните пустой Response с этим статусом. Если клиенту нужны данные, выберите статус, допускающий тело.",
    en: "This HTTP status forbids a response body. Remove the body model and return an empty Response with this status, or choose a status that allows the required data.",
  },
  {
    code: "additional-response",
    pattern: /^An additional response must be a dict/,
    url: "https://fastapi.tiangolo.com/advanced/additional-responses/",
    ru: "В responses каждому коду статуса должен соответствовать словарь. Поместите текст в description, а модель дополнительных данных в model.",
    en: "In responses, map each status code to a dictionary. Use description for text and model for the additional response model.",
  },
  {
    code: "prefix-start",
    pattern: /^A path prefix must start with '\/'/,
    url: route,
    ru: "Добавьте начальный / к префиксу APIRouter или include_router. Например, префикс /api и путь /items образуют /api/items.",
    en: "Start the APIRouter or include_router prefix with a slash. A prefix of /api and a route of /items produce /api/items.",
  },
  {
    code: "prefix-end",
    pattern: /^A path prefix must not end with '\/'/,
    url: route,
    ru: "Уберите завершающий / из префикса. Оставьте начальный / у пути маршрута. Для корневого маршрута используйте пустой префикс и путь /.",
    en: "Remove the trailing slash from the prefix and keep the leading slash on the route. For a root route use an empty prefix and the path /.",
  },
  {
    code: "empty-route",
    pattern: /^Prefix and path cannot be both empty/,
    url: route,
    discussion: "https://stackoverflow.com/questions/78828757",
    ru: "У подключаемого маршрута пусты и префикс, и путь. Для корня приложения укажите / в декораторе маршрута. Для группы с общим адресом задайте префикс при подключении роутера.",
    en: "Both the included route's path and its prefix are empty. Set the decorator path to / for the root endpoint, or supply a common prefix when including the router.",
  },
  {
    code: "router-self",
    pattern: /^Cannot include the same APIRouter instance into itself/,
    url: route,
    ru: "Роутер пытается подключить сам себя. Передайте дочерний роутер в include_router родительского роутера или приложения.",
    en: "A router is including itself. Call include_router on the parent router or application and pass the child router.",
  },
  {
    code: "router-cycle",
    pattern:
      /^Cannot include an APIRouter instance that already includes this router/,
    url: route,
    ru: "Роутеры подключены по кругу. Оставьте одно направление включения. Общие маршруты можно вынести в отдельный дочерний роутер.",
    en: "The routers form an inclusion cycle. Keep one direction of inclusion and move shared routes into a separate child router if needed.",
  },
];

export function fastapiStartupIssue(line: string, frame: string) {
  const error =
    /^(AssertionError|fastapi\.exceptions\.FastAPIError):\s*(.+)$/.exec(line);
  if (!error) return;
  // Plain AssertionError belongs to FastAPI only when its own module raised it.
  if (
    error[1] === "AssertionError" &&
    !/[\\/]fastapi[\\/](?:routing|params|dependencies[\\/]utils)\.py$/i.test(
      frame,
    )
  )
    return;
  return fastapiRules.find((rule) => rule.pattern.test(error[2]));
}
