import type { Diagnostic } from "./types";
import type { ManifestEdit } from "./manifest-edit";

const reference = "https://go.dev/ref/mod";
export const goReplaceDiscussion =
  "https://stackoverflow.com/questions/55533971";

function rule(
  id: string,
  match: RegExp,
  section: string,
  ru: string,
  en: string,
) {
  const url = section.startsWith("https://")
    ? section
    : reference + "#" + section;
  return { id, match, url, ru, en };
}

export const goModuleRules = [
  rule(
    "major-version",
    /version ".+" invalid: should be v\d/,
    "major-version-suffixes",
    "Сверьте версию в require с путём модуля. Для обычного модуля версии v2 и выше в пути модуля и импорта нужен соответствующий суффикс, например /v2. Если нужен API v1, выберите опубликованную версию v1.",
    "Make the required version agree with the module path. Ordinary modules at v2 and above use a matching suffix such as /v2 in the module and import paths. Choose a published v1 version if the program needs the v1 API.",
  ),
  rule(
    "local-version",
    /replacement module directory path .+ cannot have version/,
    "go-mod-file-replace",
    "Локальный каталог уже определяет содержимое замены. Уберите версию справа от пути к каталогу. Версия слева от => может ограничивать правило одной версией.",
    "The local directory already selects the replacement contents. Remove the version after the directory path. A version on the left of => can limit the replacement to one version.",
  ),
  rule(
    "replace-path",
    /replacement module without version must be directory path/,
    "go-mod-file-replace",
    "Для локального модуля укажите путь к каталогу с его go.mod, например ./lib. Для опубликованного модуля укажите справа путь модуля и версию.",
    "For a local module, point to the directory containing its go.mod, for example ./lib. For a published module, specify its module path and version on the right.",
  ),
  rule(
    "replace-syntax",
    /usage: replace module\/path/,
    "go-mod-file-replace",
    "Между исходным модулем и заменой поставьте =>. Справа укажите либо локальный каталог, либо путь опубликованного модуля с версией.",
    "Separate the original module and replacement with =>. Supply either a local directory or a published module path and version on the right.",
  ),
  rule(
    "replace-manifest",
    /\(replaced by .+\): reading .+go\.mod: open /,
    "go-mod-file-replace",
    "Go попытался прочитать go.mod локальной замены. Проверьте путь относительно файла с правилом replace и убедитесь, что в целевом каталоге есть читаемый go.mod.",
    "Go tried to read the local replacement's go.mod. Resolve the path relative to the file declaring the replacement and check that the target directory contains a readable go.mod.",
  ),
  rule(
    "replace-conflict",
    /conflicting replacements for /,
    "go-mod-file-replace",
    "Для одного модуля и версии выбраны разные замены. Сопоставьте пути из сообщения и оставьте одну подходящую замену. В рабочей области общую замену можно задать в go.work.",
    "Two replacements select different locations for the same module and version. Compare the paths in the message and select one. A workspace-wide replacement can be declared in go.work.",
  ),
  rule(
    "duplicate-directive",
    /repeated (?:module|go|toolchain) statement/,
    "go-mod-file",
    "Эта директива уже объявлена. Сравните оба значения и оставьте одно, подходящее для модуля или рабочей области.",
    "This directive has already been declared. Compare both values and retain the one intended for the module or workspace.",
  ),
  rule(
    "unknown-directive",
    /unknown (?:directive|block type):/,
    "go-mod-file",
    "Go не распознаёт имя директивы. Проверьте написание и доступность директивы в установленной версии Go. Проверьте также лишние скобки между директивами.",
    "Go could not recognize the directive name. Check its spelling and whether your Go version supports it. Check for stray parentheses between directives as well.",
  ),
  rule(
    "go-version",
    /invalid go version /,
    "go-mod-file-go",
    "После go укажите минимальную версию языка в числовом формате, например 1.24.0. Имя инструментария с префиксом go относится к директиве toolchain.",
    "Write the minimum Go version as a number, for example 1.24.0. Toolchain names with a go prefix belong in the toolchain directive.",
  ),
  rule(
    "module-missing",
    /missing module declaration/,
    "go-mod-file-module",
    "Добавьте в go.mod строку module с путём этого модуля. Этот путь задаёт общий префикс импортов его пакетов.",
    "Declare this module's path with a module line in go.mod. This path is the import prefix of the packages in the module.",
  ),
  rule(
    "module-arguments",
    /usage: module module\/path/,
    "go-mod-file-module",
    "Укажите единственный путь модуля после module. Версия зависимости задаётся рядом с её путём в require.",
    "Supply one module path after module. A dependency version belongs beside its path in a require directive.",
  ),
  rule(
    "dependency-arguments",
    /usage: (?:require|exclude) module\/path v1\.2\.3/,
    "go-mod-file",
    "В записи require или exclude нужны путь модуля и точная версия, например example.com/lib v1.2.3. В блоке записывайте каждую пару на отдельной строке.",
    "A require or exclude entry needs both a module path and an exact version, such as example.com/lib v1.2.3. Put each pair on its own line inside a block.",
  ),
  rule(
    "open-block",
    /unterminated block started at /,
    "go-mod-file",
    "У блока осталась открывающая скобка. Найдите начало блока по позиции в сообщении Go и завершите его отдельной строкой с закрывающей скобкой.",
    "A directive block is still open. Use the opening position in Go's message to locate it, then close the block with a closing parenthesis on its own line.",
  ),
  rule(
    "block-trailing",
    /expected newline after closing paren/,
    "go-mod-file",
    "После закрывающей скобки блока начните следующую директиву с новой строки.",
    "Start the next directive on a new line after the block's closing parenthesis.",
  ),
  rule(
    "unclosed-string",
    /unexpected (?:newline|EOF) in string/,
    "go-mod-file",
    "Завершите строку парной кавычкой в этой же строке файла. Для пути без пробелов кавычки обычно можно опустить.",
    "Close the quoted token on the same line. A path without spaces can usually be written without quotes.",
  ),
  rule(
    "block-comment",
    /mod files must use \/\/ comments/,
    "go-mod-file",
    "В файле модуля комментарий начинается с //. Для многострочного текста поставьте // перед каждой строкой комментария.",
    "A module-file comment starts with //. Prefix every line of a multiline comment with //.",
  ),
  rule(
    "retract-interval",
    /^expected (?:'\[' or version|version after '(?:\[|,)'|'(?:,|\])' after version)$/,
    "go-mod-file-retract",
    "Для одного отзыва укажите версию. Для интервала запишите обе границы в квадратных скобках через запятую, например [v1.0.0, v1.0.2].",
    "Specify one version to retract a single release. For an interval, include both bounds separated by a comma inside square brackets, for example [v1.0.0, v1.0.2].",
  ),
  rule(
    "godebug-syntax",
    /usage: godebug key=value/,
    "go-mod-file-godebug",
    "Одна запись godebug задаёт пару имя=значение. Для нескольких настроек используйте отдельные строки.",
    "Each godebug entry sets one name=value pair. Put multiple settings on separate lines.",
  ),
  rule(
    "godebug-unknown",
    /unknown godebug /,
    "https://go.dev/doc/godebug",
    "Проверьте имя параметра GODEBUG в списке для используемой версии Go. Допустимые параметры зависят от версии инструментария.",
    "Look up the GODEBUG setting for the Go toolchain in use. Available settings depend on its version.",
  ),
  rule(
    "toolchain-name",
    /invalid toolchain version /,
    "https://go.dev/doc/toolchain",
    "В toolchain укажите имя инструментария, например go1.24.0, или default. Минимальная требуемая версия задаётся отдельной директивой go.",
    "Use a toolchain name such as go1.24.0 or default. The separate go directive declares the minimum required version.",
  ),
  rule(
    "tool-arguments",
    /tool directive expects exactly one argument/,
    "go-mod-file-tool",
    "Укажите один путь пакета команды на запись tool. Версию модуля, предоставляющего команду, задайте через require.",
    "Provide one command-package import path per tool entry. Select the version of the module providing that package with require.",
  ),
  rule(
    "toolchain-minimum",
    /requires go >= .+\(running go /,
    "https://go.dev/doc/toolchain",
    "Версия Go ниже минимума проекта. Выберите совместимый инструментарий и проверьте настройку GOTOOLCHAIN. Перед снижением минимума проверьте требования кода и зависимостей.",
    "The running Go toolchain is older than the project minimum. Select a compatible toolchain and check GOTOOLCHAIN. Verify code and dependency requirements before lowering the minimum.",
  ),
  rule(
    "work-missing",
    /cannot load module .+ listed in go\.work file: open /,
    "go-work-file-use",
    "Путь в use считается от каталога go.work. Проверьте, что каталог доступен и в нём есть go.mod нужного модуля.",
    "A use path is relative to the directory containing go.work. Check that the directory exists and contains the intended module's go.mod.",
  ),
  rule(
    "work-duplicate-path",
    /^path .+ appears multiple times in workspace/,
    "go-work-file-use",
    "Несколько записей use ведут к одному каталогу. Оставьте одно вхождение этого пути.",
    "Multiple use entries resolve to the same directory. Keep one entry for that directory.",
  ),
  rule(
    "work-version",
    /listed in go\.work file requires go >= .+, but go\.work lists go /,
    "https://go.dev/doc/toolchain",
    "Версия в go.work должна покрывать минимум каждого модуля из use. Проверьте требование самого нового модуля и версию установленного Go.",
    "Set the workspace go version to at least the highest minimum declared by its modules. Check that the installed Go toolchain supports that version.",
  ),
  rule(
    "work-duplicate-module",
    /^module .+ appears multiple times in workspace/,
    "workspaces",
    "Каталоги из use объявляют одинаковый module в своих go.mod. Выберите нужную копию или задайте отдельным модулям разные пути и обновите их импорты.",
    "Directories listed in use declare the same module path in their go.mod files. Select one copy or assign distinct module paths and update the imports.",
  ),
  rule(
    "work-unlisted",
    /directory prefix .+ does not contain modules listed in go\.work/,
    "go-work-file-use",
    "Открытый каталог отсутствует среди модулей рабочей области. Добавьте в use каталог с нужным go.mod или запустите команду из включённого модуля.",
    "The selected directory is outside the workspace modules. Add the directory containing its go.mod to use or run the command from an included module.",
  ),
  rule(
    "work-use",
    /usage: use local\/dir/,
    "go-work-file-use",
    "Укажите один локальный каталог на запись use. Чтобы включить несколько модулей, поместите пути на отдельных строках внутри блока use.",
    "Provide one local directory per use entry. To include several modules, put the paths on separate lines in a use block.",
  ),
  rule(
    "work-replace",
    /^workspace module .+ is replaced at all versions/,
    "go-work-file-replace",
    "Модуль из use одновременно заменён для всех версий. Выберите нужный каталог в use или ограничьте замену конкретной версией.",
    "A module included with use also has an all-versions replacement. Select the intended directory with use or restrict the replacement to one version.",
  ),
];

export function goModuleEdit(
  issue: Diagnostic,
  line: string,
  stamp?: number,
): ManifestEdit | undefined {
  if (
    issue.source !== "Go modules" ||
    stamp === undefined ||
    stamp !== issue.buildSourceStamp ||
    line !== issue.reportedSourceLine
  )
    return;
  if (issue.code === "local-version") {
    const found = /=>\s+(?:"[^"]+"|\S+?)(\s+v\d[^\s]*)(?=\s*(?:\/\/|$))/.exec(
      line,
    );
    if (found) {
      const end = found.index + found[0].length;
      return {
        start: end - found[1].length,
        end,
        replacement: "",
        ru: "Убрать версию после локального пути",
        en: "Remove the version after the local directory",
      };
    }
  }
  if (issue.code === "replace-syntax") {
    const found =
      /^\s*(?:replace\s+)?[^\s"/]+(?:\/[^\s"]+)*(?:\s+v\d\S*)?\s+(->)(?=\s+\S)/.exec(
        line,
      );
    if (found) {
      const end = found.index + found[0].length;
      return {
        start: end - 2,
        end,
        replacement: "=>",
        ru: "Использовать => для замены модуля",
        en: "Use => for the module replacement",
      };
    }
  }
  if (issue.code === "unknown-directive") {
    const found = /^\s*requires(?=\s)/.exec(line);
    if (found)
      return {
        start: found[0].length - 8,
        end: found[0].length,
        replacement: "require",
        ru: "Исправить директиву на require",
        en: "Change the directive to require",
      };
  }
  if (issue.code === "block-comment") {
    const found = /^(\s*)\/\*((?:(?!\*\/).)*)\*\/(\s*)$/.exec(line);
    if (found)
      return {
        start: found[1].length,
        end: line.length - found[3].length,
        replacement: "//" + found[2],
        ru: "Преобразовать в комментарий //",
        en: "Convert to a // comment",
      };
  }
}
