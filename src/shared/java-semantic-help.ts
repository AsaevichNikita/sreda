function problem(section: string, ru: string, en: string, discussion?: string) {
  const chapter = section.split(".")[0];
  return {
    ru,
    en,
    url:
      "https://docs.oracle.com/javase/specs/jls/se21/html/jls-" +
      chapter +
      ".html#jls-" +
      section,
    discussion: discussion
      ? "https://stackoverflow.com/questions/" + discussion
      : undefined,
  };
}

const javaActionNames: Record<string, string> = {
  "Add return statement": "Добавить return",
  "Change return type to 'void'": "Изменить тип результата на void",
  "Remove '@Override' annotation": "Убрать аннотацию @Override",
  "Add unimplemented methods": "Реализовать недостающие методы",
  "Add throws declaration": "Добавить исключение в throws",
};
export function javaActionTitle(title: string, locale: "ru" | "en") {
  if (locale === "en") return title;
  if (Object.hasOwn(javaActionNames, title)) return javaActionNames[title];
  const modifier = /^Remove 'final' modifier of (.+)$/.exec(title);
  return modifier ? "Убрать final у " + modifier[1] : title;
}

// Numeric IProblem codes from the Eclipse compiler shipped with JDT LS.
export const javaSemanticHelp: Record<string, ReturnType<typeof problem>> = {
  "16777524": problem(
    "8.1.1",
    "Модификатор abstract предполагает реализацию в подклассе, а final запрещает подклассы. Оставьте модификатор, соответствующий назначению класса.",
    "An abstract class is designed for subclassing, while final forbids subclasses. Retain the modifier that reflects the class design.",
  ),
  "603979889": problem(
    "8.4.3.1",
    "Абстрактный метод заканчивается точкой с запятой. Чтобы оставить тело, измените объявление на конкретный метод. В интерфейсе для реализации может подойти default.",
    "An abstract method ends with a semicolon. To retain a body, make the declaration a concrete method. In an interface, a default method may fit.",
  ),
  "603979883": problem(
    "8.4.7",
    "В объявлении конкретного метода отсутствует тело. Добавьте блок реализации или объявите метод abstract в типе, где это разрешено.",
    "A concrete method needs a body. Supply an implementation block or declare it abstract in a type that permits abstract methods.",
  ),
  "603979888": problem(
    "8.4.3.4",
    "Метод native получает реализацию из внешней библиотеки и завершается точкой с запятой. Для реализации на Java уберите native.",
    "A native method is implemented outside Java and ends with a semicolon. Remove native if the body is implemented in Java.",
  ),
  "16777530": problem(
    "8.1.5",
    "Один и тот же интерфейс перечислен несколько раз среди непосредственных предков. Сохраните одно вхождение и проверьте имена импортированных интерфейсов.",
    "The same interface appears more than once among the direct supertypes. Keep one entry and check the names of imported interfaces.",
  ),
  "16777533": problem(
    "8.1.4",
    "Цепочка предков приводит обратно к исходному типу. Проследите extends и implements и уберите зависимость, замыкающую цикл.",
    "The supertype chain leads back to the original type. Follow extends and implements and remove the link that closes the cycle.",
  ),
  "16777528": problem(
    "8.1.4",
    "В extends обычного класса требуется класс-родитель. Для реализации интерфейса перечислите его в implements и реализуйте необходимые методы.",
    "A class extends a superclass. List an interface under implements and implement its required methods.",
  ),
  "16777531": problem(
    "8.1.5",
    "В этом списке предков разрешены интерфейсы. Если нужен класс-родитель, укажите его в extends класса. У интерфейса предками могут быть только другие интерфейсы.",
    "This supertype list accepts interfaces. Put a superclass in the class's extends clause. An interface can extend only other interfaces.",
  ),
  "33554772": problem(
    "8.3",
    "В одном типе объявлено несколько полей с одинаковым именем. Проверьте их назначение, объедините объявления или переименуйте одно поле и его использования.",
    "A type declares multiple fields with the same name. Consolidate the declarations or rename one field and the references intended for it.",
  ),
  "536870967": problem(
    "6.4",
    "Имя локальной переменной уже занято в пересекающейся области видимости. Для изменения имеющейся переменной используйте присваивание. Для другого значения выберите отдельное имя.",
    "A local name is already in scope. Assign to the existing variable if updating it, or give the separate value a different name.",
  ),
  "67109219": problem(
    "8.4.2",
    "Совпали сигнатуры объявлений. Имена параметров и тип результата сами по себе не образуют перегрузку. Проверьте типы параметров и объедините или переименуйте объявления.",
    "The declarations have the same signature. Parameter names or the result type alone do not distinguish an overload. Check the parameter types, then consolidate or rename the declarations.",
  ),
  "536870968": problem(
    "8.4.1",
    "Параметрам одного объявления нужны разные имена. Переименуйте один параметр и используйте в теле имя того аргумента, который требуется в этом месте.",
    "Parameters in one declaration need distinct names. Rename one parameter and use the intended parameter name in the body.",
  ),
  "134217868": problem(
    "8.8.9",
    "Сгенерированный конструктор подкласса вызывает super() без аргументов. Добавьте явный конструктор, который передаст подходящие аргументы доступному конструктору родителя.",
    "The generated subclass constructor calls super() with no arguments. Declare a constructor that passes suitable arguments to an accessible superclass constructor.",
  ),
  "134217858": problem(
    "15.9.3",
    "Не найден конструктор с таким набором аргументов. Сверьте тип, порядок и количество аргументов с объявленными конструкторами.",
    "No constructor matches these arguments. Compare their types, order and number with the declared constructors.",
  ),
  "33554503": problem(
    "6.6",
    "Поле существует, но его модификатор доступа запрещает обращение из этого места. Используйте доступный метод владельца поля или пересмотрите границу доступа.",
    "The field exists but its access level prevents this use. Use an accessible operation on the owning object or reconsider the intended access boundary.",
  ),
  "67109273": problem(
    "8.4.8.3",
    "Переопределение сужает доступ к унаследованному методу. Сохраните исходный или более широкий уровень доступа, например public для метода интерфейса.",
    "The override reduces the inherited method's visibility. Keep the same or wider access, such as public when implementing a public interface method.",
  ),
  "67109268": problem(
    "8.4.8.3",
    "Тип результата переопределения несовместим с родительским методом. Сохраните его тип или используйте допустимый подтип для ссылочного результата.",
    "The overriding return type is incompatible. Keep the inherited type or use an allowed covariant subtype for a reference return value.",
  ),
  "67109266": problem(
    "8.4.8.3",
    "Переопределение объявляет проверяемое исключение шире контракта предка. Обработайте исключение внутри метода или укажите допустимый тип из родительского контракта.",
    "The override declares a checked exception outside the inherited contract. Handle it inside the method or narrow its declaration to an allowed exception type.",
  ),
  "67109270": problem(
    "8.4.8.1",
    "Родительский метод static вызывается через тип. Метод экземпляра с такой сигнатурой конфликтует с ним. Выберите другое имя или согласуйте вид метода с контрактом предка.",
    "The inherited static method belongs to the type. An instance method with the same signature conflicts with it. Rename the method or align the declarations.",
  ),
  "67109271": problem(
    "8.4.8.2",
    "Статическое объявление конфликтует с унаследованным методом экземпляра. Для переопределения уберите static. Для отдельной операции класса выберите другое имя.",
    "A static declaration clashes with an inherited instance method. Remove static to override it, or use a different name for a separate class operation.",
  ),
  "67108979": problem(
    "15.12.2",
    "Аргументы вызова не подходят доступной сигнатуре. Сравните фактические типы и порядок аргументов с параметрами, включая параметры с переменным числом аргументов.",
    "The call arguments do not match the available signature. Compare argument types and order with the parameters, including any variable-arity parameter.",
  ),
  "67108966": problem(
    "15.12.2.5",
    "Несколько перегрузок подходят вызову. Уточните тип аргумента, например объявите тип для значения null, или выберите API с однозначной сигнатурой.",
    "More than one overload fits this invocation. Make the argument type explicit, for example by typing a null argument, or choose an unambiguous API.",
  ),
  "33554506": problem(
    "8.3.1.1",
    "Поле принадлежит экземпляру. В статическом контексте обратитесь к полю через нужный объект или перенесите операцию в метод экземпляра.",
    "The field belongs to an instance. Access it through the intended object in a static context or move the operation into an instance method.",
  ),
  "603979977": problem(
    "15.12.3",
    "Для вызова метода экземпляра нужен объект. Используйте ссылку на него или пересмотрите статический контекст вызывающего кода.",
    "An instance method needs a receiver. Call it on the intended object or reconsider the static context of the caller.",
  ),
  "33554512": problem(
    "8.3.1.2",
    "Присваивание полю final в этом месте запрещено. Для пустого final-поля предусмотрите однократную инициализацию при создании объекта или класса.",
    "This assignment to a final field is not permitted. Arrange for a blank final field to be initialized exactly once during instance or class initialization.",
  ),
  "33554513": problem(
    "8.3.1.2",
    "Поле final требует значения до окончания инициализации. Для поля экземпляра проверьте каждый конструктор. Полю интерфейса нужен инициализатор в объявлении.",
    "A final field needs a value before initialization completes. For an instance field, check every constructor. An interface field needs an initializer in its declaration.",
  ),
  "536871062": problem(
    "15.10.3",
    "Операция с индексом в квадратных скобках требует массив. Проверьте тип выражения слева. Для коллекции используйте операцию доступа её API.",
    "Square-bracket indexing requires an array. Check the type on the left. For a collection, use its access operation.",
  ),
  "536871071": problem(
    "15.10.1",
    "При создании массива укажите размер хотя бы первого измерения или перечислите значения в инициализаторе.",
    "An array creation needs at least an initial dimension length or an initializer containing its elements.",
  ),
  "536871070": problem(
    "15.10.1",
    "При перечислении значений в инициализаторе размер выводится автоматически. Оставьте квадратные скобки пустыми или создайте массив по размеру и заполните его отдельно.",
    "An initializer determines the array length. Leave the brackets empty or create a sized array and fill it separately.",
  ),
  "33554502": problem(
    "15.11.1",
    "У объявленного типа получателя не найдено указанное поле. Сверьте имя и тип. Например, длина массива доступна как length, а коллекция обычно предоставляет метод size().",
    "The declared receiver type has no field with this name. Check its spelling and type. Arrays expose length, while collections typically provide a size() method.",
  ),
  "536871072": problem(
    "15",
    "Оператор не определён для типов этих операндов. Проверьте тип каждого выражения и выберите подходящую операцию или явное преобразование значения.",
    "The operator is not defined for these operand types. Inspect each expression's type and choose a supported operation or an explicit value conversion.",
  ),
  "16777372": problem(
    "5.5",
    "Между исходным и целевым типом невозможно такое приведение. Если нужно преобразовать значение, используйте конструктор или метод преобразования подходящего типа.",
    "This cast is not permitted between the source and target types. If the value needs converting, use a suitable conversion method or constructor.",
  ),
  "67108978": problem(
    "15.12.1",
    "У примитивного значения нет методов экземпляра. Используйте оператор, статический метод класса-обёртки или объект нужного типа.",
    "A primitive value has no instance methods. Use an operator, a static wrapper method or an object of the required type.",
  ),
  "1610612959": problem(
    "15.26",
    "Слева от присваивания требуется переменная, поле или элемент массива. Перенесите вычисление вправо и выберите место для результата.",
    "An assignment needs a variable, field or array element on the left. Move the calculation to the right and choose a destination for its result.",
  ),
  "67108970": problem(
    "15.12.3",
    "Вызов метода void используется как значение. Вызовите его отдельной инструкцией или используйте метод, который действительно возвращает нужный результат.",
    "A void method call is used where a value is required. Invoke it as a statement or use an operation that returns the intended result.",
  ),
  "67108969": problem(
    "14.17",
    "Метод void может завершиться инструкцией return без значения. Если вызывающему коду нужен результат, согласуйте объявленный тип метода со всеми путями возврата.",
    "A void method can return without a value. If callers need a result, give the method a return type and check all return paths.",
  ),
  "536871084": problem(
    "14.15",
    "Для break нужен охватывающий цикл, switch или подходящая метка. Для выхода из метода используйте return с учётом типа результата.",
    "A break needs an enclosing loop, switch, or suitable label. To leave the method, use a return consistent with its result type.",
  ),
  "536871085": problem(
    "14.16",
    "continue начинает следующую итерацию охватывающего цикла. Проверьте положение тела цикла и фигурные скобки вокруг этой инструкции.",
    "A continue starts the next iteration of an enclosing loop. Check the loop body and the surrounding braces.",
  ),
  "536871086": problem(
    "14.7",
    "Целевая метка отсутствует среди охватывающих инструкций. Сверьте написание метки и область, в которой она объявлена.",
    "The target label is not on an enclosing statement. Check the label spelling and the scope in which it was declared.",
  ),
  "536871078": problem(
    "14.11.1",
    "У одного switch допускается одна ветка default. Объедините обработку остальных значений или укажите конкретную метку case.",
    "A switch permits one default label. Consolidate the fallback behavior or supply a specific case label.",
  ),
  "536871065": problem(
    "15.29",
    "Здесь нужно выражение, значение которого известно при компиляции. Проверьте инициализатор константы. Для значения, получаемого при выполнении, может подойти проверка if.",
    "This position needs a compile-time constant expression. Check the constant's initializer. A runtime value may need an if test instead.",
  ),
  "1073743531": problem(
    "15.28.1",
    "Выражение switch должно дать результат для каждого допустимого входа. Добавьте обработку оставшихся вариантов или подходящую ветку default.",
    "A switch expression must produce a result for every possible input. Handle the remaining alternatives or provide a suitable default arm.",
  ),
  "536871493": problem(
    "14.14.2",
    "Цикл for с двоеточием принимает массив или Iterable. Для одного значения, числового диапазона или итератора выберите подходящий способ обхода.",
    "An enhanced for loop needs an array or an Iterable. Use a suitable iteration strategy for a single value, numeric range, or iterator.",
  ),
  "16777536": problem(
    "11.1.1",
    "Тип исключения должен быть Throwable или его подклассом. Для сообщения об ошибке создайте подходящее исключение. В catch укажите тип перехватываемого исключения.",
    "An exception type must be Throwable or a subclass. Construct an appropriate exception to signal failure and name a throwable type in catch.",
  ),
  "553648315": problem(
    "11.2.3",
    "Предыдущий catch уже перехватывает все исключения этой ветки. Поставьте обработчик более конкретного типа перед общим или объедините обработку.",
    "An earlier catch already handles every exception of this type. Place the more specific handler first or consolidate their handling.",
  ),
  "83886247": problem(
    "11.2.3",
    "Из блока try не может выйти указанное проверяемое исключение. Сверьте throws вызываемых методов и выберите обработчик для реально возможного исключения.",
    "This checked exception cannot leave the try block. Review the called methods' throws clauses and handle an exception the code can actually produce.",
  ),
  "553649001": problem(
    "14.20",
    "Варианты одного multi-catch не могут включать одновременно базовый тип и его подкласс. Общий тип уже перехватывает подкласс.",
    "Alternatives in a multi-catch cannot include both a superclass and its subclass. The broader type already catches the narrower one.",
  ),
  "16778087": problem(
    "14.20.3",
    "Ресурс в try должен реализовывать AutoCloseable. Передайте объект, который владеет открытым ресурсом и может его закрыть.",
    "A try-with-resources variable must implement AutoCloseable. Supply the object that owns the open resource and can close it.",
  ),
  "16777741": problem(
    "4.5.1",
    "Количество аргументов типа отличается от объявления. Проверьте параметры обобщённого класса или интерфейса, например K и V у Map.",
    "The number of type arguments differs from the declaration. Check the type parameters, such as K and V on Map.",
  ),
  "16777742": problem(
    "4.4",
    "Аргумент обобщённого типа не удовлетворяет ограничению параметра. Сверьте extends и дополнительные интерфейсные ограничения с выбранным типом.",
    "A type argument does not satisfy its parameter bound. Compare the supplied type with the extends bound and any additional interface bounds.",
  ),
  "16777751": problem(
    "15.10.1",
    "Массив требует проверяемого во время выполнения типа элемента. Для параметризованных значений можно использовать коллекцию или допустимый тип массива с неограниченным wildcard.",
    "An array needs a reifiable element type. For parameterized values, use a collection or an appropriate array of an unbounded-wildcard type.",
  ),
  "16777743": problem(
    "8.4.2",
    "После стирания обобщённых типов объявления получают одинаковую сигнатуру. Измените имя или набор параметров, различимый после стирания.",
    "The declarations have the same signature after type erasure. Change the name or use parameters that remain distinct after erasure.",
  ),
  "536871434": problem(
    "8.1.2",
    "Статический контекст не получает параметры типа экземпляра. Задайте параметр типа у самого статического метода или сделайте зависимый от типа член экземплярным.",
    "A static context cannot use its enclosing instance's type parameters. Give a static method its own type parameter or make the type-dependent member an instance member.",
  ),
  "553648781": problem(
    "9.8",
    "Для лямбды нужен целевой функциональный интерфейс с одним абстрактным контрактом. Проверьте тип переменной, параметра или результата, куда передаётся лямбда.",
    "A lambda needs a functional-interface target with a single abstract method contract. Check the variable, parameter or return type receiving the lambda.",
  ),
  "536871586": problem(
    "15.27.2",
    "Захваченная локальная переменная меняется после присваивания. Передайте в лямбду неизменяемую копию нужного значения или измените способ передачи состояния.",
    "A captured local is reassigned. Capture an effectively final copy of the intended value or change how the state is passed.",
  ),
  "553648784": problem(
    "15.27.3",
    "Параметры лямбды не соответствуют абстрактному методу целевого интерфейса. Сверьте их количество и объявленные типы.",
    "The lambda parameters do not match the target interface method. Compare their number and declared types.",
  ),
  "536871009": problem(
    "15.27.1",
    "Параметр лямбды повторяет имя параметра из окружающей области. Переименуйте один из них вместе с обращениями к нему.",
    "A lambda parameter redeclares a name from the enclosing scope. Rename one of the parameters and update its references.",
  ),
  "1073743327": problem(
    "14.4.1",
    "Для вывода типа var нужен инициализатор в объявлении. Присвойте начальное значение сразу или напишите тип явно.",
    "A var declaration needs an initializer to infer its type. Supply the initial value at the declaration or write an explicit type.",
  ),
  "16778722": problem(
    "14.4.1",
    "Для списка элементов в фигурных скобках нужен целевой тип массива. Укажите его явно или используйте выражение создания массива, например new int[]{1, 2}.",
    "A brace initializer needs an array target type. Write the type explicitly or use an array creation expression such as new int[]{1, 2}.",
  ),
  "1073743324": problem(
    "14.4.1",
    "Объявление var допускает одну переменную. Разделите список на отдельные объявления или укажите их общий тип явно.",
    "A var declaration permits one variable. Split the declarations or write an explicit common type.",
  ),
  "16778949": problem(
    "8.10.2",
    "Полями экземпляра записи служат её компоненты. Добавьте нужное значение в заголовок record или вычисляйте его в методе.",
    "A record's instance state is declared through its components. Add the value to the record header or compute it in a method.",
  ),
  "16778961": problem(
    "8.10.3",
    "Явно объявленный метод доступа к компоненту record должен быть public. Сохраните имя компонента и его тип результата.",
    "An explicitly declared record component accessor must be public. Retain the component name and return type.",
  ),
  "16777821": problem(
    "9.6.1",
    "Элемент аннотации принимает примитив, String, Class, enum, аннотацию или одномерный массив допустимых значений. Выберите тип, которым можно описать эти метаданные.",
    "An annotation element must use a primitive, String, Class, an enum, an annotation, or a one-dimensional array of allowed values. Choose a supported metadata type.",
  ),
  "16777825": problem(
    "9.7.1",
    "При использовании аннотации пропущен обязательный элемент без default. Укажите его значение или задайте осмысленное значение по умолчанию в объявлении аннотации.",
    "An annotation element without a default is missing. Supply its value at the use site or define an appropriate default in the annotation declaration.",
  ),
  "16778113": problem(
    "9.7.5",
    "Аннотация повторяется в одном месте без подходящего объявления @Repeatable. Удалите дубликат или оформите повторяемую аннотацию с контейнером.",
    "The same annotation is repeated at one site without an appropriate @Repeatable declaration. Remove the duplicate or define a repeatable annotation and its container.",
  ),
  "16777838": problem(
    "9.6.4.1",
    "Аннотация применена к элементу, который не входит в её @Target. Перенесите её на поддерживаемое объявление или исправьте @Target своей аннотации.",
    "The use site is not permitted by the annotation's @Target. Move it to a supported declaration or correct the target of an annotation you own.",
  ),
  "16777373": problem(
    "15.9.1",
    "Указанный тип нельзя создать таким выражением new. Для абстрактного класса или интерфейса выберите конкретную реализацию, для enum используйте его константу, а для параметра типа передайте фабрику объектов.",
    "This type cannot be constructed with this new expression. Choose a concrete implementation for an abstract class or interface, an existing constant for an enum, or an object factory for a type parameter.",
    "13670991",
  ),
  "16777529": problem(
    "8.1.1.2",
    "Класс с final закрыт для наследования. Чтобы использовать его поведение, храните экземпляр в поле. Изменяйте объявление родителя только если он должен поддерживать наследование.",
    "A final class cannot be extended. To reuse its behavior, hold an instance in a field. Change the parent declaration only if it is intended to support subclassing.",
  ),
  "67109265": problem(
    "8.4.3.3",
    "Родительский метод объявлен final. Используйте его реализацию или дайте новому методу другое имя. Снятие final изменит контракт родительского класса.",
    "The inherited method is final. Use its implementation or give the new method a different name. Removing final changes the parent class's contract.",
  ),
  "134217865": problem(
    "8.8.7.1",
    "Цепочка вызовов this(...) возвращается к тому же конструктору. Проверьте типы аргументов каждой перегрузки и завершите цепочку конструктором, который инициализирует объект.",
    "The chain of this(...) calls leads back to the same constructor. Check the argument types at each overload and end the chain in the constructor that initializes the object.",
    "71384373",
  ),
  "16777384": problem(
    "11.2.3",
    "Этот код может выбросить проверяемое исключение. Обработайте его в catch или, если обработку должен выполнять вызывающий код, объявите тип в throws метода.",
    "This code can throw a checked exception. Handle it in a catch clause, or declare the exception in the method's throws clause if the caller should handle it.",
  ),
  "536870970": problem(
    "4.12.4",
    "Локальной переменной final уже присвоено значение. Для результата вычисления можно завести другую переменную. Уберите final, если значение этой переменной должно меняться.",
    "This final local variable has already been assigned. Store the result in a separate variable, or remove final if reassignment is intended.",
  ),
  "16778720": problem(
    "14.4.1",
    "По одному null компилятор не может вывести объявляемый тип var. Укажите ссылочный тип, который нужен дальнейшему коду, например String для текста, или задайте начальное значение известного типа.",
    "A null initializer supplies no usable declared type for var. Write the reference type that later code needs, such as String for text, or supply an initializer with a known type.",
    "50943144",
  ),
  "603979884": problem(
    "8.4.7",
    "Метод объявляет тип результата, но один из путей доходит до закрывающей скобки. Проверьте ветку, в которой условие ложно. Верните подходящее значение на этом пути или обработайте его исключением.",
    "A path through this value-returning method reaches its closing brace. Check what happens when the condition is false. Return the intended result on that path or handle it by throwing an exception.",
    "30875040",
  ),
  "67109498": problem(
    "9.6.4.4",
    "Подпись метода с @Override не совпала с доступным методом предка или интерфейса. Сверьте имя и типы параметров. Уберите аннотацию, если это самостоятельный метод.",
    "This @Override method does not match an eligible declaration in a superclass or interface. Check its name and parameter types. Remove the annotation if it is an independent method.",
  ),
  "67109264": problem(
    "8.1.1.1",
    "У конкретного класса отсутствует реализация унаследованного абстрактного метода. Добавьте метод с указанной сигнатурой. Если реализацию должны предоставить потомки, класс можно объявить abstract.",
    "This concrete class lacks an inherited abstract method implementation. Implement the reported signature, or declare the class abstract if subclasses should supply it.",
  ),
  "33554602": problem(
    "14.11.1",
    "В одном switch два варианта case соответствуют одной и той же константе. Сравните вычисленные значения меток и объедините обработку или измените ошибочную метку.",
    "Two case labels in this switch have the same constant value. Compare their evaluated values and merge the handling or correct the unintended label.",
  ),
  "536871112": problem(
    "15.8.3",
    "У статического метода нет текущего экземпляра для this. Передайте нужный объект параметром или сделайте метод экземплярным, если его вызывают на объекте.",
    "A static method has no current instance for this. Pass the intended object as an argument or make the method an instance method if callers invoke it on an object.",
  ),
};
