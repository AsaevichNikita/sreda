import type { Diagnostic } from "./types";

const pom = "https://maven.apache.org/pom.html";
const model = "https://maven.apache.org/ref/3.9.11/maven-model/maven.html";
const dependencies =
  "https://maven.apache.org/guides/introduction/introduction-to-dependency-mechanism.html";
type Rule = {
  id: string;
  pattern: RegExp;
  ru: string;
  en: string;
  url: string;
  discussion?: string;
};
// Maven 3 reports model problems as text. Match the field and constraint together.
export const mavenModelRules: Rule[] = [
  {
    id: "aggregator-packaging",
    pattern: /^'packaging'.*Aggregator projects require 'pom' as packaging/i,
    ru: "Этот POM перечисляет модули. Укажите pom в packaging, если он должен собирать их вместе. Если это самостоятельное приложение, проверьте, откуда появился раздел modules.",
    en: "This POM declares modules. Use pom packaging to aggregate them. If this is a standalone application, check why the modules section was added.",
    url: "https://maven.apache.org/guides/introduction/introduction-to-the-pom.html#project-aggregation",
    discussion: "https://stackoverflow.com/questions/31970032",
  },
  {
    id: "duplicate-module",
    pattern: /^'modules\.module\[\d+\]' specifies duplicate child module /,
    ru: "Один дочерний модуль включён дважды. Оставьте один путь к его POM в modules, в том числе после объединения активных профилей.",
    en: "The same child module appears twice. Keep one path to its POM in the effective list of modules, including active profiles.",
    url: pom + "#aggregation-or-multi-module",
  },
  {
    id: "missing-module",
    pattern: /^Child module .+ of .+ does not exist/,
    ru: "Проверьте путь в modules относительно каталога этого POM. По нему должен находиться дочерний проект. Если модуль удалён намеренно, уберите его запись.",
    en: "Resolve the module path from the directory containing this POM. Restore the child project at that path, correct the entry or remove a module intentionally retired.",
    url: pom + "#aggregation-or-multi-module",
  },
  {
    id: "duplicate-dependency",
    pattern:
      /^'[^']*dependency\.\(groupId:artifactId:type:classifier\)' must be unique:/,
    ru: "Одна зависимость объявлена несколько раз с одинаковыми координатами, типом и классификатором. Объедините нужные версию, scope и exclusions в одном объявлении.",
    en: "Merge declarations with the same coordinates, type and classifier. Preserve the intended version, scope and exclusions in one dependency.",
    url: pom + "#dependencies",
    discussion: "https://stackoverflow.com/questions/37442320",
  },
  {
    id: "dependency-version",
    pattern: /^'[^']*dependency\.version' for .+ is missing/,
    ru: "Maven не получил версию зависимости. Укажите совместимую version или проверьте, что родительский POM либо импортированный BOM управляет именно этими координатами.",
    en: "Supply a compatible dependency version or check that a parent POM or imported BOM manages these exact coordinates.",
    url: dependencies + "#dependency-management",
  },
  {
    id: "dependency-scope",
    pattern: /^'[^']*dependency\.scope' for .+ must be one of /,
    ru: "У этой зависимости неизвестный scope. Выберите compile для компиляции и запуска, provided для библиотеки, которую при запуске предоставит контейнер, runtime для зависимости времени выполнения или test для тестов.",
    en: "Choose compile for compilation and execution, provided for a library supplied at runtime by the container, runtime for execution without main-source compilation, or test for the test classpath.",
    url: dependencies + "#dependency-scope",
  },
  {
    id: "self-dependency",
    pattern: /^'[^']*dependenc[^']*' for .+ is referencing itself/,
    ru: "Проект указал самого себя как зависимость. Сверьте координаты. Если нужен общий код, вынесите его в отдельный модуль.",
    en: "The dependency resolves to this project itself. Check its coordinates or move shared code into a separate module.",
    url: pom + "#dependencies",
  },
  {
    id: "import-type",
    pattern:
      /^'[^']*dependency\.type' for .+ must be 'pom' to import the managed dependencies/,
    ru: "Импорт BOM требует type со значением pom и scope со значением import внутри dependencyManagement. Проверьте, что указанные координаты принадлежат BOM.",
    en: "A BOM import needs type pom and scope import inside dependencyManagement. Check that the coordinates identify the intended BOM.",
    url: dependencies + "#importing-dependencies",
  },
  {
    id: "import-classifier",
    pattern:
      /^'[^']*dependency\.classifier' for .+ must be empty, imported POM cannot have a classifier/,
    ru: "Для импорта BOM укажите координаты его POM и удалите classifier из импортируемой зависимости.",
    en: "Import the BOM using its POM coordinates and remove the classifier from that import.",
    url: dependencies + "#importing-dependencies",
  },
  {
    id: "system-path-scope",
    pattern: /^'[^']*dependency\.systemPath' for .+ must be omitted/,
    ru: "Путь systemPath применяется только при scope system. Для обычной зависимости удалите systemPath и разрешайте артефакт по координатам.",
    en: "Only system-scoped dependencies use systemPath. Remove the path for a normal dependency and resolve it by its coordinates.",
    url: dependencies + "#system-dependencies",
  },
  {
    id: "dynamic-version",
    pattern: /^'[^']*dependency\.version' for .+ is either LATEST or RELEASE/,
    ru: "Замените LATEST или RELEASE конкретной проверенной версией либо унаследуйте версию из dependencyManagement. Так повторная сборка выберет тот же артефакт.",
    en: "Replace LATEST or RELEASE with a tested version or inherit one from dependencyManagement so subsequent builds select the same artifact.",
    url: pom + "#dependency-version-requirement-specification",
  },
  {
    id: "duplicate-plugin",
    pattern:
      /^'[^']*plugin\.\(groupId:artifactId\)' must be unique but found duplicate declaration of plugin /,
    ru: "Плагин с этими координатами уже объявлен. Перенесите нужные executions и configuration в одно объявление плагина.",
    en: "Merge the executions and configuration into one declaration of this plug-in.",
    url: pom + "#plugins",
  },
  {
    id: "duplicate-execution",
    pattern:
      /^'[^']*executions\.execution\.id' must be unique but found duplicate execution/,
    ru: "Два запуска одного плагина имеют одинаковый id. Задайте каждому своё имя или объедините goals в одном execution.",
    en: "Give each execution of this plug-in a distinct ID, or combine its goals in one execution.",
    url: pom + "#plugins",
  },
  {
    id: "plugin-version",
    pattern: /^'[^']*plugin\.version' for .+ is missing/,
    ru: "Укажите конкретную версию плагина в plugins или унаследуйте её из pluginManagement родительского проекта.",
    en: "Declare a specific plug-in version in plugins or inherit it from the parent's pluginManagement.",
    url: pom + "#plugin-management",
    discussion: "https://stackoverflow.com/questions/37442320",
  },
  {
    id: "duplicate-profile",
    pattern:
      /^'profiles\.profile\.id' must be unique but found duplicate profile/,
    ru: "В одном POM повторяется id профиля. Объедините настройки одного профиля или дайте двум разным профилям отдельные id.",
    en: "Merge the settings for one profile or use distinct IDs for two different profiles in the same POM.",
    url: pom + "#profiles",
  },
  {
    id: "duplicate-repository",
    pattern: /^'[^']*(?:repository|pluginRepository)\.id' must be unique:/i,
    ru: "Репозитории внутри одного списка имеют одинаковый id. Объедините дубликаты или укажите разные id и сверьте ссылки в settings.xml.",
    en: "Repository IDs must be distinct within the list. Merge duplicate entries or assign separate IDs and update settings.xml references.",
    url: pom + "#repositories",
  },
  {
    id: "invalid-id",
    pattern:
      /^'(?:groupId|artifactId)' with value '.+' does not match a valid id pattern/,
    ru: "Проверьте написание координат проекта. Для идентификатора используйте латинские буквы, цифры, точки, дефисы и подчёркивания без пробелов.",
    en: "Use a Maven identifier made of ASCII letters, digits, dots, hyphens and underscores, without spaces.",
    url: "https://maven.apache.org/guides/mini/guide-naming-conventions.html",
  },
  {
    id: "model-version",
    pattern:
      /^'modelVersion' of '.+' is (?:not supported|older than|newer than)/,
    ru: "Maven 3 читает модель POM версии 4.0.0. Проверьте modelVersion и совместимость используемого Maven с форматом проекта. Версию приложения задаёт поле version.",
    en: "Maven 3 reads POM model version 4.0.0. Check modelVersion and the Maven version required for this project. The separate version element identifies the application version.",
    url: model,
  },
  {
    id: "parent-self",
    pattern:
      /^'parent\.artifactId' must be changed, the parent element cannot have the same groupId:artifactId as the project/,
    ru: "Проверьте координаты parent. Ссылка должна вести на отдельный родительский POM.",
    en: "Check the parent coordinates. They must identify a separate parent POM.",
    url: pom + "#inheritance",
  },
  {
    id: "xml-tag",
    pattern: /^(?:Malformed|Non-parseable) POM .*Unrecognised tag:/,
    ru: "Maven не распознал XML-элемент в этом месте. Проверьте его имя, регистр и родительский элемент по структуре POM.",
    en: "Check the element's name, case and parent against the POM model. Maven did not recognize it at this location.",
    url: model,
  },
  {
    id: "xml-end-tag",
    pattern: /^Non-parseable POM .*end tag name .* must match start tag name /,
    ru: "Закрывающий XML-тег не совпадает с открывающим. Сверьте вложенность и имена тегов рядом с указанной позицией.",
    en: "The closing XML tag does not match the open element. Check tag names and nesting around the reported position.",
    url: model,
  },
  {
    id: "repeated-tag",
    pattern: /^Non-parseable POM .*Duplicated tag:/i,
    ru: "В этом месте POM допускает один такой элемент. Объедините содержимое повторяющихся разделов, сохранив нужные дочерние записи.",
    en: "This POM element can appear only once here. Merge the repeated sections and keep the child entries you need.",
    url: model,
  },
  {
    id: "project-coordinate",
    pattern: /^'(?:groupId|artifactId|version)' is missing\./,
    ru: "Для проекта нужны groupId, artifactId и version. Укажите отсутствующее значение в project. GroupId и version также можно унаследовать от родительского POM.",
    en: "Give the project its missing coordinate. Each project needs an artifactId, and its groupId and version can be declared locally or inherited from a parent.",
    url: pom + "#maven-coordinates",
  },
  {
    id: "coordinate-expression",
    pattern:
      /^'(?:groupId|artifactId|version)' contains an expression but should be a constant/,
    ru: "В координатах проекта используется выражение. Задайте постоянный идентификатор. Если версия приходит из CI, проверьте поддержку revision, sha1 или changelist в используемой версии Maven.",
    en: "Use a stable project coordinate. For CI-provided versions use a supported revision, sha1 or changelist placeholder.",
    url: "https://maven.apache.org/guides/mini/guide-maven-ci-friendly.html",
  },
  {
    id: "repository-reserved",
    pattern: /^'[^']*repository\.id'.*must not be 'local'/i,
    ru: "Имя local зарезервировано для локального кэша Maven. Назовите удалённый репозиторий иначе и проверьте соответствующий server в settings.xml.",
    en: "Maven reserves local for its local repository. Give the remote repository a different ID and update any corresponding server entry in settings.xml.",
    url: pom + "#repositories",
  },
  {
    id: "repository-url",
    pattern:
      /^'[^']*(?:repository|pluginRepository)\.?\[[^']*\]\.url' is missing/i,
    ru: "У записи репозитория отсутствует URL. Укажите адрес того репозитория, из которого проект должен загружать артефакты.",
    en: "Supply the URL of the intended artifact repository in the repository declaration.",
    url: pom + "#repositories",
  },
  {
    id: "repository-layout",
    pattern: /^'[^']*repository\.layout'.*uses the unsupported value 'legacy'/i,
    ru: "Проверьте, что сервер предоставляет стандартную структуру репозитория Maven. Для такого сервера удалите layout legacy или укажите default.",
    en: "Check that the server serves a standard Maven repository. For that layout, remove legacy or set the layout to default.",
    url: pom + "#repositories",
  },
  {
    id: "boolean",
    pattern: /^'[^']+'(?: for .+)? must be 'true' or 'false' but is /,
    ru: "Это поле принимает true или false. Используйте значение, соответствующее нужному поведению, и проверьте свойство, если оно подставляется через выражение.",
    en: "Set this field to true or false according to the intended behavior. If it is interpolated, check the source property.",
    url: model,
  },
  {
    id: "resource-directory",
    pattern: /^'[^']*(?:resource|testResource)\.directory' is missing/i,
    ru: "Укажите в directory папку исходных ресурсов. Для тестовых ресурсов проверьте testResources. Относительный путь отсчитывается от каталога модуля.",
    en: "Set directory to the resource source directory, relative to the module for a relative path. Check testResources for test-only inputs.",
    url: pom + "#resources",
  },
  {
    id: "system-path-absolute",
    pattern:
      /^'[^']*dependency\.systemPath' for .+ must specify an absolute path/,
    ru: "Для scope system Maven ожидает абсолютный путь к JAR после подстановки свойств. Для распространяемого артефакта предпочтительна обычная зависимость по координатам.",
    en: "A system-scoped dependency needs an absolute JAR path after property interpolation. For a published artifact use normal repository coordinates.",
    url: dependencies + "#system-dependencies",
  },
  {
    id: "unresolved-parent",
    pattern: /^Non-resolvable parent POM /,
    ru: "Maven не нашёл родительский POM. Сверьте его координаты и relativePath от дочернего модуля. Для опубликованного родителя проверьте репозитории и доступность указанной версии.",
    en: "Check the parent coordinates and resolve relativePath from the child module. For a published parent, verify the repository and version.",
    url: pom + "#inheritance",
    discussion: "https://stackoverflow.com/questions/7612309",
  },
];
export function mavenValueRange(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
) {
  if (
    issue.source !== "Maven" ||
    stamp === undefined ||
    stamp !== issue.buildSourceStamp
  )
    return;
  const start = issue.column - 1;
  if (start < 0) return;
  const tag =
    issue.code === "aggregator-packaging"
      ? "packaging"
      : issue.code === "dependency-scope"
        ? "scope"
        : undefined;
  const bad =
    tag === "packaging"
      ? /^'packaging' with value '([^']+)'/.exec(issue.message)?.[1]
      : / but is '([^']+)'\./.exec(issue.message)?.[1];
  if (
    !tag ||
    !bad ||
    !line.slice(0, start).endsWith("<" + tag + ">") ||
    !line.slice(start).startsWith(bad + "</" + tag + ">")
  )
    return;
  return { start, end: start + bad.length, tag, bad };
}
export function mavenValueFixes(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
  uri: string,
) {
  const range = mavenValueRange(issue, line, stamp);
  if (!range) return [];
  const allowed = / must be one of \[([^\]]+)\]/
    .exec(issue.message)?.[1]
    .split(/,\s*/);
  // System scope also requires a path. A scalar edit alone cannot supply it.
  const values =
    range.tag === "packaging"
      ? ["pom"]
      : ["compile", "provided", "runtime", "test"].filter((s) =>
          allowed?.includes(s),
        );
  const row = issue.line - 1;
  const prefix = range.bad.toLowerCase();
  return values.map((value) => {
    const title =
      range.tag === "packaging"
        ? "Use pom packaging for the aggregator"
        : "Use dependency scope " + value;
    return {
      title,
      kind: "quickfix",
      isPreferred:
        range.tag === "packaging" ||
        (prefix.length >= 2 && value.startsWith(prefix)),
      sredaTitle: {
        ru:
          range.tag === "packaging"
            ? "Указать pom для сборки модулей"
            : "Указать область зависимости " + value,
        en: title,
      },
      sredaPreview: line.slice(0, range.start) + value + line.slice(range.end),
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: { line: row, character: range.start },
                end: { line: row, character: range.end },
              },
              newText: value,
            },
          ],
        },
      },
    };
  });
}
