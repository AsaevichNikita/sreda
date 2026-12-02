import type { Diagnostic } from "./types";

export const cmakePolicyAdvice: Record<string, { ru: string; en: string }> = {
  CMP0081: {
    ru: "В LINK_DIRECTORIES цели попал относительный путь. Укажите абсолютный каталог. Для пути относительно этого CMakeLists.txt используйте CMAKE_CURRENT_SOURCE_DIR.",
    en: "The target's LINK_DIRECTORIES contains a relative path. Supply an absolute directory. Anchor paths relative to this CMakeLists.txt at CMAKE_CURRENT_SOURCE_DIR.",
  },
  CMP0111: {
    ru: "Укажите файл импортированной цели для выбранной конфигурации. Для DLL в Windows задайте IMPORTED_LOCATION для самой DLL и IMPORTED_IMPLIB для библиотеки импорта.",
    en: "Specify the imported target's file for this configuration. For a Windows DLL set IMPORTED_LOCATION to the DLL and IMPORTED_IMPLIB to its import library.",
  },
  CMP0115: {
    ru: "CMake нашёл исходник, перебрав расширения. Укажите настоящее имя файла вместе с расширением в списке исходников цели.",
    en: "CMake found a source by trying extensions. Use the actual filename including its extension in the target's sources.",
  },
  CMP0121: {
    ru: "Индекс списка должен быть целым числом в допустимом диапазоне. Проверьте позицию элемента и значение переменной, из которой получен индекс. Первый элемент имеет индекс 0.",
    en: "A list index must be an integer in range. Check the element's position and the value of any variable used for the index. The first element has index 0.",
  },
  CMP0153: {
    ru: "Замените устаревший exec_program вызовом execute_process. После COMMAND передайте программу и каждый аргумент отдельно. Код завершения можно получить через RESULT_VARIABLE.",
    en: "Replace the obsolete exec_program call with execute_process. Pass the executable and separate arguments after COMMAND. Capture its exit status with RESULT_VARIABLE.",
  },
  CMP0160: {
    ru: "Это свойство цели доступно только для чтения. Прочтите его через get_target_property. Чтобы изменить результат, настройте входные данные, из которых CMake вычисляет свойство.",
    en: "This target property is read-only. Read it with get_target_property. To change the result, configure the inputs from which CMake derives it.",
  },
  CMP0171: {
    ru: "Имя codegen зарезервировано для цели генерации кода CMake. Выберите другое имя для своей цели и обновите ссылки на неё.",
    en: "CMake reserves codegen for its code-generation target. Rename your target and update its references.",
  },
  CMP0177: {
    ru: "Проверьте итоговый путь DESTINATION команды install. Если переходы через . или .. лишние, укажите сразу конечный путь относительно префикса установки.",
    en: "Check the intended install DESTINATION. If dot or parent segments are redundant, specify the resulting path relative to the installation prefix.",
  },
};

export function cmakeIndexWithSuffix(message: string) {
  const index =
    /(?:Invalid list index "([^"\n]+)"|list index: (\S+) is not a valid index)/.exec(
      message,
    );
  const rejected = index?.[1] ?? index?.[2];
  if (!rejected) return;
  // The policy documents that the old behavior used the leading integer.
  // Exclude expressions, hex/octal prefixes, overflow and other ambiguous cases.
  if (/^0x/i.test(rejected)) return;
  const decimal = /^(-?[1-9]\d{0,8}|0)[A-Za-z_]\w*$/.exec(rejected)?.[1];
  if (decimal === undefined) return;
  return { rejected, decimal };
}

export function cmakeIndexEdit(issue: Diagnostic, line: string) {
  if (issue.source !== "CMake" || issue.code !== "CMP0121") return;
  const index = cmakeIndexWithSuffix(issue.message);
  if (!index) return;
  const { rejected, decimal } = index;
  const call =
    /^(\s*list\s*\(\s*GET\s+[A-Za-z_]\w*\s+)(")?([A-Za-z_0-9-]+)\2\s+[A-Za-z_]\w*\s*\)\s*(?:#.*)?$/i.exec(
      line,
    );
  if (call?.[3] !== rejected) return;
  const start = call[1].length + (call[2]?.length ?? 0);
  return { start, end: start + rejected.length, replacement: decimal };
}

export function cmakeIndexFix(issue: Diagnostic, line: string, uri: string) {
  const edit = cmakeIndexEdit(issue, line);
  if (!edit) return;
  const row = issue.line - 1;
  const title = "Use list index " + edit.replacement;
  return {
    title,
    kind: "quickfix",
    isPreferred: true,
    sredaTitle: { en: title, ru: "Использовать индекс " + edit.replacement },
    sredaPreview:
      line.slice(0, edit.start) + edit.replacement + line.slice(edit.end),
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: row, character: edit.start },
              end: { line: row, character: edit.end },
            },
            newText: edit.replacement,
          },
        ],
      },
    },
  };
}
