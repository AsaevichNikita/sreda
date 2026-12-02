import {prometheusRuleHelp,promRuleCode} from "./prometheus-rule-help";
export const testDocs="https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/";
type Entry=[RegExp,string,string,string,string];
const catalog:Record<string,Entry>={
  "hist-duplicate":[/duplicate key .* in histogram/,"Поле гистограммы повторяется","Duplicate histogram field","Оставьте одно значение для каждого поля внутри {{…}}. Чтобы задать следующий отсчёт, начните новую гистограмму.","Specify each field only once inside {{…}}. Start another histogram to represent another sample."],
  "hist-descriptor":[/bad histogram descriptor found/,"Неизвестный элемент записи гистограммы","Unknown histogram descriptor","Проверьте имя поля и формат его значения. Для counter_reset_hint допустимы unknown, reset, not_reset и gauge.","Check the field name and its value. counter_reset_hint accepts unknown, reset, not_reset or gauge."],
  "hist-buckets":[/invalid character in buckets description/,"Неверная запись корзин гистограммы","Invalid histogram bucket list","Внутри квадратных скобок перечислите числовые отсчёты корзин через пробел.","Separate numeric bucket counts with spaces inside square brackets."],
  order:[/group name repeated in evaluation order:/,"Повтор в порядке вычисления групп","Repeated evaluation group","Оставьте каждое имя в group_eval_order один раз. Положение имени задаёт порядок вычисления.","Keep each name once in group_eval_order. Its position determines evaluation order."],
  "alert-name":[/misses required attribute alertname/,"У проверки нет имени оповещения","Missing alert name","Укажите в alertname имя из поля alert в файле правил.","Set alertname to the alert field of the rule being tested."],
  "alert-result":[/alertname: .*, time: [\s\S]*\bexp:/,"Оповещения отличаются от ожидания","Alert assertion failed","Сравните exp и got в момент eval_time. Проверьте for, входные отсчёты, метки и аннотации каждого сработавшего оповещения.","Compare exp and got at eval_time. Check the for duration, input samples, labels and annotations of each firing alert."],
  "sample-result":[/expr: .*, time: [\s\S]*\bexp:/,"Результат запроса отличается от ожидания","Sample assertion failed","Сравните значения и полный набор меток в exp и got. Проверьте, какой входной отсчёт доступен в eval_time.","Compare values and complete label sets in exp and got. Check which input sample exists at eval_time."],
  instant:[/rule result is not a vector or scalar/,"Выражение вернуло неподходящий тип","Unsupported expression result","В promql_expr_test ожидается один скаляр или мгновенный вектор. Для проверки окна выберите функцию, которая вычисляет по нему значение.","Use a scalar or an instant vector in promql_expr_test. To test a range, select a function that evaluates it."],
  "hist-count":[/expected 1 value, got/,"В ожидаемой гистограмме несколько отсчётов","Expected histogram contains multiple samples","Запишите один снимок гистограммы в exp_samples. Последовательности отсчётов задаются в input_series.","Specify one histogram snapshot per expected sample. Put sample sequences in input_series."],
  "hist-type":[/expected histogram, got/,"В поле histogram указано число","Number in the histogram field","Для обычного числового отсчёта используйте value. Чтобы проверить гистограмму, задайте её корзины и параметры в histogram.","Use value to assert a numeric sample. For a histogram, specify its buckets and parameters in histogram."],
  "sample-label":[/err: labels .*parse error/,"Неверные метки ожидаемого отсчёта","Invalid expected sample labels","В labels задайте конкретный набор меток. Запишите значение в двойных кавычках после знака равенства.","Describe the exact output label set in labels. Put a double-quoted label value after the equals sign."],
  "series-labels":[/parse error: .*in label set/,"Неверные метки входного ряда","Invalid input series labels","Введите имя метрики и конкретные метки входного ряда, например up{job=\"api\"}.","Specify a metric name and concrete input labels, for example up{job=\"api\"}."],
  "series-values":[/parse error: .*in series values/,"Ошибка в последовательности отсчётов","Invalid input sample sequence","Разделите отсчёты пробелами. Используйте _ для пропуска, stale для устаревания и x с целым числом для повторения.","Separate samples with spaces. Use _ for a missing sample, stale for staleness and x with an integer for repetitions."],
  glob:[/syntax error in pattern|bad pattern/,"Ошибка в маске файлов правил","Invalid rule file pattern","Проверьте маску в rule_files, в том числе парность квадратных скобок. Относительные пути отсчитываются от тестового YAML.","Check the rule_files glob, including paired brackets. Relative patterns start at the directory of the test YAML."],
  unmatched:[/WARNING: no file match pattern/,"По маске не найдено ни одного файла правил","Rule file pattern matched nothing","Сверьте rule_files с именем файла на диске. Тесты могут завершиться успешно даже без загруженного правила.","Check rule_files against the file on disk. Assertions may pass even when the intended rule was never loaded."],
  duration:[/unknown unit .* in duration|not a valid duration/,"Неверная длительность в тесте","Invalid test duration","Укажите интервал или момент проверки в формате Prometheus, например 1m или 30s.","Use a Prometheus duration such as 1m or 30s for the interval or evaluation time."],
  field:[/field .* not found in type main\./,"Неизвестное поле теста","Unknown rule test field","Проверьте написание ключа и его положение. Например, exp_samples относится к элементу promql_expr_test.","Check the key and its indentation level. For example, exp_samples belongs to an entry in promql_expr_test."],
  other:[/(?!)/,"Ошибка запуска теста правил","Rule test failed","Сверьте сообщение promtool с входными данными, указанными файлами правил и ожидаемым результатом.","Check the promtool message against the input series, referenced rules and expected output."],
};
export function testCode(message:string){
  const code=Object.keys(catalog).find(k=>catalog[k][0].test(message));
  if(code)return code;
  const query=promRuleCode(message);
  return query==="other"?"other":query;
}
export function promTestHelp(code:string,locale:"ru"|"en"){
  if(!Object.hasOwn(catalog,code))return prometheusRuleHelp(code,locale);
  const [,ru,en,adviceRu,adviceEn]=catalog[code];
  return {id:"prometheus-test/"+code,title:locale==="ru"?ru:en,explanation:locale==="ru"?adviceRu:adviceEn,
    documentation:testDocs,action:"",matched:true};
}
