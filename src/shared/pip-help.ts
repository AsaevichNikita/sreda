import type { Diagnostic } from "./types";
import { manifestFix } from "./manifest-edit";

const requirements =
  "https://pip.pypa.io/en/stable/reference/requirements-file-format/";
const specifiers =
  "https://packaging.python.org/en/latest/specifications/dependency-specifiers/";
const versions =
  "https://packaging.python.org/en/latest/specifications/version-specifiers/";
const hashes = "https://pip.pypa.io/en/stable/topics/secure-installs/";
const resolver =
  "https://pip.pypa.io/en/stable/topics/dependency-resolution/#dealing-with-dependency-conflicts";
const wheels =
  "https://packaging.python.org/en/latest/specifications/binary-distribution-format/";
const constraints =
  "https://pip.pypa.io/en/stable/user_guide/#constraints-files";
const localProject =
  "https://pip.pypa.io/en/stable/topics/local-project-installs/";
export const pipConflictDiscussion =
  "https://stackoverflow.com/questions/74190982";

function rule(
  id: string,
  match: RegExp,
  ru: string,
  en: string,
  url = specifiers,
) {
  return { id, match, ru, en, url };
}
// The identifiers below are Sreda's cause labels. pip normally emits prose.
const buildSystem =
  "https://packaging.python.org/en/latest/specifications/pyproject-toml/#the-build-system-table";
