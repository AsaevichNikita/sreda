// The versioned Microsoft Learn address belongs to the diagnostic catalog.
// Each entry describes an edit the developer can make in their own project.
export const aspnetAdvice: Record<string, [ru: string, en: string]> = {
  ASP0000: [
    "Во время регистрации сервисов создаётся второй контейнер. Один singleton может получить два экземпляра. Передайте зависимость через конструктор или получите её из IServiceProvider, который принимает фабрика регистрации.",
    "Building a second service provider during registration can create another instance of a singleton. Inject the dependency or resolve it from the provider passed to a registration factory.",
  ],
  ASP0001: [
    "Для проверки политики выбранного маршрута поместите UseAuthorization после UseRouting и перед выполнением конечных точек.",
    "Place UseAuthorization after UseRouting and before endpoint execution so it can read the selected endpoint's policy.",
  ],
  ASP0003: [
    "Проверьте атрибут привязки у параметра Minimal API. Выберите поддерживаемый источник данных, например FromRoute, FromQuery или FromBody, в соответствии с форматом запроса.",
    "Choose a binding attribute supported by Minimal APIs, such as FromRoute, FromQuery or FromBody, according to where the client supplies this value.",
  ],
  ASP0004: [
    "Обработчик Minimal API вернул результат MVC. Для HTTP-ответа используйте Results или TypedResults и сохраните нужные статус, заголовки и тело.",
    "Use Results or TypedResults in the minimal route handler. Choose the result that produces the intended status, headers and body.",
  ],
  ASP0005: [
    "Атрибут находится на методе, который вызывает лямбда. Передайте декорированный метод непосредственно в MapGet или MapPost либо задайте метаданные на самом обработчике.",
    "An attribute on a method called inside the lambda does not describe this endpoint. Pass the attributed method as the handler or attach the metadata to the actual handler.",
  ],
  ASP0006: [
    "Укажите в вызове RenderTreeBuilder постоянный номер для каждой позиции исходного кода. При повторении одной позиции в цикле оставьте тот же номер.",
    "Use a literal sequence number for each source location in RenderTreeBuilder. Reuse that location's number on each loop iteration.",
  ],
  ASP0007: [
    "Сегмент с вопросительным знаком можно пропустить. Разрешите null или задайте значение по умолчанию у параметра обработчика. Если сегмент обязателен, уберите вопросительный знак из шаблона.",
    "An optional route segment can be absent. Accept a nullable argument or supply a default value. If clients must supply the segment, make it required in the route.",
  ],
  ASP0008: [
    "Настройте веб-хост через builder.WebHost. Вызов ConfigureWebHost на builder.Host несовместим с этой моделью запуска.",
    "Configure hosting options directly on builder.WebHost. ConfigureWebHost on builder.Host is incompatible with WebApplicationBuilder.",
  ],
  ASP0009: [
    "Добавляйте middleware к приложению, которое вернул builder.Build(). Перенесите туда вызовы из WebHost.Configure в исходном порядке.",
    "Move middleware from WebHost.Configure to the application returned by builder.Build(), preserving its order.",
  ],
  ASP0010: [
    "Перенесите регистрацию сервисов из Startup.ConfigureServices в builder.Services, а настройку конвейера из Startup.Configure в созданное приложение.",
    "Move Startup.ConfigureServices registrations to builder.Services and configure the middleware pipeline on the built application.",
  ],
  ASP0011: [
    "Настройте провайдеры и фильтры журналирования через builder.Logging. Этот объект доступен до вызова Build.",
    "Configure logging providers and filters on builder.Logging before calling Build.",
  ],
  ASP0012: [
    "Регистрируйте зависимости непосредственно в builder.Services до вызова Build.",
    "Register dependencies on builder.Services before calling Build.",
  ],
  ASP0013: [
    "Добавьте источники конфигурации через builder.Configuration. Сохраните их порядок, так как он определяет приоритет значений.",
    "Add configuration sources to builder.Configuration in the intended order to preserve precedence.",
  ],
  ASP0014: [
    "Регистрируйте конечные точки непосредственно на WebApplication, например app.MapGet. Если порядок middleware существенен, проверьте место выполнения маршрута.",
    "Register endpoints directly on WebApplication, for example with app.MapGet. Check endpoint execution order if other middleware depends on it.",
  ],
  ASP0015: [
    "Для стандартного HTTP-заголовка используйте указанное анализатором свойство коллекции, например Headers.ContentType. Проверьте имя заголовка перед заменой.",
    "Use the named header property identified by the analyzer, such as Headers.ContentType, for this standard header.",
  ],
  ASP0016: [
    "RequestDelegate возвращает Task, и возвращаемое обработчиком значение может потеряться. Запишите ответ в HttpResponse либо выберите перегрузку маршрута, которая обрабатывает результат.",
    "RequestDelegate returns Task and can discard the handler's result. Write to HttpResponse or use a route-handler overload that processes the returned value.",
  ],
  ASP0017: [
    "Исправьте синтаксис маршрута в отмеченном месте. Проверьте фигурные скобки, имена параметров и положение необязательных сегментов.",
    "Correct the indicated part of the route pattern. Check parameter braces, names and the placement of optional segments.",
  ],
  ASP0018: [
    "Шаблон объявляет параметр, который обработчик не использует. Примите значение в аргументе обработчика либо удалите сегмент, если URL должен измениться.",
    "Bind the route parameter in the handler or remove its segment if the URL should change.",
  ],
  ASP0019: [
    "Add выбрасывает исключение, если заголовок уже есть. Append сохраняет прежние значения и добавляет новое. Присваивание через индексатор заменяет все значения этого заголовка.",
    "Add throws if the header already exists. Append keeps the existing values and adds another. Assign through the indexer to replace all values of that header.",
  ],
  ASP0020: [
    "Для сложного типа в сегменте маршрута реализуйте поддерживаемый TryParse или IParsable<T>. Для объекта из тела запроса измените источник привязки и формат маршрута.",
    "Implement a supported TryParse or IParsable<T> for a complex route parameter. For a request body, change the binding source and route accordingly.",
  ],
  ASP0021: [
    "Проверьте сигнатуру статического BindAsync у типа параметра. Возвращайте ValueTask с привязанным значением подходящего типа, учитывая допустимость null.",
    "Check the parameter type's static BindAsync signature. Return a ValueTask containing the bound value with the appropriate nullability.",
  ],
  ASP0022: [
    "Несколько обработчиков Minimal API принимают один и тот же запрос. Разведите их по пути, HTTP-методу или ограничениям параметров, например int для числового идентификатора.",
    "Multiple minimal API endpoints can match the same request. Distinguish their paths, HTTP methods or parameter constraints, such as int for a numeric identifier.",
  ],
  ASP0023: [
    "Сопоставьте шаблоны и HTTP-методы действий контроллера. Укажите разные маршруты или ограничения параметров, чтобы каждому запросу соответствовало одно действие.",
    "Compare controller action routes and HTTP methods. Distinguish paths or parameter constraints so the intended action is unique.",
  ],
  ASP0024: [
    "Тело запроса читается как один объект. Объедините его поля в одну модель с FromBody, а значения из маршрута или строки запроса привяжите отдельно.",
    "Bind the request body to a single model. Bind route and query values separately when they come from those sources.",
  ],
  ASP0025: [
    "Перенесите настройку политик в цепочку AddAuthorizationBuilder. Сохраните требования каждой политики и настройки политик по умолчанию.",
    "Use AddAuthorizationBuilder for policy registration, preserving each policy's requirements and the default and fallback policies.",
  ],
  ASP0026: [
    "Проверьте AllowAnonymous у базового класса и контроллера. Если действие требует входа, устраните конфликт. Если анонимный доступ задуман, сделайте это явным на самом действии.",
    "Check inherited and controller-level AllowAnonymous metadata. Resolve it if this action requires authentication, or make the intended anonymous access explicit on the action.",
  ],
  ASP0027: [
    "Проверьте, генерирует ли текущий Web SDK открытый класс Program. Если да, удалите пустое объявление public partial class Program и пересоберите тестовый проект.",
    "When the Web SDK generates a public Program, remove the redundant empty public partial declaration and rebuild the test project.",
  ],
  ASP0028: [
    "IPAddress.Any привязывает сокет к IPv4. Если приложение должно принимать также IPv6, настройте прослушивание на IPAddress.IPv6Any и проверьте требуемый сетевой режим.",
    "IPAddress.Any binds to IPv4. If the application should also accept IPv6, use IPAddress.IPv6Any and verify the required network mode.",
  ],
  BL0001: [
    "Откройте setter параметра компонента, чтобы Blazor мог присвоить переданное значение.",
    "Make the component parameter setter public so Blazor can assign the incoming value.",
  ],
  BL0002: [
    "Оставьте CaptureUnmatchedValues только у одного параметра компонента, который собирает дополнительные атрибуты.",
    "Keep CaptureUnmatchedValues on the one component parameter intended to collect additional attributes.",
  ],
  BL0003: [
    "Для сбора дополнительных атрибутов выберите тип, принимающий Dictionary<string, object>, например IDictionary<string, object>.",
    "Use a parameter type that accepts Dictionary<string, object>, such as IDictionary<string, object>, for unmatched attributes.",
  ],
  BL0004: [
    "Сделайте свойство параметра компонента открытым или снимите Parameter, если свойство предназначено для внутреннего состояния.",
    "Expose the parameter as a public property, or remove Parameter from a property meant for internal component state.",
  ],
  BL0005: [
    "Передайте значение параметра родительским компонентом при рендеринге. Для изменяемого внутреннего состояния выделите отдельное свойство.",
    "Supply the parameter when the parent renders the component. Keep mutable internal state in a separate property.",
  ],
  BL0006: [
    "Код использует внутренние типы RenderTree. Перейдите на публичные API компонентов или RenderTreeBuilder для нужной операции.",
    "Replace the reference to internal RenderTree types with public component APIs or RenderTreeBuilder for the rendering operation.",
  ],
  BL0007: [
    "Сделайте параметр автосвойством. Перенесите обработку полученного значения в OnParametersSet или OnParametersSetAsync.",
    "Use an auto-property for the component parameter. Process incoming parameters in OnParametersSet or OnParametersSetAsync.",
  ],
  BL0008: [
    "При отправке формы Blazor может записать null поверх инициализатора свойства с SupplyParameterFromForm. Создайте начальную модель в OnInitialized через ??= после привязки параметров.",
    "Form binding can overwrite a SupplyParameterFromForm initializer with null. Initialize the model with ??= in OnInitialized after its parameters are assigned.",
  ],
  MVC1000: [
    "В Razor используйте partial Tag Helper либо асинхронный вызов PartialAsync вместо синхронного рендеринга частичного представления.",
    "Render the partial view with the partial tag helper or await PartialAsync instead of synchronously rendering it.",
  ],
  MVC1001: [
    "Фильтр на отдельном обработчике Razor Page не выполняется. Примените фильтр к модели страницы или разделите обработчики по страницам, если им нужны разные политики.",
    "A filter on an individual Razor Page handler does not run. Apply it to the page model or separate handlers into pages if their policies differ.",
  ],
  MVC1002: [
    "Задайте маршрут Razor Page в директиве @page или через соглашения маршрутизации. Удалите атрибут маршрута с метода обработчика.",
    "Declare the Razor Page route in its @page directive or routing conventions, then remove the route attribute from the handler.",
  ],
  MVC1003: [
    "Перенесите маршрут с класса PageModel в директиву @page соответствующего .cshtml или в соглашение маршрутизации.",
    "Move the route from PageModel to the corresponding .cshtml @page directive or a routing convention.",
  ],
  MVC1004: [
    "Имя параметра совпадает с именем свойства привязываемой модели. Переименуйте параметр либо задайте явный префикс и проверьте имена полей запроса.",
    "The parameter and a model property share a name. Rename the parameter or specify a binding prefix and check the incoming field names.",
  ],
  MVC1005: [
    "При включённой маршрутизации конечных точек зарегистрируйте контроллеры через MapControllers или MapControllerRoute. Для проекта на IRouter настройте совместимый режим MVC.",
    "With endpoint routing enabled, map controllers with MapControllers or MapControllerRoute. For an application that requires IRouter, configure the matching MVC routing mode.",
  ],
  MVC1006: [
    "Функция Razor, содержащая Tag Helper, должна быть асинхронной и возвращать Task. Дождитесь её выполнения в вызывающем коде.",
    "Make the Razor function containing tag helpers async, return Task and await it at the call site.",
  ],
};
