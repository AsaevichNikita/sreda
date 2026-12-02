// The same option can be printed by Clang and GCC. The build log alone need not identify the compiler.
const flags = "https://clang.llvm.org/docs/DiagnosticsReference.html#";
const advice = {
  "-Wreturn-type": [
    "Проверьте каждый путь выхода из функции. Если результат нужен вызывающему коду, верните значение подходящего типа на каждом достижимом пути.",
    "Check every path out of the function. Return a value of the declared type on every reachable path when the caller expects a result.",
  ],
  "-Wreturn-stack-address": [
    "После выхода из функции заканчивается время жизни локального объекта. Верните результат по значению либо используйте хранилище, которое принадлежит вызывающему коду.",
    "The local object's lifetime ends when the function returns. Return a value or place the result in storage owned by the caller.",
  ],
  "-Wsizeof-array-argument": [
    "Параметр вида int a[] внутри функции имеет тип указателя. Передайте число элементов отдельным параметром. В C++ размер можно сохранить через ссылку на массив или std::span.",
    "An array parameter is adjusted to a pointer. Pass the element count alongside it, or preserve the extent in C++ with an array reference or std::span.",
  ],
  "-Wsizeof-pointer-div": [
    "Деление размера указателя на размер элемента не даёт длину массива. Вычислите длину там, где доступен сам массив, и передайте её вместе с указателем.",
    "Dividing a pointer size by an element size loses the array length. Obtain the count where the array itself is available and pass it with the pointer.",
  ],
  "-Warray-bounds": [
    "Проверьте размер массива и границы индекса. Для массива из N элементов последний индекс равен N − 1.",
    "Check the array extent and the index calculation. An array of N elements ends at index N − 1.",
  ],
  "-Wformat": [
    "Сверьте каждый спецификатор формата с фактическим типом аргумента. Например, %zu соответствует size_t, а %s при выводе ожидает указатель на строку.",
    "Match each conversion to the actual argument type. For example, %zu matches size_t and printf's %s expects a string pointer.",
  ],
  "-Wformat-insufficient-args": [
    "Формату требуется ещё один аргумент. Учтите, что звёздочки ширины и точности тоже расходуют аргументы, а %% выводит знак процента.",
    "Supply the missing format argument. A width or precision written as * also consumes an argument, while %% prints a percent sign.",
  ],
  "-Wformat-extra-args": [
    "Сопоставьте аргументы с преобразованиями в строке формата. Добавьте нужное преобразование или уберите лишний аргумент с учётом его побочных эффектов.",
    "Match arguments to conversions in the format. Add the intended conversion or remove the extra argument after considering its side effects.",
  ],
  "-Wsign-compare": [
    "При сравнении знакового и беззнакового значений отрицательное число может превратиться в большое положительное. Сначала обработайте отрицательные значения, затем сравнивайте в общем диапазоне.",
    "A signed-to-unsigned comparison can turn a negative number into a large positive one. Handle negatives first and compare values in a common range.",
  ],
  "-Wsign-conversion": [
    "При преобразовании меняется знаковость. Проверьте диапазон входных данных и выберите тип, который сохраняет допустимые значения.",
    "The conversion changes signedness. Check the input range and choose a type that preserves its permitted values.",
  ],
  "-Wshorten-64-to-32": [
    "64-битное значение записывается в 32-битный тип. Сохраните широкий тип либо проверьте границы перед сужением.",
    "A 64-bit value is narrowed to a 32-bit type. Keep the wider type or check the bounds before narrowing.",
  ],
  "-Wimplicit-int-conversion": [
    "При сужении целого типа могут отбрасываться старшие разряды. Используйте достаточно широкий тип или проверьте диапазон до преобразования.",
    "An integer conversion may discard high bits. Use a wide enough type or verify the range before converting.",
  ],
  "-Wliteral-conversion": [
    "Указанный литерал меняет значение при преобразовании. Сверьте тип переменной, суффикс литерала и требуемую точность.",
    "The literal changes value during conversion. Check the destination type, literal suffix and required precision.",
  ],
  "-Wfloat-conversion": [
    "При таком преобразовании числа с плавающей точкой может потеряться часть значения. Для целого результата явно выберите правило округления и проверьте допустимый диапазон.",
    "This floating-point conversion can lose part of the value. For an integer result, choose a rounding rule and check the representable range.",
  ],
  "-Wimplicit-fallthrough": [
    "Управление переходит в следующий case. Если этот переход нужен, обозначьте его поддерживаемым атрибутом fallthrough. Иначе завершите ветку через break или return.",
    "Execution flows into the next case. Mark an intentional transition with the supported fallthrough attribute, or end the case with break or return.",
  ],
  "-Wswitch": [
    "Проверьте ветки для значений перечисления. Добавьте обработку пропущенных значений и определите, что должна делать каждая ветка.",
    "Check which enumerators the switch handles. Add the missing cases and choose the appropriate action for each.",
  ],
  "-Wswitch-enum": [
    "Перечислите пропущенные значения enum явными ветками case. Это предупреждение может появляться и при наличии default.",
    "Add explicit cases for the missing enumerators. This check can also report omissions when a default case exists.",
  ],
  "-Wdangling-else": [
    "Вложенные if позволяют прочесть else двояко. Поставьте фигурные скобки вокруг веток, чтобы закрепить нужную связь.",
    "Nested if statements make the else easy to misread. Add braces to bind the else to the intended condition.",
  ],
  "-Wmisleading-indentation": [
    "Отступы создают впечатление, что строка входит в условие или цикл. Проверьте границы блока и расставьте скобки и отступы по фактическому замыслу.",
    "The indentation suggests a different block boundary. Check which statements should be controlled and adjust braces and indentation together.",
  ],
  "-Wempty-body": [
    "Проверьте точку с запятой сразу после условия или заголовка цикла. Для намеренно пустого тела используйте явно обозначенный пустой блок.",
    "Check for a semicolon immediately after the condition or loop header. Use an explicit empty body if doing nothing is intended.",
  ],
  "-Wlogical-op-parentheses": [
    "В выражении одновременно используются && и ||. Сгруппируйте подусловия скобками, чтобы порядок проверки соответствовал задаче.",
    "The expression mixes && and ||. Parenthesize the conditions according to the intended grouping.",
  ],
  "-Wbitwise-op-parentheses": [
    "В выражении смешаны побитовые операции. Проверьте, какая маска должна вычисляться первой, и обозначьте группировку скобками.",
    "The expression combines bitwise operations. Check which mask should be computed first and spell out the grouping with parentheses.",
  ],
  "-Wshift-op-parentheses": [
    "Проверьте, должен ли арифметический оператор менять величину сдвига или уже сдвинутое значение. Обозначьте порядок вычисления скобками.",
    "Check whether the arithmetic operation belongs to the shift count or the shifted result. Parenthesize the intended calculation.",
  ],
  "-Wshadow": [
    "Имя внутренней переменной скрывает внешнее объявление. Сверьте, какой объект должен использоваться, и дайте им разные имена при необходимости.",
    "An inner declaration hides an outer name. Check which object should be used and give them distinct names where needed.",
  ],
  "-Wunused-variable": [
    "Эта переменная объявлена без последующего использования. Проверьте пропущенное вычисление. При удалении объявления сохраните нужные побочные эффекты инициализации.",
    "The declared variable has no use. Check for a missing computation, and preserve any needed initializer side effects if removing the declaration.",
  ],
  "-Wunused-parameter": [
    "Тело функции не использует параметр. Проверьте реализацию и контракт вызова. В C++ у намеренно неиспользуемого параметра определения можно опустить имя.",
    "The function body never uses the parameter. Check the implementation and call contract. A deliberately unused parameter can be unnamed in a C++ definition.",
  ],
  "-Wunused-function": [
    "У локальной для этой единицы трансляции функции нет вызовов. Проверьте место вызова или уберите ненужную реализацию.",
    "A function local to this translation unit has no callers. Check its intended call site or remove the unused implementation.",
  ],
  "-Wunused-label": [
    "Метка не используется для перехода. Проверьте, предполагалась ли ветка case или другое имя метки.",
    "Nothing jumps to this label. Check whether a case label or a different target name was intended.",
  ],
  "-Wunused-private-field": [
    "Код класса не использует закрытое поле. Проверьте, не скрывает ли параметр нужное поле при записи, и нужно ли хранить это состояние.",
    "The class never uses this private field. Check for a parameter shadowing a field assignment and whether this state is needed.",
  ],
  "-Wunused-lambda-capture": [
    "Тело лямбды не обращается к захваченному имени. Уберите лишний захват, предварительно проверив, требуется ли продление времени жизни объекта.",
    "The lambda body does not use this capture. Check whether its lifetime effect is intentional before removing it.",
  ],
  "-Wunused-result": [
    "Вызов возвращает результат, проверку которого требует интерфейс. Обработайте значение или код ошибки в точке вызова.",
    "The interface expects the caller to inspect its result. Handle the value or status at the call site.",
  ],
  "-Wunused-comparison": [
    "Результат сравнения теряется. Проверьте, должно ли сравнение стоять в условии или здесь предполагалось присваивание.",
    "The result of a comparison is discarded. Check whether it belongs in a condition or whether an assignment was intended.",
  ],
  "-Wunused-value": [
    "Вычисленное значение теряется. Проверьте пропущенный return, присваивание или вызов, который должен получить результат.",
    "A computed value is discarded. Check for a missing return, assignment or call consuming that value.",
  ],
  "-Wreorder-ctor": [
    "C++ инициализирует базовые классы и поля в порядке их объявления. Согласуйте список инициализации с этим порядком и проверьте зависимости между полями.",
    "C++ initializes bases and members in declaration order. Match the initializer list to that order and check dependencies between members.",
  ],
  "-Winconsistent-missing-override": [
    "Метод переопределяет виртуальную функцию базового класса. Добавьте override после сигнатуры, чтобы компилятор проверял эту связь при дальнейших изменениях.",
    "The method overrides a base-class virtual function. Add override after its signature so the compiler can check the relationship after later edits.",
  ],
  "-Woverloaded-virtual": [
    "Одноимённая функция производного класса скрывает перегрузку базового класса. Для переопределения сверьте сигнатуру, для общей группы перегрузок рассмотрите using Base::name.",
    "A derived member hides a base-class overload. Match the signature for an override, or consider using Base::name to expose the overload set.",
  ],
  "-Wself-assign": [
    "Обе стороны присваивания указывают на одну переменную. Проверьте имена источника и назначения, особенно при совпадении имени параметра и поля.",
    "Both sides of the assignment name the same variable. Check the source and destination, especially when a parameter and a member share a name.",
  ],
  "-Wself-move": [
    "Объект присваивает себе результат std::move от себя же. Проверьте, какой объект должен передать значение и какой должен его получить.",
    "The object is move-assigned from itself. Check which object should supply the value and which should receive it.",
  ],
  "-Wpessimizing-move": [
    "Явный std::move может помешать устранению копии. При возврате локального объекта по значению проверьте вариант return object; и сохраните тип результата.",
    "An explicit std::move can prevent copy elision. For a local object returned by value, consider returning its name directly while preserving the return type.",
  ],
  "-Wrange-loop-construct": [
    "Проверьте тип переменной цикла. Для чтения существующего элемента без копии обычно подходит const auto&. При преобразовании типа или необходимости независимой копии проверьте время жизни и семантику отдельно.",
    "Check the range variable type. A const auto& often reads an existing element without copying. Check lifetime and conversion semantics when an independent value is required.",
  ],
  "-Winfinite-recursion": [
    "Каждый достижимый путь снова вызывает ту же функцию. Проверьте базовый случай рекурсии и имя вызываемой перегрузки.",
    "Every reachable path calls the function again. Check the base case and which overload the call selects.",
  ],
  "-Wdeprecated-declarations": [
    "Объявление помечено устаревшим. Проверьте сообщение автора API и место объявления, затем выберите поддерживаемую замену с подходящей семантикой.",
    "The declaration is deprecated. Check the API author's message and declaration site, then select a supported replacement with the required behavior.",
  ],
} as const;
export const cppWarningDiscussions: Record<string, string> = {
  "-Wreturn-stack-address": "https://stackoverflow.com/questions/71693551",
  "-Wsizeof-array-argument": "https://stackoverflow.com/questions/25680014",
};
export const cppWarnings = new Map(
  Object.entries(advice).map(
    ([code, [ru, en]]) =>
      [code, { ru, en, url: flags + code.slice(1).toLowerCase() }] as const,
  ),
);

