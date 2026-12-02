import inventory from "./loki-options.json" with {type:"json"};

export interface LokiOption {
  path: string;
  kind: "boolean" | "number" | "duration";
  good: string;
  bad: string;
  section: string;
  group: string;
}

export const lokiSource = "Grafana Loki";
export const lokiManual = "https://grafana.com/docs/loki/latest/configure/";
export const lokiOptions = new Map((inventory as LokiOption[]).map(option => [option.path, option]));
const optionUrl = (option: LokiOption) => lokiManual + "#" + (option.section === "root"
  ? "supported-contents-and-default-values-of-lokiyaml" : option.section);
export const lokiUrls = [...new Set([lokiManual, ...[...lokiOptions.values()].map(optionUrl)])];

export function lokiHelp(code: string, locale: "ru" | "en") {
  const option = lokiOptions.get(code);
  if (!option) return;
  const ru = locale === "ru";
  const explanation = ru ? {
    boolean: "Для «" + code + "» Loki ожидает логическое значение.",
    number: "Для «" + code + "» Loki ожидает число YAML.",
    duration: "Для «" + code + "» Loki ожидает длительность с единицей измерения.",
  }[option.kind] : {
    boolean: "Loki expects a boolean for '" + code + "'.",
    number: "Loki expects a YAML number for '" + code + "'.",
    duration: "Loki expects a duration with a time unit for '" + code + "'.",
  }[option.kind];
  const action = ru ? {
    boolean: "Укажите true или false.",
    number: "Укажите число без кавычек. Допустимый диапазон зависит от параметра.",
    duration: "Запишите значение с единицей, например 30s, 5m или 1h. Дополнительные единицы зависят от параметра.",
  }[option.kind] : {
    boolean: "Use true or false.",
    number: "Enter the number without quotes. The allowed range depends on the option.",
    duration: "Add a time unit, for example 30s, 5m, or 1h. Supported units depend on the option.",
  }[option.kind];
  return {explanation, action, documentation: optionUrl(option)};
}