export const pipBuildRules = [
  rule(
    "build-requires-missing",
    /^error: missing-pyproject-build-system-requires$/m,
    "В таблице [build-system] укажите requires со списком зависимостей, нужных для запуска сборщика. Для полностью автономного сборщика допустим пустой список.",
    "Add requires to [build-system] and list the packages needed to run the backend. An in-tree backend with no dependencies can use an empty list.",
    buildSystem,
  ),
  rule(
    "build-requires-type",
    /^error: invalid-pyproject-build-system-requires[\s\S]*It is not a list of strings/m,
    "В [build-system] значение requires должно быть массивом строк TOML. Даже одна зависимость указывается в квадратных скобках.",
    "Use a TOML array of strings for build-system.requires, including when the backend has only one dependency.",
    buildSystem,
  ),
  rule(
    "build-requires-specifier",
    /^error: invalid-pyproject-build-system-requires[\s\S]*It contains an invalid requirement/m,
    "Проверьте указанную зависимость в build-system.requires. Каждый элемент массива содержит имя пакета и допустимое ограничение версии в синтаксисе PEP 508.",
    "Correct the reported element of build-system.requires. Each string must be a valid PEP 508 requirement.",
    buildSystem,
  ),
  rule(
    "build-toml",
    /(?:^|[\\/])pyproject\.py["'][^\n]*in load_pyproject_toml[\s\S]*^tomllib\.TOMLDecodeError:/m,
    "Чтение pyproject.toml остановилось на синтаксической ошибке TOML. Проверьте значение, кавычки, запятые и скобки в указанной позиции.",
    "Check the TOML value, quotes, separators and delimiters at the parser position in pyproject.toml.",
    "https://toml.io/en/v1.0.0",
  ),
  rule(
    "backend-unavailable",
    /^pip\._vendor\.pyproject_hooks\._impl\.BackendUnavailable: Cannot (?:import |find module )/m,
    "В изолированном окружении сборки не загрузился модуль build-backend. Проверьте его имя и зависимости в requires. Для собственного модуля проверьте backend-path.",
    "Check the build-backend import name and its dependencies in requires. For an in-tree backend also check backend-path.",
    buildSystem,
  ),
  rule(
    "build-dependency-install",
    /^ERROR: Failed to build '.+' when installing build dependencies\s*$/m,
    "Установка зависимостей сборщика завершилась до сборки пакета. Проверьте build-system.requires и доступность его пакетов в источниках, перечисленных pip.",
    "Inspect build-system.requires and the inner installer messages. The backend dependencies must be available from the configured sources.",
    "https://pip.pypa.io/en/stable/reference/build-system/pyproject-toml/#build-time-dependencies",
  ),
];
export const pipRules = [
  rule(
    "requirement-name",
    /Expected package name at the start of dependency specifier/i,
    "Перед ограничением версии укажите имя дистрибутива из реестра пакетов.",
    "Put the distribution name before its version constraint.",
  ),
  rule(
    "version-operator",
    /Expected semicolon \(after name with no version specifier\)|= is not a valid operator/i,
    "Проверьте знак после имени пакета. Точная версия записывается через ==, нижняя граница через >=, верхняя через <=. Условие для окружения начинается с точки с запятой.",
    "Check the operator after the name. Use == for an exact version, >= or <= for bounds, and a semicolon before an environment marker.",
  ),
  rule(
    "specifier-separator",
    /Expected comma \(within version specifier\)/i,
    "Проверьте конец версии и разделите несколько ограничений запятой, например >=1.0,<2.0.",
    "Check the end of the version and separate multiple constraints with a comma, for example >=1.0,<2.0.",
  ),
  rule(
    "extras-separator",
    /Expected comma between extra names/i,
    "Разделите названия дополнительных наборов зависимостей запятой внутри квадратных скобок.",
    "Separate extra names inside the brackets with a comma.",
  ),
  rule(
    "extra-name",
    /Expected extra name after comma/i,
    "После запятой укажите ещё один extra или уберите последнюю запятую перед закрывающей скобкой.",
    "Add the missing extra name or remove the trailing comma before the closing bracket.",
  ),
  rule(
    "extras-bracket",
    /Expected matching RIGHT_BRACKET .* after extras/i,
    "Закройте список extras квадратной скобкой перед версией или концом строки.",
    "Close the extras list with ] before the version or the end of the requirement.",
  ),
  rule(
    "version-parenthesis",
    /Expected matching RIGHT_PARENTHESIS .* after version specifier/i,
    "Закройте круглую скобку вокруг диапазона версий или запишите диапазон без обеих скобок.",
    "Close the parenthesis around the version range, or omit both parentheses.",
  ),
  rule(
    "wildcard-comparison",
    /suffix can only be used with .*operators/i,
    "Для семейства версий, например 1.*, подходят == и !=. Для границы диапазона укажите конкретную версию.",
    "Use == or != with a version prefix such as 1.*. Use an explicit version for a range boundary.",
    versions,
  ),
  rule(
    "local-version",
    /Local version label can only be used/i,
    "Для сравнения с локальной сборкой, например 1.0+local, подходят == и !=. Для границы используйте публичную версию.",
    "Use an equality or exclusion specifier for a local build label, or use its public version for a boundary.",
    versions,
  ),
  rule(
    "direct-url",
    /Expected URL after @/i,
    "После @ укажите адрес нужного архива пакета. Если устанавливаете из индекса, укажите имя пакета и диапазон версии.",
    "Supply the archive URL after @, or use a package name and version constraint for an index installation.",
  ),
  rule(
    "url-marker",
    /Expected semicolon \(after URL and whitespace\)/i,
    "После адреса пакета поставьте пробел и точку с запятой перед маркером окружения.",
    "Separate the direct URL from its environment marker with whitespace and a semicolon.",
  ),
  rule(
    "marker-operand",
    /Expected a marker variable or quoted string/i,
    "Сверьте имя переменной окружения со спецификацией маркеров. Строковое значение заключите в кавычки, например python_version >= '3.10'.",
    "Use a defined marker variable and quote string literals, for example python_version >= '3.10'.",
  ),
  rule(
    "marker-operator",
    /Expected marker operator/i,
    "В маркере укажите оператор сравнения, in или not in между переменной и значением.",
    "Use a comparison, in, or not in between the marker variable and its value.",
  ),
  rule(
    "marker-not-in",
    /Expected 'in' after 'not'/i,
    "Проверка отсутствия значения в маркере записывается двумя словами not in.",
    "Use the two-word operator not in to test for absence.",
  ),
  rule(
    "marker-parenthesis",
    /Expected matching RIGHT_PARENTHESIS .* after marker expression/i,
    "Закройте группу условий маркера круглой скобкой.",
    "Close the grouped marker expression with a right parenthesis.",
  ),
  rule(
    "marker-end",
    /Expected end of marker expression/i,
    "Проверьте текст после законченного условия. Чтобы добавить второе условие, соедините их через and или or.",
    "Check the trailing marker text. Join a second condition with and or or.",
  ),
  rule(
    "include-missing",
    /Could not open (?:requirements|constraint) file.*(?:Errno 2|No such file)/i,
    "Проверьте путь после -r или -c в файле, который включает зависимость. Относительный путь отсчитывается от каталога этого файла.",
    "Check the -r or -c path relative to the file containing the include.",
    requirements,
  ),
  rule(
    "include-cycle",
    /recursively references itself in /i,
    "Проследите цепочку -r и -c. Уберите обратное включение, которое возвращает pip к файлу, уже открытому в этой цепочке.",
    "Follow the -r and -c chain and remove the include that leads back to an active file.",
    requirements,
  ),
  rule(
    "unknown-option",
    /no such option:/i,
    "Сверьте имя параметра со списком параметров для requirements.txt. Некоторые параметры pip install доступны только в командной строке.",
    "Check the supported requirements-file options. Some pip install flags are command-line only.",
    requirements,
  ),
  rule(
    "option-argument",
    /option requires (?:1|an) argument/i,
    "После параметра укажите значение, например каталог пакетов для --find-links.",
    "Supply the option value, for example a package directory for --find-links.",
    requirements,
  ),
  rule(
    "option-quotes",
    /Could not split options:/i,
    "Проверьте парность кавычек в значении параметра. Путь с пробелами должен быть одним аргументом.",
    "Match the quotes around the option value so a path with spaces remains one argument.",
    requirements,
  ),
  rule(
    "hash-format",
    /Arguments to --hash must be/i,
    "Укажите хеш в форме --hash=sha256:значение. Получите контрольную сумму из доверенного артефакта.",
    "Use --hash=sha256:digest with the digest of a trusted artifact.",
    hashes,
  ),
  rule(
    "hash-algorithm",
    /Allowed hash algorithms for --hash/i,
    "Используйте разрешённый алгоритм из сообщения pip и заново вычислите сумму доверенного архива этим алгоритмом.",
    "Use a permitted algorithm listed by pip and recompute the digest from a trusted archive.",
    hashes,
  ),
  rule(
    "hash-mismatch",
    /DO NOT MATCH THE HASHES FROM THE REQUIREMENTS FILE/i,
    "Полученный архив отличается от закреплённого. Сверьте версию, источник и хеш с доверенной копией перед обновлением зависимости.",
    "The archive differs from the pinned digest. Verify its version, source, and digest against a trusted copy before updating.",
    hashes,
  ),
  rule(
    "hash-missing",
    /Hashes are required in --require-hashes mode/i,
    "Для каждого разрешённого архива нужен проверенный хеш, включая архивы транзитивных зависимостей. Сверьте артефакт и укажите его сумму.",
    "Verify each allowed archive, including dependencies, and record its digest in the requirements file.",
    hashes,
  ),
  rule(
    "hash-unpinned",
    /In --require-hashes mode, all requirements must have their versions pinned/i,
    "Закрепите проверенную версию через == либо укажите проверенный прямой архив и его хеш.",
    "Pin the verified release with == or specify a verified direct archive and digest.",
    hashes,
  ),
  rule(
    "constraint-extra",
    /Constraints cannot have extras/i,
    "В файле ограничений оставьте имя пакета и диапазон версии. Нужные extras укажите в устанавливаемой зависимости.",
    "Keep the base name and version range in the constraint; request extras on the install requirement.",
    constraints,
  ),
  rule(
    "constraint-editable",
    /Editable requirements are not allowed as constraints/i,
    "Перенесите устанавливаемый через -e проект в список зависимостей. В файле -c укажите ограничение именованного пакета.",
    "Move the editable project to the requirements list. Put a named package constraint in the -c file.",
    constraints,
  ),
  rule(
    "resolution-conflict",
    /ResolutionImpossible:|because these package versions have conflicting dependencies/i,
    "Сравните требования из обеих цепочек в деталях ошибки. Выберите пересекающийся диапазон или совместимый выпуск родительского пакета.",
    "Compare the constraints in the dependency paths shown in the details. Find an overlapping range or select a compatible parent release.",
    resolver,
  ),
  rule(
    "distribution-missing",
    /Could not find a version that satisfies|No matching distribution found/i,
    "Сверьте имя, диапазон версий, индекс или локальный каталог, а также платформу и версию Python. В деталях pip перечисляет доступные кандидаты.",
    "Check the name, version range, index or local feed, and Python/platform compatibility against pip's candidate list.",
    "https://pip.pypa.io/en/stable/cli/pip_install/#finding-packages",
  ),
  rule(
    "python-version",
    /requires a different Python/i,
    "Сравните версию интерпретатора проекта с Requires-Python в сообщении. Выберите совместимый выпуск пакета или пересоздайте окружение с подходящим Python.",
    "Compare the project interpreter with Requires-Python. Choose a compatible package release or recreate the environment with a supported interpreter.",
    "https://packaging.python.org/en/latest/specifications/core-metadata/#requires-python",
  ),
  rule(
    "unknown-extra",
    /does not provide the extra/i,
    "Выбранный выпуск пакета не объявляет запрошенный extra. Проверьте написание и список extras именно для этой версии.",
    "Check the extra name against the extras advertised by this particular package release.",
  ),
  rule(
    "wheel-filename",
    /Invalid wheel filename/i,
    "Проверьте, что это настоящий wheel с полным именем, созданным сборщиком. Возьмите исходный артефакт или пересоберите пакет.",
    "Use an actual wheel with its complete build-generated filename, or rebuild it.",
    wheels,
  ),
  rule(
    "unsupported-wheel",
    /is not a supported wheel on this platform/i,
    "Сверьте три тега wheel с интерпретатором, ABI и платформой окружения. Выберите совместимую сборку.",
    "Match the wheel's Python, ABI, and platform tags to this environment.",
    "https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/",
  ),
  rule(
    "invalid-wheel",
    /Wheel .+ located at .+ is invalid/i,
    "Проверьте целостность архива wheel и его метаданные. Получите корректный архив из доверенного источника или пересоберите библиотеку.",
    "Check the wheel archive and its metadata. Retrieve a valid copy from a trusted source or rebuild the library.",
    wheels,
  ),
  rule(
    "editable-target",
    /is not a valid editable requirement/i,
    "После -e укажите путь к локальному проекту или поддерживаемый VCS-адрес. Для пакета из индекса используйте обычную запись с именем.",
    "Use a local project path or supported VCS URL after -e. Use a named requirement to install from an index.",
    localProject,
  ),
  rule(
    "project-metadata",
    /does not appear to be a Python project/i,
    "Укажите каталог с pyproject.toml или setup.py устанавливаемого проекта. Проверьте относительный путь при запуске установки.",
    "Point to the installable project directory containing pyproject.toml or setup.py.",
    localProject,
  ),
];

export function pipEdit(issue: Diagnostic, text: string, stamp?: number) {
  if (
    issue.source !== "pip" ||
    stamp === undefined ||
    stamp !== issue.buildSourceStamp ||
    issue.reportedSourceLine !== text
  )
    return;
  const token = (
    start: number,
    length: number,
    replacement: string,
    ru: string,
    en: string,
  ) => ({ start, end: start + length, replacement, ru, en });
  if (issue.code === "build-requires-type") {
    const value =
      /^(\s*requires\s*=\s*)(["'][A-Za-z0-9_.=<>!~+,\[\] -]+["'])\s*(?:#.*)?$/.exec(
        text,
      );
    if (value && value[2][0] === value[2].at(-1))
      return token(
        value[1].length,
        value[2].length,
        "[" + value[2] + "]",
        "Оформить requires как массив строк",
        "Wrap requires in a TOML string array",
      );
  }
  const content = text.replace(/(?:^|\s+)#.*$/, "").trimEnd();
  if (issue.code === "version-operator") {
    const m = /^(\s*[\w.-]+(?:\[[\w., -]+\])?\s*)(=>|=<|=(?!=))(?=\s*\d)/.exec(
      content,
    );
    if (!m) return;
    const replacement = m[2] === "=>" ? ">=" : m[2] === "=<" ? "<=" : "==";
    return token(
      m[1].length,
      m[2].length,
      replacement,
      "Использовать " + replacement + " в ограничении версии",
      "Use " + replacement + " in the version specifier",
    );
  }
  const caret = issue.column - 1,
    left = content.slice(0, caret),
    right = content.slice(caret);
  if (
    (issue.code === "extras-separator" &&
      /^\s*[\w.-]+\[[\w., -]*[\w.-]\s+$/.test(left) &&
      /^[\w.-]/.test(right)) ||
    (issue.code === "specifier-separator" &&
      /\d\s+$/.test(left) &&
      /^(?:[!<>=]=|[<>])\s*\d/.test(right))
  )
    return token(
      left.trimEnd().length,
      0,
      ",",
      "Вставить запятую между элементами",
      "Insert a separating comma",
    );
  if (issue.code === "extra-name" && /^]/.test(right) && /,\s*$/.test(left))
    return token(
      left.lastIndexOf(","),
      1,
      "",
      "Убрать запятую после последнего extra",
      "Remove the trailing comma after the last extra",
    );
  if (caret === content.length) {
    const bracket =
      issue.code === "extras-bracket" && /^\s*[\w.-]+\[[\w., -]+$/.test(content)
        ? "]"
        : issue.code === "version-parenthesis" &&
            /^\s*[\w.-]+(?:\[[\w., -]+\])?\s*\([^()]+$/.test(content)
          ? ")"
          : undefined;
    if (bracket)
      return token(
        caret,
        0,
        bracket,
        "Вставить закрывающую скобку " + bracket,
        "Insert closing " + bracket,
      );
  }
  if (
    issue.code === "marker-operator" &&
    left.includes(";") &&
    /^=\s*["']/.test(right)
  )
    return token(
      caret,
      1,
      "==",
      "Использовать == в маркере окружения",
      "Use == in the environment marker",
    );
}

export function pipFix(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
  uri: string,
) {
  return manifestFix(pipEdit(issue, line, stamp), line, issue.line, uri);
}
