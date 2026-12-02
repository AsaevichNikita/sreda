export const javacLintManual =
  "https://docs.oracle.com/en/java/javase/21/docs/specs/man/javac.html#examples-of-using-xlint-keys";
export const rawTypesDiscussion = "https://stackoverflow.com/questions/2770321";

// -Xlint keys identify a category. Mention narrower remedies conditionally
// when javac uses the same key for more than one compiler diagnostic.
export const javacWarnings = new Map<string, { ru: string; en: string }>(
  [
    [
      "cast",
      "Приведение сохраняет исходный тип выражения. Уберите указанное приведение и проверьте выбранную перегрузку.",
      "The cast preserves the expression's type. Remove the indicated cast and check overload selection.",
    ],
    [
      "deprecation",
      "Код использует устаревший класс или метод. Откройте его Javadoc и проверьте предложенную замену и различия в поведении.",
      "This code uses a deprecated API. Check its Javadoc for a replacement and any changes in behavior.",
    ],
    [
      "dep-ann",
      "Javadoc помечает объявление тегом @deprecated. Добавьте к самому объявлению аннотацию @Deprecated, чтобы об устаревании узнавали и вызывающие его программы.",
      "The Javadoc declares this API deprecated. Add @Deprecated to the declaration so callers also receive a compiler warning.",
    ],
    [
      "divzero",
      "Целочисленное деление или вычисление остатка с постоянным нулевым делителем завершится ArithmeticException. Исправьте делитель или обработайте ноль до операции.",
      "Integer division or remainder by a constant zero divisor will throw ArithmeticException. Correct the divisor or handle zero before the operation.",
    ],
    [
      "empty",
      "Точка с запятой сразу после if образует пустое тело. Если следующее действие должно зависеть от условия, поместите его в блок if.",
      "A semicolon immediately after if forms an empty body. Put the intended conditional action inside the if block.",
    ],
    [
      "fallthrough",
      "Выполнение может перейти из одной ветви switch в следующую. Если ветви независимы, завершите первую с помощью break, return или используйте ветви со стрелкой.",
      "Execution can continue into the following switch case. For independent cases, end the first with break or return, or use arrow cases.",
    ],
    [
      "finally",
      "Блок finally всегда завершает управление сам. Его return или исключение может заменить результат и скрыть исключение из try. Оставьте в finally освобождение ресурсов и проверьте пути выхода.",
      "The finally block cannot complete normally. Its return or exception can replace a result or hide an exception from try. Keep cleanup there and review all exits.",
    ],
    [
      "lossy-conversions",
      "Составное присваивание неявно приводит результат к типу переменной. Проверьте диапазон и дробную часть, выберите подходящий тип для результата.",
      "Compound assignment implicitly converts the result to the variable's type. Check the range and fractional part and choose a suitable result type.",
    ],
    [
      "rawtypes",
      "У обобщённого типа пропущен аргумент. Укажите тип элементов, например List<String>. Для чтения элементов неизвестного типа подходит List<?>.",
      "A generic type has no type argument. Specify its element type, such as List<String>, or use List<?> to read elements of unknown type.",
    ],
    [
      "removal",
      "API помечен для удаления. Найдите замену в Javadoc этого объявления и проверьте совместимость с версией JDK, на которой запускается приложение.",
      "This API is marked for removal. Find its replacement in the declaration's Javadoc and check compatibility with the runtime JDK.",
    ],
    [
      "serial",
      "Проверьте контракт сериализации отмеченного класса или члена. При сообщении об отсутствующем serialVersionUID задайте private static final long с учётом совместимости с уже сохранёнными объектами.",
      "Check the serialization contract of the indicated class or member. If serialVersionUID is missing, declare a private static final long and account for previously serialized objects.",
    ],
    [
      "static",
      "К статическому члену обращаются через экземпляр. Используйте имя типа. Если выражение экземпляра выполняло полезную работу, сохраните это действие отдельно.",
      "A static member is accessed through an instance. Qualify it with the type name and preserve any necessary side effects of evaluating the instance.",
    ],
    [
      "strictfp",
      "Начиная с Java 17 операции с плавающей точкой всегда имеют строгую семантику. Для этого уровня языка модификатор strictfp можно удалить.",
      "Java 17 and later always use strict floating-point semantics. At this source level the strictfp modifier can be removed.",
    ],
    [
      "synchronization",
      "Монитор берётся у объекта с семантикой значения. Для синхронизации используйте отдельный стабильный объект блокировки, доступный всем участникам этой операции.",
      "This monitor belongs to a value-based object. Synchronize on a dedicated stable lock shared by the participants in this operation.",
    ],
    [
      "text-blocks",
      "Обработка отступов и пробелов текстового блока меняет итоговую строку. Выровняйте отступы и обозначьте значимые конечные пробелы последовательностью \\s.",
      "Text-block indentation or trailing whitespace changes the resulting string. Align the indentation and express significant trailing spaces with \\s.",
    ],
    [
      "this-escape",
      "Ссылка this может стать доступной до завершения конструктора, например через переопределяемый метод. Перенесите публикацию объекта на этап после создания или исключите вызов переопределения.",
      "The object may escape before construction finishes, for example through an overridable method. Publish it after construction or avoid overridable calls during initialization.",
    ],
    [
      "try",
      "Проверьте ресурс, отмеченный компилятором, и время его жизни. Для сообщения о явном close внутри try-with-resources проверьте, можно ли оставить закрытие самому блоку.",
      "Review the indicated resource and its lifetime. If javac reports an explicit close inside try-with-resources, check whether the block can perform the close itself.",
    ],
    [
      "unchecked",
      "Компилятор не может проверить параметризованный тип операции. Передавайте параметр типа от источника данных до места использования. При чтении неизвестных данных проверяйте элементы отдельно.",
      "The compiler cannot verify the operation's generic type. Carry type parameters from the source to the use site. When reading unknown data, validate its elements individually.",
    ],
    [
      "varargs",
      "Массив аргументов обобщённого типа может нарушить типобезопасность. Проверьте передачу массива наружу и запись в него. При необходимости принимайте типизированную коллекцию.",
      "The generic varargs array may cause heap pollution. Check writes and whether the array escapes the method. Consider accepting a typed collection.",
    ],
  ].map(([key, ru, en]) => [key, { ru, en }]),
);