export function clangFixTitle(title: string) {
  if (title === "use c++17 style variable templates") return "Использовать форму признака типа с _v";
  if (title === "use a ranges version of this algorithm") return "Передать алгоритму диапазон целиком";
  if (title === "do not use 'compare' to test equality of strings; use the string equality operator instead")
    return "Сравнить строки оператором равенства";
  const member = /^use default member initializer for '([^']+)'$/i.exec(title);
  if (member) return "Перенести начальное значение в объявление поля «" + member[1] + "»";
  const extrema = /^do not use nested '(std::(?:max|min))' calls, use an initializer list instead$/i.exec(title);
  if (extrema) return "Передать список значений в " + extrema[1];
  const guard = /^preprocessor condition can be written more concisely using '(#ifn?def)'$/i.exec(title);
  if (guard) return "Записать условие через " + guard[1];
  if (title === "treat the string as an argument to avoid this") return "Вывести строку через %s";
  const suggested = /^did you mean to use '([^']+)'\?$/i.exec(title);
  if (suggested) return "Использовать «"+suggested[1]+"»";
  const replace = /^change '(.*)' to '(.*)'$/i.exec(title);
  if (replace) return "Заменить «" + replace[1] + "» на «" + replace[2] + "»";
  const simple = /^(insert|remove) '(.*)'$/i.exec(title);
  if (simple)
    return (
      (simple[1].toLowerCase() === "insert" ? "Вставить «" : "Удалить «") +
      simple[2] +
      "»"
    );
  return title;
}
