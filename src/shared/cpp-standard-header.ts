import headers from "./cpp-standard-headers.json";

const bySymbol = new Map(Object.entries(headers).flatMap(([header, entry]) =>
  entry.symbols.map(symbol => [symbol, { header, symbol, documentation: "https://eel.is/c++draft/" + entry.section }] as const)));
const namespaceHeaders = new Map<string,keyof typeof headers>([
  ["chrono","chrono"],["filesystem","filesystem"],["chrono_literals","chrono"],["complex_literals","complex"],
  ["string_literals","string"],["string_view_literals","string_view"],
]);
const headerCodes = new Set(["undeclared_var_use","undeclared_var_use_suggest","no_member","no_member_suggest",
  "typename_nested_not_found","no_template","expected_namespace_name"]);
export function isStandardHeaderCode(code:unknown):code is string {
  return typeof code === "string" && headerCodes.has(code);
}
export function mayNeedStandardHeader(code:unknown, row:string) {
  return isStandardHeaderCode(code) && /\bstd\s*::/.test(row);
}
export const standardHeaderUrls = new Set([...bySymbol.values()].map(entry => entry.documentation));
const implicitStandardHeaders = {
  need_header_before_typeid: {
    header:"typeinfo", documentation:"https://eel.is/c++draft/expr.typeid",
    ru:"Оператор typeid использует std::type_info. Подключите <typeinfo> до первого применения оператора. Пометка возле заголовка сохраняет эту неявную зависимость при очистке подключений.",
    en:"The typeid operator uses std::type_info. Include <typeinfo> before its first use. The include annotation preserves this implicit dependency during include cleanup.",
  },
  implicit_coroutine_std_nothrow_type_not_found: {
    header:"new", documentation:"https://eel.is/c++draft/new.syn",
    ru:"При обработке отказа выделения кадра компилятору требуется std::nothrow. Подключите <new> до определения корутины. Пометка IWYU pragma: keep сохраняет заголовок при проверке неявных зависимостей.",
    en:"The coroutine allocation-failure protocol requires std::nothrow. Include <new> before the coroutine definition. The IWYU keep comment records this implicit dependency for include cleanup.",
  },
  implied_coroutine_type_not_found: {
    header:"coroutine", documentation:"https://eel.is/c++draft/coroutine.syn",
    ru:"Компилятор использует типы из <coroutine> при обработке co_await, co_yield и co_return. Подключите заголовок перед определением корутины, даже если эти типы не названы явно.",
    en:"The compiler uses types from <coroutine> for co_await, co_yield and co_return. Include the header before the coroutine definition even when its types are only used implicitly.",
  },
};
for (const rule of Object.values(implicitStandardHeaders)) standardHeaderUrls.add(rule.documentation);
export function implicitStandardHeader(code:string) {
  if (Object.hasOwn(implicitStandardHeaders,code)) return implicitStandardHeaders[code as keyof typeof implicitStandardHeaders];
}

export function standardHeaderAt(code: string, message: string, row: string, column: number) {
  if (!mayNeedStandardHeader(code,row) || column < 0 || /^\s*#/.test(row)) return;
  const undeclaredStd = /undeclared identifier 'std'/i.test(message);
  const missing = /no (?:member|type|template) named '(\w+)' in (?:namespace )?'std(?:::(\w+))?'/i.exec(message);
  const expectedNamespace = code === "expected_namespace_name" && /^expected namespace name\b/i.test(message);
  if (!undeclaredStd && !missing && !expectedNamespace) return;
  for (const match of row.matchAll(/\bstd\s*::\s*([A-Za-z_]\w*)(?:\s*::\s*([A-Za-z_]\w*))?/g)) {
    const left = row.slice(0, match.index);
    const namespaceUse = /(?:\busing\s+namespace|\bnamespace\s+\w+\s*=)\s*(?:::\s*)?$/.test(left)
      && /^\s*;/.test(row.slice(match.index+match[0].length));
    if ((!namespaceUse && /(?:[.\w)]\s*::|\.|->)\s*$/.test(left)) || /\/\/[^"\n]*$/.test(left)) continue;
    const first = match[1], second = match[2];
    const firstAt = match.index + match[0].indexOf(first,3);
    const secondAt = second ? match.index + match[0].lastIndexOf(second) : -1;
    if (expectedNamespace ? (!namespaceUse || column !== (second ? secondAt : firstAt)) :
        undeclaredStd ? column !== match.index :
        missing![2] ? (missing![2] !== first || missing![1] !== second || column !== secondAt) :
        (missing![1] !== first || column !== firstAt)) continue;
    if (namespaceUse) {
      const header = !second ? namespaceHeaders.get(first) :
        first === "literals" && second.endsWith("_literals") ? namespaceHeaders.get(second) : undefined;
      if (header) return {header,symbol:second ? first+"::"+second : first,documentation:"https://eel.is/c++draft/"+headers[header].section};
      continue;
    }
    const entry = (second && bySymbol.get(first + "::" + second)) || bySymbol.get(first);
    if (entry) return entry;
  }
}

export function standardHeaderExplanation(entry: {header:string; symbol:string}, locale: "ru" | "en") {
  return locale === "ru"
    ? "Объявление std::" + entry.symbol + " находится в <" + entry.header + ">. Подключите этот заголовок до первого обращения."
    : "The declaration of std::" + entry.symbol + " is provided by <" + entry.header + ">. Include that header before the first use.";
}
