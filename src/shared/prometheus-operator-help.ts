export const ruleFeatureDocs="https://prometheus.io/docs/prometheus/latest/feature_flags/";
const operators="https://prometheus.io/docs/prometheus/latest/querying/operators/";
const basics="https://prometheus.io/docs/prometheus/latest/querying/basics/";
const extra={
  matching:[/vector matching only allowed between instant vectors/,operators,"Сопоставление меток со скаляром","Vector matching on a scalar operand","on и ignoring сопоставляют два вектора по меткам. Уберите модификатор при операции с одним числом или измените тип операнда.","on and ignoring match two vectors by label. Remove the modifier when operating on a number, or change the operand type."],
  "aggregate-count":[/wrong number of arguments for aggregate expression/,operators,"Неверное число аргументов агрегатора","Wrong number of aggregation arguments","Проверьте сигнатуру агрегатора. Например, sum принимает один вектор, а topk — размер выборки и вектор.","Check the aggregation signature. For example, sum takes one vector, while topk takes a count and a vector."],
  "timestamp-form":[/in @, expected timestamp/,basics,"Неверное значение после @","Invalid evaluation timestamp","Укажите метку Unix в секундах либо start() или end() для границы интервала запроса.","Supply a Unix timestamp in seconds, or start() or end() for a boundary of the query range."],
  "timestamp-range":[/timestamp out of bounds for @ modifier/,basics,"Время после @ выходит за допустимый диапазон","Evaluation timestamp out of range","Проверьте порядок величины и единицы. В PromQL время после @ задаётся в секундах Unix.","Check the magnitude and units. PromQL expects Unix seconds after @."],
  feature:[/function "[^"]+" is not enabled|is experimental and must be enabled|fill modifiers are experimental and not enabled/,ruleFeatureDocs,"Возможность отключена в установленном promtool","Feature disabled in the installed promtool","Сверьте версию и флаги Prometheus, который будет вычислять правило. Для стандартной конфигурации используйте доступную функцию или оператор.","Check the version and feature flags of the Prometheus server that will evaluate the rule. For a default configuration, use an enabled function or operator."],
  matcher:[/unexpected character inside braces:/,basics,"Ошибка в фильтре меток","Invalid label matcher","Проверьте оператор сравнения и кавычки вокруг значения. Для исключения по регулярному выражению используется !~.","Check the comparison operator and double quotes around the label value. Use !~ to exclude a regular expression."],
} as const;
export function extraRuleCode(message:string){
  return (Object.keys(extra) as (keyof typeof extra)[]).find(k=>extra[k][0].test(message));
}
export function extraRuleHelp(message:string,locale:"ru"|"en"){
  const code=extraRuleCode(message);if(!code)return;
  const [,documentation,ru,en,adviceRu,adviceEn]=extra[code];
  return {id:"prometheus-operator/"+code,documentation,title:locale==="ru"?ru:en,explanation:locale==="ru"?adviceRu:adviceEn,action:"",matched:true};
}
export const operatorDocs="https://prometheus-operator.dev/docs/api-reference/api/#monitoring.coreos.com/v1.PrometheusRule";
const help={
  strategy:["Неизвестная стратегия частичного ответа","Unknown partial response strategy","Выберите warn или abort для Thanos Ruler. При warn вычисление продолжается с предупреждением, при abort прерывается.","Choose warn or abort for Thanos Ruler. Warn continues evaluation with a warning. Abort stops the evaluation."],
  expr:["Неверный тип выражения в ресурсе","Invalid expression type in resource","Поле expr в PrometheusRule принимает строку PromQL или целое число. Дробную константу запишите в кавычках.","Use a PromQL string or an integer in expr. Quote a decimal constant so Kubernetes preserves the expression."],
  text:["Значение метки или аннотации должно быть строкой","Label or annotation requires a string","Заключите число или логическое значение в кавычки, чтобы YAML передал его оператору как текст.","Quote a numeric or boolean label or annotation to pass it to the operator as text."],
  limit:["Лимит группы должен быть целым числом","Rule group limit requires an integer","В limit задайте числом максимальное количество рядов или оповещений для одного правила в группе.","Set limit to an integer specifying the maximum series or alerts a rule in this group can produce."],
  duration:["Неверная длительность в манифесте правила","Invalid rule manifest duration","Используйте строку длительности, например 30s, 5m или 1h30m. Время удержания задают в for и keep_firing_for, сдвиг группы — в query_offset.","Use a duration string such as 30s, 5m or 1h30m. Set alert timing with for and keep_firing_for and the group offset with query_offset."],
  group:["Некорректное имя группы правил","Invalid rule group name","Каждой группе в spec.groups нужно непустое строковое имя. Проверьте поле name в указанном элементе.","Each entry in spec.groups needs a nonempty string name. Check this entry's name field."],
  structure:["Структура PrometheusRule не соответствует CRD","Invalid PrometheusRule structure","Проверьте указанное поле по схеме ресурса. В spec.groups перечисляются группы, в rules каждой группы — отдельные правила.","Check the reported field against the CRD. List groups in spec.groups and individual rules under each group's rules key."],
  yaml:["Не удалось разобрать YAML ресурса","Cannot read the rule manifest YAML","Проверьте отмеченную строку, отступы и ссылки на YAML-якоря в этом документе.","Check the reported line, indentation and YAML anchor references in this document."],
} as const;
export type OperatorCode=keyof typeof help;
export function operatorHelp(code:string,locale:"ru"|"en"){
  if(!Object.hasOwn(help,code))return;
  const item=help[code as OperatorCode],ru=locale==="ru";
  return {id:"prometheus-operator/"+code,documentation:operatorDocs,title:item[ru?0:1],explanation:item[ru?2:3],action:"",matched:true};
}
