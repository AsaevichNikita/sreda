const assertions =
  "https://docs.junit.org/6.1.3/api/org.junit.jupiter.api/org/junit/jupiter/api/Assertions.html";
const exceptionDiscussion = "https://stackoverflow.com/questions/40268446";
const executable = "org.junit.jupiter.api.function.Executable";

type Entry = [
  code: string,
  anchor: string,
  ru: string,
  en: string,
  discussion?: string,
];
const entries: Entry[] = [
  [
    "assertEquals",
    "assertEquals(java.lang.Object,java.lang.Object)",
    "Сравните ожидаемое и фактическое значения. Проверьте расчёт результата и порядок аргументов. При сравнении объектов проверьте их equals().",
    "Compare expected and actual values. Check the calculation and argument order. For objects, inspect their equals() implementation.",
    "https://stackoverflow.com/questions/13607597",
  ],
  [
    "assertNotEquals",
    "assertNotEquals(java.lang.Object,java.lang.Object)",
    "Значения оказались равны. Проверьте, чем должны различаться входные данные или результат операции.",
    "The values compared equal. Check which input or operation should produce a different result.",
  ],
  [
    "assertSame",
    "assertSame(java.lang.Object,java.lang.Object)",
    "Ожидается ссылка на один и тот же объект. Проверьте, где создаётся новый экземпляр. Для сравнения по значению подходит assertEquals.",
    "Both references must identify the same object. Check where a new instance is created. Use assertEquals when value equality is the contract.",
  ],
  [
    "assertNotSame",
    "assertNotSame(java.lang.Object,java.lang.Object)",
    "Обе ссылки указывают на один объект. Проверьте возврат исходного объекта, кеширование и создание копии.",
    "Both references identify the same instance. Check caching, copying and whether the original object was returned.",
  ],
  [
    "assertTrue",
    "assertTrue(boolean)",
    "Условие вернуло false. Проверьте значения его операндов и ветвь кода, которая их установила.",
    "The condition was false. Inspect its operands and the branch that produced them.",
  ],
  [
    "assertFalse",
    "assertFalse(boolean)",
    "Условие вернуло true. Проверьте, какое состояние должно было исключить этот результат.",
    "The condition was true. Check which state should have prevented that result.",
  ],
  [
    "assertNull",
    "assertNull(java.lang.Object)",
    "Тест ожидал null и получил значение. Проверьте исходное состояние и момент создания объекта.",
    "The test expected null and received a value. Check the initial state and where the object was created.",
  ],
  [
    "assertNotNull",
    "assertNotNull(java.lang.Object)",
    "Тест получил null. Проверьте инициализацию, результат поиска и данные, подготовленные для теста.",
    "The test received null. Check initialization, lookup results and the test fixture.",
  ],
  [
    "assertArrayEquals",
    "assertArrayEquals(java.lang.Object[],java.lang.Object[])",
    "Проверьте длину, порядок и первый различающийся элемент массивов. Если JUnit указывает индекс, начните с него.",
    "Compare array lengths, order and the first differing element. Start at the index reported by JUnit.",
  ],
  [
    "assertIterableEquals",
    "assertIterableEquals(java.lang.Iterable,java.lang.Iterable)",
    "Элементы последовательностей сравниваются в порядке обхода. Проверьте длину, порядок и указанный элемент.",
    "Elements are compared in iteration order. Inspect length, order and the reported element.",
  ],
  [
    "assertLinesMatch",
    "assertLinesMatch(java.util.List,java.util.List)",
    "Сверьте строку вывода с ожидаемой строкой или регулярным выражением. Проверьте порядок строк и маркеры пропуска.",
    "Compare the output line with the expected literal or regular expression. Check ordering and fast-forward markers.",
  ],
  [
    "assertInstanceOf",
    "assertInstanceOf(java.lang.Class,java.lang.Object)",
    "Проверьте фактический класс объекта и источник значения. Для этой проверки подходит экземпляр указанного класса или его подтипа.",
    "Inspect the runtime class and where the value was produced. This check accepts instances of the expected type or a subtype.",
  ],
  [
    "assertThrows.none",
    `assertThrows(java.lang.Class,${executable})`,
    "Блок завершился без ожидаемого исключения. Проверьте входные данные и что проверяемый вызов находится внутри лямбды.",
    "The executable returned normally. Check its input and that the call under test is inside the lambda.",
    exceptionDiscussion,
  ],
  [
    "assertThrows.type",
    `assertThrows(java.lang.Class,${executable})`,
    "Блок выбросил другой тип исключения. Найдите первый вызов, выбросивший исключение, и сверьте его с контрактом метода.",
    "A different exception type was thrown. Find the throwing call and compare it with the method's contract.",
    exceptionDiscussion,
  ],
  [
    "assertThrowsExactly.none",
    `assertThrowsExactly(java.lang.Class,${executable})`,
    "Проверяемый вызов завершился нормально. Воспроизведите путь, который должен выбросить исключение точно указанного класса.",
    "The executable returned normally. Exercise the path that should throw the exact expected class.",
  ],
  [
    "assertThrowsExactly.type",
    `assertThrowsExactly(java.lang.Class,${executable})`,
    "Ожидается точное совпадение класса исключения. Проверьте фактический тип. Если контракт допускает подтипы, используйте assertThrows.",
    "The exception must have the exact expected class. Inspect the actual type. Use assertThrows if the contract permits subclasses.",
  ],
  [
    "assertDoesNotThrow",
    `assertDoesNotThrow(${executable})`,
    "Проверяемый вызов выбросил исключение. Найдите исходную причину и проверьте состояние, подготовленное тестом.",
    "The executable threw an exception. Inspect its original cause and the state prepared by the test.",
  ],
  [
    "assertTimeout",
    `assertTimeout(java.time.Duration,${executable})`,
    "Операция завершилась позже установленного срока. Проверьте ожидание ввода, блокировки и длительность самой операции.",
    "The operation finished after the time limit. Inspect blocking I/O, locks and the duration of the operation.",
  ],
  [
    "assertTimeoutPreemptively",
    `assertTimeoutPreemptively(java.time.Duration,${executable})`,
    "Истёк срок выполнения в отдельном потоке. Проверьте блокирующий вызов, обработку прерывания и зависимость кода от ThreadLocal.",
    "The time limit elapsed in a separate thread. Check blocking calls, interruption handling and ThreadLocal-dependent state.",
  ],
  [
    "assertAll",
    `assertAll(${executable}...)`,
    "В группе есть упавшие проверки. Раскройте сообщения отдельных проверок и найдите общую причину в данных теста.",
    "One or more grouped assertions failed. Inspect the individual messages and check whether they share a fixture problem.",
  ],
  [
    "fail",
    "fail(java.lang.String)",
    "Тест явно вызвал fail(). Проверьте, почему выполнение дошло до ветви, которую тест считает ошибочной.",
    "The test explicitly called fail(). Check why execution reached this failure branch.",
  ],
];

