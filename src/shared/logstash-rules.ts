import profiles from "./logstash-plugins.json" with {type:"json"};

export const logstashSource="Logstash Pipeline";
const structure="https://www.elastic.co/docs/reference/logstash/configuration-file-structure";
const conditions="https://www.elastic.co/docs/reference/logstash/event-dependent-configuration#conditionals";
type Locale="ru"|"en";
type Validator={
  type:"boolean"|"number"|"hash"|"string"|"enum"|"other";
  choices?:(string|number|boolean)[];
  list?:boolean;
  required?:boolean;
};
export const logstashPlugins=profiles as Record<string,Record<string,Validator>>;
const pluginLink=(section:string,plugin:string)=>"https://www.elastic.co/docs/reference/logstash/plugins/plugins-"+section+"s-"+plugin;

const syntax:Record<string,[ru:string,en:string,condition?:boolean]>={
  section:["Начните конфигурацию блоком input, filter или output.","Start the configuration with an input, filter or output block."],
  "section-open":["После названия секции поставьте открывающую фигурную скобку.","Put an opening brace after the section name."],
  "section-close":["Закройте секцию фигурной скобкой после последнего плагина.","Close the section with a brace after its last plugin."],
  "plugin-name":["Укажите имя плагина и его настройки в фигурных скобках.","Name the plugin and put its settings in braces."],
  "plugin-open":["После имени плагина добавьте блок настроек. Пустой блок использует значения по умолчанию, когда они есть.","Give the plugin a settings block. An empty block uses defaults where available."],
  "plugin-close":["Закройте блок этого плагина фигурной скобкой.","Close this plugin block with a brace."],
  "setting-key":["Укажите имя параметра плагина перед оператором =>.","Put a plugin setting name before the => operator."],
  "setting-arrow":["Запишите параметр в форме имя => значение.","Write the setting as name => value."],
  "setting-value":["После => укажите значение. Для строк подойдут кавычки, для массивов — квадратные скобки.","Supply a value after =>. Use quotes for strings and square brackets for arrays."],
  "setting-space":["Разделяйте настройки пробелом или переводом строки.","Separate settings with whitespace or a line break."],
  "string-close":["Закройте строку тем же видом кавычек, которым она началась.","Close the string with the same kind of quote that opened it."],
  "regex-close":["Закройте регулярное выражение косой чертой. Внутренние косые черты можно экранировать.","Close the regular expression with a slash. Escape any internal slash."],
  "value-quote":["Заключите это значение в кавычки, чтобы Logstash прочитал его как строку.","Quote this value so Logstash reads it as a string."],
  "array-close":["Завершите массив закрывающей квадратной скобкой.","End the array with a closing square bracket."],
  "array-comma":["Разделяйте элементы массива запятыми.","Separate array items with commas."],
  "array-trailing-comma":["Уберите запятую после последнего элемента массива.","Remove the comma after the last array item."],
  "hash-close":["Завершите словарь закрывающей фигурной скобкой.","End the hash with a closing brace."],
  "hash-key":["Укажите ключ словаря строкой или числом. Для ключа со специальными символами используйте кавычки.","Use a string or number as the hash key. Quote keys containing special characters."],
  "hash-arrow":["Соедините ключ и значение словаря оператором =>.","Join the hash key and value with =>."],
  "hash-comma":["Отделяйте пары словаря пробелом или переводом строки.","Separate hash entries with whitespace or a line break."],
  "condition-open":["После выражения if или слова else начните блок в фигурных скобках.","Start a braced block after the if expression or else keyword.",true],
  "condition-close":["Закройте блок этой ветки фигурной скобкой.","Close this conditional branch with a brace.",true],
  "condition-value":["В условии используйте ссылку на поле в квадратных скобках, строку, число, массив или допустимый вызов.","Use a bracketed field reference, string, number, array or supported call in the expression.",true],
  "condition-paren":["Закройте круглую скобку после вложенного условия.","Close the parenthesis after the grouped condition.",true],
  "condition-not":["Для отрицания условия используйте ! перед ссылкой на поле или выражением в скобках.","Use ! before a field reference or a parenthesized expression.",true],
  "negation-target":["После ! укажите ссылку на поле или выражение в круглых скобках.","Put a field reference or parenthesized expression after !.",true],
  membership:["Для проверки отсутствия используйте not in с правым операндом.","Use not in with a right operand to test for absence.",true],
  "regex-operand":["После =~ или !~ задайте регулярное выражение в косых чертах или строку.","Put a slash-delimited regular expression or a string after =~ or !~.",true],
  "comparison-operator":["Для сравнения на равенство используйте ==, для сравнения на неравенство — !=.","Use == for equality and != for inequality.",true],
  "logical-operator":["Используйте словесные операторы and, or, xor и nand.","Use the written operators and, or, xor and nand.",true],
  "method-close":["Завершите список аргументов закрывающей круглой скобкой.","Close the argument list with a parenthesis.",true],
  "method-comma":["Разделяйте аргументы вызова запятыми.","Separate call arguments with commas.",true],
  "method-trailing-comma":["Уберите запятую после последнего аргумента.","Remove the comma after the last argument.",true],
};

export const logstashDocumentation=new Set([structure,conditions,...Object.keys(logstashPlugins).map(id=>pluginLink(...id.split("/") as [string,string]))]);

export function logstashHelp(code:string,locale:Locale) {
  const item=Object.hasOwn(syntax,code)?syntax[code]:undefined;
  if(item)return {explanation:item[locale==="ru"?0:1],documentation:item[2]?conditions:structure};
  const [kind,section,plugin,field]=code.split("/");
  const options=logstashPlugins[section+"/"+plugin];
  if(!options)return;
  const option=options[field];
  const ru=locale==="ru";
  const values=option?.choices?.slice(0,8).join(", ")+(option?.choices && option.choices.length>8?"…":"");
  const explanation=kind==="unknown"
    ? ru?"Параметр "+field+" отсутствует в схеме встроенного плагина "+plugin+" из Logstash 9.5.7. Проверьте написание или версию плагина."
      : "The "+field+" setting is absent from the bundled "+plugin+" plugin in Logstash 9.5.7. Check the spelling or plugin version."
    : kind==="required"
      ? ru?"Плагину "+plugin+" нужен параметр "+field+". Добавьте его и выберите значение для вашего пайплайна."
        : "The "+plugin+" plugin needs "+field+". Add the setting and supply a value for your pipeline."
      : option?.type==="enum"
        ? ru?"Для "+field+" выберите допустимое значение, например "+values+". Полный список есть в документации плагина."
          : "Set "+field+" to a supported value such as "+values+". See the plugin documentation for the full list."
        : option?.type==="boolean"
          ? ru?field+" ожидает true или false. Выберите, нужно ли включить эту настройку."
            : field+" expects true or false. Choose whether to enable this setting."
          : option?.type==="number"
            ? ru?field+" принимает число. Дробную часть отделяйте точкой."
              : field+" expects a number. Use a decimal point for fractional values."
            : option?.type==="hash"
              ? ru?field+" принимает словарь пар ключ => значение. В старой записи массива у каждого ключа должно быть значение."
                : field+" takes a hash of key => value entries. In the legacy array form, every key needs a value."
              : ru?field+" принимает одно значение. Если задан массив, оставьте только нужный элемент."
                : field+" takes one value. If you used an array, keep the intended item.";
  return {explanation,documentation:pluginLink(section,plugin)};
}
