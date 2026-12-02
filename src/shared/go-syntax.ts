interface GoSyntaxRule {
  id: string;
  message: RegExp;
  section: string;
  ru: string;
  en: string;
  discussion?: string;
}

type Rule = [string, RegExp, string, string, string, string?];
const rules: Rule[] = [
  [
    "literal-comma",
    /^missing ',' before newline in composite literal$/,
    "Composite_literals",
    "Добавьте запятую после последнего элемента перед переносом строки. Если рядом комментарий, запятая ставится перед ним.",
    "Put a comma after the last element before the newline. Put it before any trailing comment.",
    "https://stackoverflow.com/questions/34956202",
  ],
  [
    "call-comma",
    /^missing ',' before newline in argument list$/,
    "Calls",
    "Поставьте запятую после аргумента, если закрывающая скобка вызова стоит на следующей строке.",
    "Add a comma after the argument when the closing parenthesis is on the next line.",
  ],
  [
    "if-brace",
    /^unexpected newline, expecting \{ after if clause$/,
    "If_statements",
    "Поставьте открывающую скобку блока на строке условия if. Перенос после условия вставляет точку с запятой.",
    "Put the opening brace on the condition line. A newline after the condition inserts a semicolon.",
  ],
  [
    "function-brace",
    /^unexpected semicolon or newline before \{$/,
    "Semicolons",
    "Поставьте открывающую скобку на строке с сигнатурой функции и уберите явную точку с запятой перед ней.",
    "Put the opening brace on the function signature line and remove any intervening semicolon.",
    "https://stackoverflow.com/questions/7062276",
  ],
  [
    "else",
    /^expected statement, found 'else'$/,
    "If_statements",
    "Проверьте, к какому if относится else. Закрывающая скобка предыдущей ветви и else должны находиться на одной строке.",
    "Check which if owns this else. Place else on the same line as the closing brace of that branch.",
    "https://stackoverflow.com/questions/26371645",
  ],
  [
    "condition",
    /^missing condition in if statement$/,
    "If_statements",
    "Добавьте логическое выражение после if. Если условию предшествует инициализация, поставьте выражение после точки с запятой.",
    "Add a boolean expression after if. If you use an initializer, place the condition after its semicolon.",
  ],
  [
    "if-init",
    /^var declaration not allowed in if initializer$/,
    "If_statements",
    "Для новой локальной переменной в инициализаторе if используйте короткое объявление := или вынесите var перед if.",
    "Declare a new variable with := in the initializer, or put the var declaration before the if.",
  ],
  [
    "import-order",
    /^imports must appear before other declarations$/,
    "Source_file_organization",
    "Перенесите import после строки package и перед объявлениями типов, переменных и функций.",
    "Move imports below the package clause and above all top-level declarations.",
  ],
  [
    "import-string",
    /^import path must be a string$/,
    "Import_declarations",
    "Укажите путь импортируемого пакета строковым литералом, например «fmt» в двойных кавычках.",
    'Write the package path as a string literal such as "fmt".',
  ],
  [
    "import-missing",
    /^missing import path$/,
    "Import_declarations",
    "Допишите путь пакета в кавычках после import или удалите незавершённый импорт.",
    "Supply the quoted package path or remove the unfinished import.",
  ],
  [
    "embedded-type",
    /^cannot parenthesize embedded type$/,
    "Struct_types",
    "Уберите круглые скобки вокруг имени встроенного типа. Для встроенного указателя ставьте * перед именем.",
    "Remove the parentheses around the embedded type name. Place * before the name for an embedded pointer.",
  ],
  [
    "ellipsis-final",
    /^can only use \.\.\. with final parameter$/,
    "Function_types",
    "Сделайте вариативный параметр последним и обновите порядок аргументов в вызовах или укажите явный срез.",
    "Make the variadic parameter last and update callers, or use an explicit slice parameter.",
  ],
  [
    "interface-method-parameters",
    /^interface method must have no type parameters$/,
    "Interface_types",
    "Объявите параметр типа у интерфейса и используйте его в сигнатуре метода или объявите отдельную обобщённую функцию.",
    "Declare the type parameter on the interface and use it in the method signature, or declare a separate generic function.",
  ],
  [
    "function-type-parameters",
    /^function type must have no type parameters$/,
    "Function_types",
    "Для значения функции укажите конкретную сигнатуру. Обобщённость можно выразить именованным параметризованным типом.",
    "Give the function value a concrete signature, or put the type parameter on a named type declaration.",
  ],
  [
    "constraint",
    /^missing type constraint$/,
    "Type_parameter_declarations",
    "Задайте ограничение для параметра типа. Используйте any, если операция допускает произвольный тип.",
    "Give the type parameter a constraint. Use any when the operation accepts every type.",
  ],
  [
    "slice-high",
    /^middle index required in 3-index slice$/,
    "Slice_expressions",
    "В выражении с двумя двоеточиями заполните верхнюю границу среза между ними. Она определяет длину результата.",
    "Supply the high bound between the two colons. It determines the resulting slice length.",
  ],
  [
    "slice-max",
    /^final index required in 3-index slice$/,
    "Slice_expressions",
    "Задайте третью границу, ограничивающую ёмкость среза, или используйте обычный срез с одним двоеточием.",
    "Supply the third bound to limit capacity, or use a simple slice with one colon.",
  ],
  [
    "async-call",
    /^expression in (?:go|defer) must be function call$/,
    "Calls",
    "Укажите вызов функции с круглыми скобками и аргументами после go или defer.",
    "Use a function call with parentheses and arguments after go or defer.",
  ],
  [
    "parenthesized-call",
    /^expression in (?:go|defer) must not be parenthesized$/,
    "Calls",
    "Уберите внешнюю пару скобок, окружающую весь вызов после go или defer. Сохраните скобки списка аргументов.",
    "Remove the parentheses surrounding the entire call after go or defer. Keep the argument list parentheses.",
  ],
  [
    "base-digits",
    /^(?:binary|octal|hexadecimal) literal has no digits$/,
    "Integer_literals",
    "После префикса системы счисления укажите хотя бы одну цифру соответствующего основания.",
    "Write at least one digit in the specified base after the radix prefix.",
  ],
  [
    "digit",
    /^invalid digit '.+' in (?:binary|octal) literal$/,
    "Integer_literals",
    "Проверьте основание числа. Двоичное допускает 0 и 1, восьмеричное — цифры от 0 до 7. Для десятичного значения уберите префикс основания и ведущий ноль.",
    "Check the base. Binary permits 0 and 1, octal permits 0 through 7. For decimal remove the radix prefix and any leading zero.",
  ],
  [
    "separator",
    /^'_' must separate successive digits$/,
    "Integer_literals",
    "Ставьте одиночный _ между цифрами либо сразу после префикса основания. Уберите его с конца числа.",
    "Use a single underscore between digits or immediately after the base prefix. Remove it from the end of a number.",
  ],
  [
    "radix-point",
    /^invalid radix point in (?:binary|octal) literal$/,
    "Floating-point_literals",
    "Дробную константу запишите в десятичной или шестнадцатеричной системе. Для целой величины уберите дробную часть.",
    "Use decimal or hexadecimal notation for a fractional constant. Remove the fraction if an integer is intended.",
  ],
  [
    "exponent-digits",
    /^exponent has no digits$/,
    "Floating-point_literals",
    "После буквы экспоненты и необязательного знака укажите десятичные цифры показателя степени.",
    "Write the decimal digits of the exponent after its letter and optional sign.",
  ],
  [
    "hex-exponent",
    /^hexadecimal mantissa requires a 'p' exponent$/,
    "Floating-point_literals",
    "Для шестнадцатеричной дроби укажите двоичный показатель степени, например 0x1.8p0.",
    "Give the hexadecimal fraction a binary exponent, as in 0x1.8p0.",
  ],
  [
    "exponent-base",
    /^'[pPeE]' exponent requires (?:hexadecimal|decimal) mantissa$/,
    "Floating-point_literals",
    "Согласуйте обозначение экспоненты с основанием. Используйте e с десятичной мантиссой и p с шестнадцатеричной.",
    "Use e for a decimal mantissa and p for a hexadecimal mantissa.",
  ],
  [
    "comment-end",
    /^comment not terminated$/,
    "Comments",
    "Закройте блочный комментарий символами */. Вложенные блочные комментарии Go не поддерживает.",
    "Close the block comment with */. Go block comments cannot be nested.",
  ],
  [
    "rune-end",
    /^rune literal not terminated$/,
    "Rune_literals",
    "Закройте руну одинарной кавычкой до конца строки. Перенос строки можно записать как \\n.",
    "Close the rune with a single quote before the end of the line. Use \\n for a newline rune.",
  ],
  [
    "rune-count",
    /^illegal rune literal$/,
    "Rune_literals",
    "В одинарных кавычках укажите ровно один символ Unicode или одну escape-последовательность. Для текста используйте двойные кавычки.",
    "Single quotes hold one Unicode code point or one escape sequence. Use double quotes for text.",
  ],
  [
    "quoted-string",
    /^string literal not terminated$/,
    "String_literals",
    "Закройте строку двойной кавычкой до конца строки. Для многострочного текста можно использовать обратные кавычки.",
    "Close the double-quoted string before the newline. Backticks can enclose multiline text.",
  ],
  [
    "raw-string",
    /^raw string literal not terminated$/,
    "String_literals",
    "Добавьте закрывающую обратную кавычку после последней строки сырого литерала.",
    "Add the closing backtick after the last line of the raw string.",
  ],
  [
    "escape",
    /^unknown escape sequence$/,
    "Rune_literals",
    "Проверьте символ после обратной косой черты. Чтобы сохранить саму косую черту, удвойте её или используйте сырой строковый литерал.",
    "Check the character after the backslash. Double the backslash to retain it, or use a raw string literal.",
  ],
  [
    "escape-range",
    /^escape sequence is invalid Unicode code point$/,
    "Rune_literals",
    "Для восьмеричной escape-последовательности используйте значение до 377. Для Unicode укажите код до U+10FFFF вне диапазона суррогатов U+D800…U+DFFF.",
    "Use an octal escape up to 377, or a Unicode value up to U+10FFFF outside the surrogate range U+D800–U+DFFF.",
  ],
];

export const goSyntaxRules: GoSyntaxRule[] = rules.map(
  ([id, message, section, ru, en, discussion]) => ({
    id,
    message,
    section,
    ru,
    en,
    discussion,
  }),
);

export function goSyntaxRule(message: string) {
  return goSyntaxRules.find((rule) => rule.message.test(message));
}