export const junitRules = new Map(
  entries.map(
    ([code, anchor, ru, en, discussion]) =>
      [code, { ru, en, url: assertions + "#" + anchor, discussion }] as const,
  ),
);

const writing = "https://docs.junit.org/6.1.3/writing-tests/";
const params = "parameterized-classes-and-tests.html";
type EngineRule = [
  code: string,
  pattern: RegExp,
  page: string,
  ru: string,
  en: string,
  discussion?: string,
];
const engineRules: EngineRule[] = [
  [
    "resolver-missing",
    /^No ParameterResolver registered for parameter /,
    "dependency-injection-for-constructors-and-methods.html",
    "JUnit не нашёл источник значения для параметра. Проверьте аннотацию теста. Для набора входных данных используйте @ParameterizedTest с источником, для внедрения объекта зарегистрируйте подходящий ParameterResolver.",
    "JUnit could not supply a parameter. Check the test annotation. For input data use @ParameterizedTest with an argument source. For an injected object register a matching ParameterResolver.",
    "https://stackoverflow.com/questions/51867650",
  ],
  [
    "resolver-competing",
    /^Discovered multiple competing ParameterResolvers for parameter /,
    "dependency-injection-for-constructors-and-methods.html",
    "Несколько расширений поддерживают один параметр. Уточните условия supportsParameter или регистрацию расширений, чтобы значение поставляло одно расширение.",
    "More than one extension supports this parameter. Narrow supportsParameter or the registered extensions so one resolver supplies it.",
  ],
  [
    "arguments-source-missing",
    /configure at least one arguments source for this @ParameterizedTest/,
    params,
    "Тест объявлен параметризованным. Добавьте источник нужной формы, например @ValueSource для одного значения или @MethodSource для нескольких аргументов.",
    "The parameterized test has no argument source. Add a suitable source, such as @ValueSource for individual values or @MethodSource for argument tuples.",
  ],
  [
    "arguments-empty",
    /configure at least one set of arguments for this @ParameterizedTest/,
    params,
    "Источник не дал ни одного набора аргументов. Проверьте генератор и фильтры. Добавьте набор, на котором тест должен выполниться.",
    "The source produced no argument sets. Check its generator and filters, and supply a case on which the test should run.",
  ],
  [
    "method-source-missing",
    /^Could not find factory method \[/,
    params,
    "Сверьте имя фабрики в @MethodSource с объявлением метода. Для фабрики другого класса проверьте полное имя класса и имя метода после #.",
    "Match the @MethodSource factory name to its declaration. For an external factory check the qualified class and the method name after #.",
  ],
  [
    "method-source-signature",
    /^Could not find valid factory method \[.*invalid candidate/s,
    params,
    "JUnit нашёл одноимённый метод, но его сигнатура не подходит для фабрики. Проверьте возвращаемый поток, коллекцию, массив или другой поддерживаемый тип и параметры метода.",
    "A method with this name exists but its signature is unsuitable as an argument factory. Check the returned stream, collection, array or other supported type and its parameters.",
  ],
  [
    "method-source-static",
    /(?:local factory methods must be static|factory methods within the test class must be static)/i,
    params,
    "Проверьте static у фабрики @MethodSource. Локальная фабрика может быть методом экземпляра при жизненном цикле PER_CLASS. Внешней фабрике требуется static.",
    "Check whether the @MethodSource factory is static. A local instance factory requires the PER_CLASS lifecycle. External factories must be static.",
  ],
  [
    "argument-conversion",
    /Error converting parameter at index \d+: Failed to convert String /,
    params,
    "Значение источника не преобразуется в тип параметра. Сверьте указанную позицию, формат входа и тип. Для своего формата задайте конвертер.",
    "The source value cannot be converted to the parameter type. Check the index, input format and parameter type. Use a converter for a custom format.",
  ],
  [
    "null-primitive",
    /(?:Cannot convert null to primitive|Cannot convert a null reference to primitive)/i,
    params,
    "Источник передал null для примитивного параметра. Если тест проверяет null, используйте объектный тип, например Integer. Если параметр обязателен, передайте значение.",
    "The source supplied null to a primitive parameter. Use a wrapper such as Integer for a null test case, or supply a value when the parameter is required.",
  ],
  [
    "csv-delimiter",
    /delimiter and delimiterString attributes cannot be set simultaneously/i,
    params,
    "В @CsvSource задано два разделителя. Оставьте delimiter для одного символа или delimiterString для строки в соответствии с форматом данных.",
    "Two CSV delimiters are set. Keep delimiter for a single character or delimiterString for a string matching the input format.",
  ],
  [
    "enum-name",
    /Invalid enum constant name\(s\)/,
    params,
    "Сверьте имена в @EnumSource с константами перечисления и выбранным режимом. JUnit приводит допустимые имена в сообщении.",
    "Check the @EnumSource names against the enum constants and its selection mode. JUnit lists the valid names in the message.",
  ],
  [
    "value-source-types",
    /Exactly one type of input must be provided in the @ValueSource annotation/,
    params,
    "В одном @ValueSource выберите один тип значений. Для наборов с несколькими типами воспользуйтесь @CsvSource или @MethodSource.",
    "Choose one input type per @ValueSource. Use @CsvSource or @MethodSource for tuples containing several types.",
  ],
  [
    "repetition-count",
    /@RepeatedTest .*must be declared with a positive 'value'/,
    "repeated-tests.html",
    "Число повторений должно быть положительным. Укажите 1 для однократной проверки или нужное число повторений.",
    "A repeated test needs a positive count. Use 1 to run once or supply the required repetition count.",
  ],
  [
    "template-provider",
    /register at least one TestTemplateInvocationContextProvider/,
    "test-templates.html",
    "Для @TestTemplate нужен зарегистрированный провайдер, поддерживающий этот метод. Проверьте @ExtendWith и supportsTestTemplate.",
    "Register a TestTemplateInvocationContextProvider that supports this method. Check @ExtendWith and supportsTestTemplate.",
  ],
  [
    "dynamic-result",
    /Cannot convert instance of .+ into a Stream:|@TestFactory method .+ must return a single org\.junit\.jupiter\.api\.DynamicNode/,
    "dynamic-tests.html",
    "Проверьте результат @TestFactory. Верните DynamicNode или поддерживаемую последовательность динамических тестов, например Stream<DynamicTest>.",
    "Check the @TestFactory result. Return a DynamicNode or a supported sequence of dynamic tests, such as Stream<DynamicTest>.",
  ],
  [
    "single-constructor",
    /^Class \[.+\] must declare a single constructor/,
    "test-instance-lifecycle.html",
    "JUnit должен выбрать конструктор тестового класса. Оставьте один конструктор и проверьте, как расширения предоставляют его параметры.",
    "JUnit must select a test-class constructor. Keep a single constructor and check how its parameters are supplied.",
  ],
  [
    "lifecycle-static",
    /^@(?:BeforeAll|AfterAll) method .*must be static unless/,
    "test-instance-lifecycle.html",
    "При отдельном экземпляре для каждого теста общий метод @BeforeAll или @AfterAll должен быть static. Для общего экземпляра проверьте, подходит ли классу @TestInstance(PER_CLASS).",
    "With one instance per test, a shared @BeforeAll or @AfterAll method must be static. If a shared instance is intended, consider @TestInstance(PER_CLASS) for the class.",
    "https://stackoverflow.com/questions/64167079",
  ],
];
for (const [key, , page, ru, en, discussion] of engineRules)
  junitRules.set(key, { url: writing + page, ru, en, discussion });

export function junitEngineFailure(
  type: string,
  message: string,
  trace: string,
  source?: {
    jupiter?: boolean;
    factory?: boolean;
    bareParameterized?: boolean;
  },
) {
  if (!/^(?:org\.junit\.jupiter\.|org\.junit\.platform\.commons\.)/.test(type))
    return;
  // Platform exceptions also occur with other engines. A Jupiter method or provider
  // must be identifiable from the report before attributing the failure.
  if (
    !source?.jupiter &&
    !type.startsWith("org.junit.jupiter.") &&
    !/@(?:TestFactory|RepeatedTest|TestTemplate|BeforeAll|AfterAll|ParameterizedTest|ValueSource|org\.junit\.jupiter\.)|\bat (?:[^/\s]+\/+)?org\.junit\.jupiter\./.test(
      message + "\n" + trace,
    )
  )
    return;
  const code = engineRules.find(([, pattern]) => pattern.test(message))?.[0];
  if (code === "arguments-empty" && source?.bareParameterized)
    return "arguments-source-missing";
  if (
    code === "dynamic-result" &&
    !source?.factory &&
    !/org\.junit\.jupiter\.engine\.descriptor\.TestFactoryTestDescriptor/.test(
      trace,
    )
  )
    return;
  return code;
}

export function junitAssertion(method: string, message: string) {
  if (method === "assertThrows" || method === "assertThrowsExactly") {
    if (/to be thrown, but nothing was thrown\./.test(message))
      return method + ".none";
    if (/Unexpected exception type thrown/.test(message))
      return method + ".type";
    return;
  }
  return junitRules.has(method) ? method : undefined;
}
