import type { Diagnostic } from "./types";

export const luaManual = "https://www.lua.org/manual/5.4/manual.html";
export const styluaManual =
  "https://github.com/JohnnyMorganz/StyLua/tree/v2.6.0#stylua";
type Rule = [
  id: string,
  cause: RegExp,
  section: string,
  ru: string,
  en: string,
  discussion?: string,
];
export const styluaRules: Rule[] = [
  [
    "then",
    /^expected `then` after condition$/,
    "3.3.4",
    "После условия if или elseif поставьте then перед первым оператором ветви.",
    "Insert then between the if or elseif condition and the first statement in the branch.",
  ],
  [
    "condition",
    /^expected (?:a )?condition after `(?:if|elseif|while|until)`$/,
    "3.3.4",
    "Запишите проверяемое выражение после ключевого слова. У repeat условие стоит после until.",
    "Write the condition after the keyword. A repeat loop tests its condition after until.",
  ],
  [
    "loop-do",
    /^expected `do` after (?:condition|step expression|expression list|iterator expressions)$/,
    "3.3.4",
    "Перед первым оператором тела цикла поставьте do. У while сначала идёт условие, у for — параметры обхода.",
    "Insert do before the loop body, after the while condition or the for control expressions.",
  ],
  [
    "block-end",
    /^expected `end` to (?:conclude `if`|close (?:do block|function body block|(?:while|numeric for|generic for) loop block))$/,
    "9",
    "Сопоставьте вложенные блоки с их end, начиная с самого внутреннего. Для функции end ставится после последнего оператора тела.",
    "Match each nested block with its end, starting with the innermost block. Place a function's end after its last statement.",
    "https://stackoverflow.com/questions/39477108",
  ],
  [
    "repeat-until",
    /^expected `until` after block$/,
    "3.3.4",
    "Завершите блок repeat словом until и условием выхода. Условие проверяется после выполнения тела.",
    "Finish the repeat block with until and its exit condition. The test runs after the body.",
  ],
  [
    "for-name",
    /^expected name after `for`$/,
    "3.3.5",
    "После for укажите имя локальной переменной цикла, например for i = 1, n do.",
    "Give the loop a variable name, as in for i = 1, n do.",
  ],
  [
    "for-in",
    /^expected `in` after name list$/,
    "3.3.5",
    "В обобщённом for отделите имена переменных от выражения итератора словом in, например for k, v in pairs(t) do.",
    "Separate the variable names from the iterator with in, as in for k, v in pairs(t) do.",
  ],
  [
    "for-iterator",
    /^expected expressions after `in`$/,
    "3.3.5",
    "Между in и do укажите итератор, например pairs(t) для перебора таблицы.",
    "Supply the iterator between in and do, for example pairs(t) to traverse a table.",
  ],
  [
    "for-start",
    /^expected start expression after `=`$/,
    "3.3.5",
    "Укажите начальное значение числового цикла после знака равенства.",
    "Supply the initial value of the numeric loop after the equals sign.",
  ],
  [
    "for-limit",
    /^expected `,` after start expression$/,
    "3.3.5",
    "После начального значения укажите через запятую границу цикла, например for i = 1, n do.",
    "Follow the initial value with a comma and the loop limit, as in for i = 1, n do.",
  ],
  [
    "for-step",
    /^expected step expression after `,`$/,
    "3.3.5",
    "После второй запятой укажите шаг. Для шага 1 можно убрать вторую запятую.",
    "Supply the step after the second comma or omit that comma to use the default step of 1.",
  ],
  [
    "function-name",
    /^expected function name$/,
    "3.4.11",
    "Укажите имя объявляемой функции. Анонимную функцию можно присвоить переменной как выражение function(...) ... end.",
    "Name the function in the declaration. To use an anonymous function, assign the expression function(...) ... end to a variable.",
  ],
  [
    "function-body",
    /^expected a function body$/,
    "3.4.11",
    "После имени функции откройте список параметров скобками. Даже функция без параметров объявляется с ().",
    "Put the parameter list in parentheses after the function name. Use () for a function with no parameters.",
  ],
  [
    "parameters",
    /^expected a parameter name or `\)`$/,
    "3.4.11",
    "В списке параметров укажите имена через запятую. Для переменного числа аргументов используйте ... в конце списка.",
    "List parameter names separated by commas. Use ... at the end to accept variable arguments.",
  ],
  [
    "closing-paren",
    /^expected (?:a `\)`|`\)` (?:after expression|to close function call))$/,
    "9",
    "Проверьте парную закрывающую скобку. Если внутри несколько аргументов, разделите их запятыми до закрытия списка.",
    "Match the opening parenthesis with a closing one. Separate multiple arguments with commas inside the parentheses.",
  ],
  [
    "index",
    /^expected (?:an )?expression after `\[`$/,
    "3.2",
    "В квадратных скобках укажите выражение ключа, например t[key].",
    "Supply the key expression inside the brackets, as in t[key].",
  ],
  [
    "closing-bracket",
    /^expected `\]` (?:to close index expression|after expression)$/,
    "9",
    "Закройте выражение ключа квадратной скобкой. При объявлении поля таблицы за ней следуют = и значение.",
    "Close the key expression with ]. In a table constructor, follow the bracket with = and the field value.",
  ],
  [
    "table-fields",
    /^expected `\}` after last field$/,
    "3.4.9",
    "Если поле последнее, закройте таблицу фигурной скобкой. Если дальше идёт ещё одно поле, разделите их запятой или точкой с запятой.",
    "Close the table with } after the last field. If another field follows, separate the fields with a comma or semicolon.",
  ],
  [
    "table-key-equals",
    /^expected `=` after expression$/,
    "3.4.9",
    "Поле с вычисляемым ключом записывается как [ключ] = значение. Поставьте знак равенства после закрывающей скобки.",
    "Write a computed field as [key] = value, with the equals sign after the closing bracket.",
  ],
  [
    "member-name",
    /^expected (?:name|identifier) after `[.:]`$/,
    "3.4.10",
    "После точки укажите имя поля, после двоеточия — имя метода. Для вычисляемого имени поля используйте t[key].",
    "Supply a field name after the dot or a method name after the colon. Use t[key] for a computed field name.",
  ],
  [
    "method-arguments",
    /^expected arguments after `:`$/,
    "3.4.10",
    "Завершите вызов метода аргументами, например obj:run(). Чтобы получить функцию как значение, используйте obj.run.",
    "Complete the method call with arguments, as in obj:run(). Use obj.run to access the function as a value.",
  ],
  [
    "local-name",
    /^expected either a variable name or `function`$/,
    "3.3.7",
    "После local укажите имя переменной или объявите именованную функцию через local function.",
    "Follow local with a variable name or declare a named function with local function.",
  ],
  [
    "attribute-close",
    /^expected `>` to close attribute$/,
    "3.3.7",
    "В Lua 5.4 атрибут локальной переменной записывается в угловых скобках, например local limit <const> = 5.",
    "Enclose the Lua 5.4 local variable attribute in angle brackets, as in local limit <const> = 5.",
  ],
  [
    "assignment-value",
    /^(?:expected values to set to|expected an expression(?: after `=`)?)$/,
    "3.3.3",
    "Укажите выражение справа от =. Для объявления локальной переменной с начальным значением nil можно оставить только local и имя.",
    "Supply an expression on the right of =. A local declaration with just the name initializes the variable to nil.",
  ],
  [
    "operand",
    /^expected (?:expression after binary operator|an expression after (?:not|-|#|~))$/,
    "3.4",
    "Допишите операнд после оператора. Для отрицания условия в Lua используется not выражение.",
    "Supply the operand after the operator. Write not followed by an expression for logical negation.",
  ],
  [
    "trailing-comma",
    /^trailing commas are not allowed$/,
    "9",
    "После запятой в списке аргументов, параметров или имён должен быть следующий элемент. Уберите завершающую запятую или допишите элемент.",
    "Follow a comma in an argument, parameter or name list with another item, or remove the trailing comma.",
  ],
  [
    "string",
    /^unclosed string$/,
    "3.1",
    "Закройте строку парной кавычкой. В длинной строке число знаков = между закрывающими скобками должно совпадать с открывающим разделителем.",
    "Close the string with its matching quote. In a long string, match the number of equals signs in the opening and closing brackets.",
  ],
  [
    "comment",
    /^unclosed comment$/,
    "3.1",
    "Закройте длинный комментарий скобками того же уровня, например --[=[ текст ]=].",
    "Close the long comment with brackets of the same level, as in --[=[ text ]=].",
  ],
  [
    "number",
    /^invalid number$/,
    "3.1",
    "Проверьте запись числа. После 0x нужны шестнадцатеричные цифры, а после показателя степени — цифры показателя.",
    "Check the numeral. A 0x prefix needs hexadecimal digits and an exponent marker needs exponent digits.",
  ],
  [
    "label",
    /^expected (?:label name after `(?:goto|::)`|`::` after label)$/,
    "3.3.4",
    "Объявите метку в виде ::имя:: и укажите это имя в goto. Переход должен вести к видимой метке.",
    "Declare the label as ::name:: and give goto its name. The target must be visible at the jump.",
  ],
  [
    "after-return",
    /^unexpected statement after last statement$/,
    "3.3.4",
    "Предыдущий оператор завершает блок. Если это return, перенесите нужное действие перед ним или поместите условный возврат в отдельную ветвь.",
    "The previous statement ends the block. If it is a return, move the action before it or put a conditional return inside its own branch.",
  ],
  [
    "not-equal",
    /^unexpected character !$/,
    "3.4.4",
    "Для сравнения на неравенство в Lua используется ~=.",
    "Use ~= to compare two Lua values for inequality.",
    "https://stackoverflow.com/questions/34713203",
  ],
];
export function styluaRule(message: string, token: string) {
  const cause =
    /^unexpected token `[\s\S]*`: ([^\n]+)$/.exec(message)?.[1] ?? message;
  // The same lexical message also occurs with a lone ! before a condition.
  if (cause === "unexpected character !" && !token.startsWith("!=")) return;
  // The parser also uses this generic message for incomplete nested expressions.
  if (
    cause === "expected an expression" &&
    !message.startsWith("unexpected token `=`:")
  )
    return;
  return styluaRules.find(([, pattern]) => pattern.test(cause));
}

export function styluaFix(issue: Diagnostic, line: string, uri: string) {
  if (
    issue.source !== "StyLua" ||
    issue.reportedSourceLine !== line ||
    issue.line !== issue.endLine ||
    !issue.endColumn ||
    issue.column < 1
  )
    return;
  let start = issue.column - 1;
  let end = issue.endColumn - 1;
  const token = line.slice(start, end);
  let replacement: string, ru: string, en: string;
  if (issue.code === "not-equal" && token === "!" && line[start + 1] === "=") {
    end = start + 2;
    replacement = "~=";
    ru = "Заменить != на ~=";
    en = "Replace != with ~=";
  } else if (
    (issue.code === "then" || issue.code === "loop-do") &&
    issue.message.startsWith("unexpected token `" + token + "`: ") &&
    (/^(?:return|break|local|goto)$/.test(token) ||
      (/^[A-Za-z_]\w*$/.test(token) && /^\s*\(/.test(line.slice(end))))
  ) {
    const keyword = issue.code === "then" ? "then" : "do";
    end = start;
    replacement =
      (start > 0 && !/\s/.test(line[start - 1]) ? " " : "") + keyword + " ";
    ru = "Вставить " + keyword + " перед телом блока";
    en = "Insert " + keyword + " before the block body";
  } else if (
    issue.code === "table-key-equals" &&
    token.startsWith("[") &&
    token.endsWith("]") &&
    /^\s*[^\s=,;}]/.test(line.slice(end))
  ) {
    start = end;
    replacement = /^\s/.test(line.slice(end)) ? " =" : " = ";
    ru = "Вставить = после ключа таблицы";
    en = "Insert = after the table key";
  } else if (
    issue.code === "trailing-comma" &&
    token === "," &&
    /^\s*[)=]/.test(line.slice(end))
  ) {
    replacement = "";
    ru = "Убрать завершающую запятую";
    en = "Remove trailing comma";
  } else return;
  const row = issue.line - 1;
  return {
    title: en,
    kind: "quickfix",
    isPreferred: true,
    sredaTitle: { ru, en },
    sredaPreview: line.slice(0, start) + replacement + line.slice(end),
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row, character: start },
              end: { line: row, character: end },
            },
            newText: replacement,
          },
        ],
      },
    },
  };
}
