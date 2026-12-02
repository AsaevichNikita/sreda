import catalog from "./alloy-catalog.json" with {type:"json"};

interface Site {
  known: string[];
  arguments: Record<string, string>;
  blocks: Record<string, string>;
  required: string[];
  anchor: string;
}
export const alloyCatalog = new Map(Object.entries(catalog as Record<string, {url: string; sites: Record<string, Site>}>));
export const alloySource = "Grafana Alloy";
export const alloySyntaxDocs = "https://grafana.com/docs/alloy/latest/get-started/syntax/";
const documentation = (url: string, anchor: string) => anchor ? url + "#" + anchor : url;
export const alloyUrls = [alloySyntaxDocs, ...new Set([...alloyCatalog.values()].flatMap(component => [
  component.url, ...Object.values(component.sites).map(site => documentation(component.url, site.anchor)),
]))];

export function alloyHelp(code: string, locale: "ru" | "en") {
  const ru = locale === "ru";
  if (code === "syntax/assignment") return {
    explanation:ru ? "В Alloy имя аргумента отделяется от значения знаком =." : "Alloy uses = to separate an argument name from its value.",
    action:ru ? "Замените двоеточие на =." : "Replace the colon with =.",
    documentation:alloySyntaxDocs,
  };
  const [kind, name, ...path] = code.split("/");
  const field = path.pop();
  const component = alloyCatalog.get(name);
  const site = component?.sites[path.join("/")];
  if (!component || !site || !field) return;
  const location = [name, ...path].join(" → ");
  const explain = ru ? {
    argument:"В «" + location + "» имя аргумента записано с опечаткой. Допустимое имя — «" + field + "».",
    block:"В «" + location + "» имя вложенного блока записано с опечаткой. Допустимое имя — «" + field + "».",
    missing:"В «" + location + "» отсутствует обязательный аргумент «" + field + "».",
  } : {
    argument:"An argument name in '" + location + "' looks misspelled. The supported name is '" + field + "'.",
    block:"A nested block name in '" + location + "' looks misspelled. The supported name is '" + field + "'.",
    missing:"The required argument '" + field + "' is missing from '" + location + "'.",
  };
  const explanation = explain[kind as keyof typeof explain];
  if (!explanation) return;
  const action = kind === "missing"
    ? (ru ? "Добавьте аргумент в этот блок и укажите значение для своей конфигурации." : "Add the argument to this block and set its value for your configuration.")
    : (ru ? "Исправьте имя. Alt+Enter применяет замену с сохранением остального блока." : "Correct the name. Alt+Enter applies the replacement and preserves the rest of the block.");
  return {explanation, action, documentation:documentation(component.url, site.anchor)};
}
