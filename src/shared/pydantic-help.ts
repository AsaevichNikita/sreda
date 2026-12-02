// The catalogue supplies the versioned reference and its original explanation.
// These actions describe changes to the input or model contract where appropriate.
const groups: [string, string, string][] = [
  [
    "missing",
    "Обязательное поле отсутствует. Сверьте имя и alias с входными данными. Если поле действительно необязательное, задайте ему подходящее значение по умолчанию.",
    "Supply the required field using its accepted name or alias, or define a default if omission is part of the contract.",
  ],
  [
    "extra_forbidden",
    "Модель отклоняет неизвестное поле. Проверьте его написание и используемую версию схемы. Меняйте extra только если контракт допускает дополнительные поля.",
    "Check the unexpected field name and schema version. Change extra only when the contract accepts additional fields.",
  ],
  [
    "bool_parsing bool_type",
    "Проверьте значение логического поля. Передайте true или false в JSON, True или False в Python. В строгом режиме строковые обозначения не подходят.",
    "Supply a boolean value. In strict mode use a real boolean instead of a string or number.",
  ],
  [
    "int_parsing int_type int_from_float",
    "Для поля требуется целое число. Проверьте разделитель и дробную часть. В строгом режиме передайте число соответствующего типа.",
    "Supply an integer and check the input format. Preserve fractional information if it belongs in the model.",
  ],
  [
    "int_parsing_size",
    "Последовательность цифр слишком длинна для преобразования в int. Проверьте источник данных. Идентификатор, с которым не выполняют арифметику, можно описать как строку.",
    "Check the digit count and data source. For a nonnumeric identifier, consider a string field.",
  ],
  [
    "float_parsing float_type finite_number",
    "Проверьте числовой формат и значение. Для FiniteFloat и полей с запретом бесконечности передайте конечное число.",
    "Check the numeric format. A finite-only field requires a number other than infinity or NaN.",
  ],
  [
    "decimal_parsing decimal_type",
    "Для Decimal передайте десятичное число или допустимую строку с ним. Проверьте единицы и десятичный разделитель.",
    "Supply a decimal number or supported numeric string. Check the decimal separator and units.",
  ],
  [
    "decimal_max_digits decimal_max_places decimal_whole_digits",
    "Сверьте количество значащих цифр, разрядов до точки и знаков после неё с max_digits и decimal_places. Округляйте только по правилам предметной области.",
    "Check the total digits, integer digits and scale against max_digits and decimal_places before applying any rounding.",
  ],
  [
    "greater_than greater_than_equal less_than less_than_equal multiple_of",
    "Сверьте значение и единицы с ограничением поля в сообщении. Для границы диапазона проверьте, допускается ли равенство. Для multiple_of проверьте кратность.",
    "Compare the value and units with the reported bound or multiple. Check whether equality at the boundary is allowed.",
  ],
  [
    "fraction_parsing fraction_type",
    "Передайте Fraction или поддерживаемое представление дроби, например строку '3/7'. Знаменатель должен отличаться от нуля.",
    "Supply a Fraction or supported fraction representation such as '3/7', with a nonzero denominator.",
  ],
  [
    "complex_str_parsing complex_type",
    "Для комплексного числа проверьте запись действительной и мнимой частей, например 1+2j. В JSON передавайте такую запись строкой.",
    "Use a valid complex number or a string such as '1+2j'. JSON represents this form as a string.",
  ],
  [
    "string_type string_unicode string_not_ascii",
    "Сверьте тип и кодировку текста. Байты должны декодироваться в строку. Для поля с ascii_only используйте допустимый набор символов или пересмотрите ограничение модели.",
    "Check the text type and encoding. Check the allowed character set when ascii_only is enabled.",
  ],
  [
    "string_too_short string_too_long string_pattern_mismatch",
    "Проверьте длину и шаблон поля. Сопоставьте входную строку с min_length, max_length или pattern, указанным в модели.",
    "Check the field's min_length, max_length or pattern against the input string.",
  ],
  [
    "bytes_type bytes_too_short bytes_too_long bytes_invalid_encoding",
    "Проверьте бинарный тип, длину после декодирования и режим val_json_bytes. Например, hex требует пары шестнадцатеричных цифр на байт.",
    "Check the binary type, decoded length and val_json_bytes encoding. Hex encoding needs two hexadecimal digits per byte.",
  ],
  [
    "date_parsing date_type date_from_datetime_parsing datetime_parsing datetime_type datetime_from_date_parsing time_parsing time_type time_delta_parsing time_delta_type",
    "Проверьте формат поля даты, времени или длительности. Для календарной даты подойдёт 2026-01-31, для времени — 14:30:00, для длительности — PT2M. Учитывайте строгий режим и способ передачи данных.",
    "Match the format to the field: calendar date, time, datetime or duration. Check strict mode and whether the input is JSON or a Python object.",
  ],
  [
    "date_from_datetime_inexact",
    "При преобразовании datetime в date потерялось бы ненулевое время. Передайте календарную дату или явно выберите дату в нужном часовом поясе.",
    "A conversion to date would discard a non-midnight time. Supply a date or explicitly extract it in the intended time zone.",
  ],
  [
    "date_future datetime_future date_past datetime_past",
    "Сверьте значение с текущей датой или временем валидации. Future требует будущего значения, Past — прошедшего. Для значений около границы проверьте часовой пояс.",
    "Compare the value with the validation time and the required past or future direction. Check the time zone at the boundary.",
  ],
  [
    "timezone_aware timezone_naive datetime_object_invalid",
    "Проверьте требование к часовому поясу. Для aware нужен работающий tzinfo с корректным utcoffset(), для naive — значение без часового пояса.",
    "Check whether the field expects an aware or naive datetime. An aware datetime needs a working tzinfo and utcoffset().",
  ],
  [
    "uuid_parsing uuid_type uuid_version",
    "Передайте UUID или допустимую запись идентификатора. Если поле объявлено как UUID4 или другой версионный тип, сверьте версию самого идентификатора.",
    "Supply a valid UUID of the version declared by the field.",
  ],
  [
    "url_type url_parsing url_scheme url_too_long url_syntax_violation",
    "Сверьте адрес с типом поля, допустимой схемой и пределом длины. В строгом режиме проверьте написание разделителей и пробелы в исходной строке.",
    "Check the URL syntax, scheme, length and strict-mode requirements against the declared URL type.",
  ],
  [
    "list_type tuple_type set_type frozen_set_type deque_type iterable_type too_short too_long",
    "Проверьте форму коллекции и допустимое число элементов. В строгом режиме передайте сам тип коллекции, объявленный в поле.",
    "Check the collection kind and its item count. In strict mode supply the declared collection type.",
  ],
  [
    "dict_type ordered_dict_type counter_type frozen_dict_type invalid_key",
    "Для этого поля проверьте отображение ключей в значения. У полей модели ключи должны быть строками. Для Counter значения задают количества.",
    "Check the mapping and its keys. Model field names must be strings, and Counter values represent counts.",
  ],
  [
    "mapping_type iteration_error get_attribute_error",
    "Получение данных из объекта завершилось исключением. Проверьте указанный атрибут, items() или итератор и воспроизведите его чтение до передачи данных валидатору.",
    "Read the reported property, mapping items or iterator separately to identify and fix the exception from the data source.",
  ],
  [
    "set_item_not_hashable",
    "Элемент множества должен быть хешируемым. Проверьте вложенный список, словарь или изменяемый объект в переданной коллекции.",
    "Supply hashable set elements. Check for nested lists, dictionaries or mutable objects.",
  ],
  [
    "enum literal_error",
    "Сверьте переданное значение с вариантами Enum или Literal, перечисленными в сообщении. Проверьте регистр и тип значения.",
    "Use one of the declared enum or literal values and check its case and type.",
  ],
  [
    "none_required",
    "Поле допускает только None. Для JSON передайте null. Если у поля должны быть и другие значения, проверьте его аннотацию.",
    "Supply None (null in JSON), or change the annotation if other values should be accepted.",
  ],
  [
    "ellipsis_error",
    "Аннотация требует объект Ellipsis. Передайте многоточие (...) в Python или измените контракт поля, если к нему поступают обычные данные.",
    "Supply Python's Ellipsis singleton (...) or change the field contract to accept ordinary data.",
  ],
  [
    "missing_sentinel_error",
    "Аннотация поля ожидает служебный объект MISSING. Проверьте импорт и способ обозначения отсутствующего значения. Значение None имеет другой смысл.",
    "Use the MISSING sentinel for this field and check how the caller represents absence.",
  ],
  [
    "json_type json_invalid",
    "Для Json-поля или model_validate_json передайте корректный JSON-текст либо байты. Если объект уже разобран, используйте вход модели для Python-данных.",
    "Supply valid JSON text or bytes. Use the Python-object validation entry point when the data is already decoded.",
  ],
  [
    "callable_type arguments_type",
    "Если поле объявлено Callable, передайте вызываемый объект. При валидации аргументов функции передайте позиционные и именованные значения в поддерживаемой форме.",
    "For Callable fields supply a callable. For function validation, supply positional or keyword arguments in the supported container.",
  ],
  [
    "is_instance_of is_subclass_of needs_python_object",
    "Проверьте, требуется ли экземпляр или сам класс. Ссылку на класс передайте как Python-объект. Для JSON предусмотрите явное отображение строкового идентификатора в разрешённый класс.",
    "Check whether the contract expects an instance or a class. For JSON, explicitly map a supported identifier to an allowed class.",
  ],
  [
    "model_type model_attributes_type dataclass_type dataclass_exact_type named_tuple_type",
    "Проверьте тип вложенного объекта и его поля. В строгом режиме dataclass может требовать экземпляр нужного класса. Для чтения атрибутов обычного объекта проверьте from_attributes.",
    "Check the nested model or dataclass input shape, strict-mode instance requirements and from_attributes configuration.",
  ],
  [
    "frozen_field frozen_instance no_such_attribute",
    "Проверьте имя поля и допустимость присваивания. Для неизменяемой модели создайте новый валидный экземпляр с нужными значениями.",
    "Check the field name and whether assignment is allowed. Construct a new validated instance when the model is immutable.",
  ],
  [
    "recursion_loop recursion_depth_exceeded circular-reference-schema",
    "Найдите повторную ссылку или чрезмерно глубокую ветвь. Для рекурсивного типа задайте конечный вариант. В данных замените обратные ссылки идентификаторами, если это допускает контракт.",
    "Check cycles and nesting depth. Give recursive schemas a terminating alternative and use identifiers for back-references where appropriate.",
  ],
  [
    "default_factory_not_called",
    "Фабрика значения зависит от ранее проверенных полей. Сначала исправьте их исходные ошибки, затем проверьте имя и порядок полей, которые читает фабрика.",
    "Correct the earlier field errors before checking the name and order of fields consumed by the default factory.",
  ],
  [
    "union_tag_not_found",
    "Во входном объекте отсутствует признак, по которому выбирается модель. Проверьте имя и вложенность discriminator и передайте это поле вместе с остальными данными.",
    "Supply the discriminator at the object level where the union expects it, using the configured field name or alias.",
  ],
  [
    "union_tag_invalid",
    "Поле-дискриминатор найдено, но его значение не соответствует ни одному варианту. Сверьте значение с Literal или Tag в объявлениях моделей.",
    "Compare the supplied discriminator with the Literal or Tag values declared for the union variants.",
  ],
  [
    "missing_argument missing_keyword_only_argument missing_positional_only_argument multiple_argument_values unexpected_keyword_argument unexpected_positional_argument",
    "Сверьте вызов с сигнатурой функции. Аргументы до / передаются позиционно, после * — по имени. Каждый обязательный аргумент должен получить ровно одно значение.",
    "Match the call to the signature, including / and *. Supply each required parameter once in its supported position or by keyword.",
  ],
  [
    "assertion_error value_error",
    "Проверка внутри пользовательского валидатора отклонила значение. Найдите условие, вызвавшее AssertionError или ValueError, и сверьте его с данными и контрактом поля.",
    "Inspect the user validator's assertion or ValueError and check the input against its actual condition.",
  ],
  [
    "undefined-annotation class-not-fully-defined unevaluable-type-annotation",
    "Проверьте имя типа в аннотации и область видимости при построении модели. Импортируйте или объявите тип. Если имя поля скрывает тип, используйте псевдоним импорта. Для отложенных ссылок после объявления типов вызовите model_rebuild().",
    "Resolve the referenced type in the model's namespace. Use an import alias for a shadowed name, and rebuild forward references after the types exist.",
  ],
  [
    "base-model-instantiated",
    "Объявите собственный класс с полями и наследованием от BaseModel. Создавайте экземпляр этого класса.",
    "Declare a BaseModel subclass with the required fields and instantiate that subclass.",
  ],
  [
    "dataclass-on-model",
    "Выберите один способ объявления модели. Уберите декоратор dataclass у наследника BaseModel или объявите отдельный dataclass с типизированными полями.",
    "Remove the dataclass decorator from the BaseModel subclass or declare a separate dataclass with typed fields.",
  ],
  [
    "model-field-missing-annotation model-field-overridden",
    "Укажите тип поля, например count: int = 2, в том числе при переопределении поля родительской модели. Для атрибута класса используйте ClassVar.",
    "Annotate the field, including overrides of inherited fields. Use ClassVar for a class-only attribute.",
  ],
  [
    "model-config-invalid-field-name",
    "Имя model_config зарезервировано для конфигурации. Назовите поле иначе. Если внешний формат требует этот ключ, проверьте использование alias.",
    "Rename the field because model_config is reserved. Consider a field alias when the external format requires that key.",
  ],
  [
    "root-model-extra",
    "RootModel хранит одно корневое значение. Уберите параметр extra из его конфигурации. Для объекта с именованными и дополнительными полями подойдёт BaseModel.",
    "Remove extra from the RootModel configuration. For an object with named and extra fields use a BaseModel schema.",
  ],
  [
    "config-both",
    "Настройки заданы одновременно через Config и model_config. Объедините нужные значения в model_config и проверьте итоговое поведение модели.",
    "Merge Config and model_config into a single configuration and verify its behavior.",
  ],
  [
    "with-config-on-model type-adapter-config-unused",
    "Тип модели сам управляет конфигурацией. Перенесите параметры с with_config или TypeAdapter в model_config этой модели.",
    "Put configuration on the model type itself instead of passing it through with_config or the surrounding TypeAdapter.",
  ],
  [
    "validate-by-alias-and-name-false",
    "Оба способа передать поле выключены. Включите validate_by_name или validate_by_alias в зависимости от формата входных данных.",
    "Enable validate_by_name or validate_by_alias to accept the corresponding input keys.",
  ],
  [
    "custom-json-schema",
    "Класс переопределяет устаревший способ настройки JSON-схемы. Для Pydantic 2 проверьте __get_pydantic_json_schema__ и вызов обработчика схемы.",
    "Migrate the JSON schema customization to the Pydantic 2 hook __get_pydantic_json_schema__.",
  ],
  [
    "invalid-for-json-schema",
    "Тип поля нельзя напрямую выразить в JSON-схеме. Определите его внешнее представление или отделите исполняемые объекты от модели обмена.",
    "Provide a JSON schema representation for the field or separate runtime-only objects from the exchange model.",
  ],
  [
    "json-schema-already-used",
    "Экземпляр GenerateJsonSchema уже построил схему. Для следующей независимой генерации создайте новый экземпляр.",
    "Create a fresh GenerateJsonSchema instance for the next independent generation.",
  ],
  [
    "schema-for-unknown-type",
    "Проверьте аннотацию типа. Для собственного класса задайте способ валидации через __get_pydantic_core_schema__. Если требуется лишь проверка экземпляра, рассмотрите arbitrary_types_allowed.",
    "Check the annotation and define the custom type's core schema. Consider arbitrary_types_allowed when an instance check is sufficient.",
  ],
  [
    "invalid-annotated-type",
    "Метаданные Annotated не применимы к этому типу. Например, проверке FutureDate требуется дата. Согласуйте базовый тип и ограничение.",
    "Apply the Annotated constraint to a compatible base type, such as a date for FutureDate.",
  ],
  [
    "create-model-field-definitions create-model-namespace",
    "В create_model поле можно описать парой (тип, значение по умолчанию). Проверьте, что имя поля не повторяется в __namespace__ и не подменяет служебный атрибут модели.",
    "Check create_model field tuples and __namespace__ for duplicate or reserved names.",
  ],
  [
    "decorator-invalid-fields decorator-missing-arguments decorator-missing-field",
    "Передайте field_validator или field_serializer строковые имена существующих полей отдельными аргументами. Для настройки наследования проверьте назначение check_fields.",
    "Pass existing field names as separate string arguments to field_validator or field_serializer. Check check_fields for intentionally inherited fields.",
  ],
  [
    "validator-instance-method validator-signature validator-v1-signature validator-field-config-info validator-input-type root-validator-pre-skip",
    "Сверьте сигнатуру и режим валидатора с версией Pydantic. Для field_validator проверьте cls, значение и необязательный info. При переносе старого root_validator проверьте model_validator и порядок вызова.",
    "Check the validator signature and mode. For V2 field validators check cls, value and optional info. Review execution order when migrating root_validator.",
  ],
  [
    "field-serializer-signature model-serializer-signature model-serializer-instance-method multiple-field-serializers",
    "Проверьте сигнатуру plain или wrap и регистрацию сериализатора. model_serializer работает с экземпляром. Для одного поля оставьте один сериализатор и проверьте его результат через model_dump().",
    "Check plain or wrap signatures and registrations. Model serializers receive an instance. Use a single serializer per field and verify model_dump().",
  ],
  [
    "discriminator-alias discriminator-alias-type discriminator-needs-literal discriminator-no-field discriminator-validator callable-discriminator-no-tag",
    "Проверьте каждую ветвь объединения. Для строкового discriminator нужно общее поле с согласованным alias и значениями Literal. Для вызываемого дискриминатора задайте Tag у каждой ветви. Сохраните значение признака до выбора ветви.",
    "Check all union variants for a common discriminator field, compatible aliases and Literal values. For callable discriminators tag every choice and preserve the tag until dispatch.",
  ],
  [
    "dataclass-init-false-extra-allow clashing-init-and-init-var",
    "Проверьте параметры поля dataclass. init=False исключает его из конструктора. Сверьте с этим init_var и политику extra у класса.",
    "Check dataclass field initialization, init_var and the class extra policy for compatible settings.",
  ],
  [
    "import-error removed-kwargs",
    "Сверьте импорт или аргумент с руководством по миграции на Pydantic 2. Например, у Field шаблон строки задаётся через pattern.",
    "Check imports and keyword arguments against the Pydantic 2 migration guide. For a Field string pattern use pattern.",
  ],
  [
    "typed-dict-version",
    "Для Python раньше 3.12 импортируйте TypedDict из typing_extensions и проверьте версию интерпретатора проекта.",
    "On Python before 3.12 use typing_extensions.TypedDict and check the project interpreter.",
  ],
  [
    "overlapping-unpack-typed-dict unpack-typed-dict validate-call-type invalid-self-type",
    "Проверьте тип и сигнатуру вызываемого объекта. Для **kwargs с Unpack нужен TypedDict с подходящими ключами. Self должен относиться к поддерживаемому объявлению класса.",
    "Validate a supported callable, use a TypedDict for Unpack on keyword arguments, and bind Self to a supported class declaration.",
  ],
];
export const pydanticAdvice = new Map(
  groups.flatMap(([codes, ru, en]) =>
    codes.split(" ").map((code) => [code, { ru, en }] as const),
  ),
);
export const discriminatorDiscussion =
  "https://stackoverflow.com/questions/77170542";
