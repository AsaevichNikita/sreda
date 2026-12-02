import { msvcLinkerRules } from "./msvc-linker-rules";
import { elfLinkerRules } from "./elf-linker-rules";

const link = "https://gcc.gnu.org/onlinedocs/gcc/Link-Options.html";
const options = "https://sourceware.org/binutils/docs/ld/Options.html";
const pe = "https://learn.microsoft.com/en-us/windows/win32/debug/pe-format";
const odr = "https://eel.is/c++draft/basic.def.odr";

export interface LinkerRule {
  title: [string, string];
  advice: [string, string];
  url: string;
  discussion?: string;
}

export const linkerRules = {
  ...elfLinkerRules,
  ...msvcLinkerRules,
  "missing-definition": {
    title: ["Не найдена реализация символа", "Missing symbol definition"],
    advice: ["Откройте место вызова и сопоставьте объявление с определением, включая типы параметров, пространство имён и extern \"C\". Проверьте, входит ли файл реализации или нужная библиотека в выбранную цель. Заголовок передаёт компилятору объявление функции.",
      "Compare the call's declaration with its definition, including parameter types, namespace and C linkage. Check that the selected target links the implementation file or its library. A header supplies the declaration."], url: link,
  },
  "duplicate-definition": {
    title: ["Несколько определений одного символа", "Multiple definitions of a symbol"],
    advice: ["Сравните два места определения в сообщении. Поместите реализацию с внешним связыванием в один исходный файл и оставьте объявление в заголовке. Если реализация уже одна, проверьте, сколько раз её объектный файл включён в цель.",
      "Compare the reported definitions. Put an externally linked implementation in one source file and leave its declaration in the header. If the source has only one definition, check whether its object file was linked twice."], url: odr,
  },
  "duplicate-entry": {
    title: ["В цель включены две точки входа", "Two entry points in one target"],
    advice: ["Проверьте исходные файлы, указанные для обеих функций main. Для самостоятельных программ создайте отдельные исполняемые цели и включите в каждую её точку входа и общие модули.",
      "Check both sources defining main. Give each independent program its own executable target containing its entry point and the shared modules."], url: "https://cmake.org/cmake/help/latest/command/add_executable.html",
  },
  "missing-entry": {
    title: ["Не найдена точка входа программы", "Program entry point missing"],
    advice: ["Проверьте, что собирается нужная исполняемая цель и в неё входит файл с определением main. При использовании WinMain или wWinMain сверьте также подсистему и параметры запуска компоновщика. Для набора функций без точки входа выберите цель-библиотеку.",
      "Check the selected executable target and include the file defining main. For WinMain or wWinMain also check the subsystem and linker startup settings. Build a library target when the sources provide no entry point."], url: "https://sourceware.org/binutils/docs/ld/Entry-Point.html",
  },
  "missing-vtable": {
    title: ["Не найдена таблица виртуальных функций", "Virtual table missing"],
    advice: ["Проверьте определения виртуальных методов указанного класса, особенно деструктора. Для класса с ключевой виртуальной функцией таблица создаётся в единице трансляции с её определением. Включите этот файл в цель. Если метод по замыслу абстрактный, проверьте объявление с = 0.",
      "Check the named class's virtual method definitions, especially its destructor. For a class with a key function, its defining translation unit emits the virtual table. Include that unit in the target. If a method is intended to be abstract, check its pure declaration."],
    url: "https://lld.llvm.org/missingkeyfunction.html", discussion: "https://stackoverflow.com/questions/2182738/debugging-vtable-linker-errors-in-gcc",
  },
  "missing-library": {
    title: ["Библиотека не найдена при компоновке", "Library not found at link time"],
    advice: ["Проверьте имя после -l и каталоги поиска -L для выбранной конфигурации и архитектуры. Если библиотека собирается в том же проекте CMake, передайте её цель в target_link_libraries. Для установленного пакета используйте цель, которую экспортирует пакет.",
      "Check the name after -l and the -L search directories for this configuration and architecture. For an in-tree CMake library, pass its target to target_link_libraries. For an installed package, use its exported target."], url: "https://cmake.org/cmake/help/latest/command/target_link_libraries.html",
  },
  "missing-input": {
    title: ["Отсутствует входной файл компоновщика", "Linker input file missing"],
    advice: ["Проверьте путь к указанному файлу относительно рабочего каталога команды компоновки. Если файл создаёт предыдущий шаг сборки, проверьте имя результата и зависимость между целями.",
      "Resolve the reported input path relative to the link command's working directory. If another build step generates it, check the output name and the dependency between targets."], url: options,
  },
  "incompatible-architecture": {
    title: ["Несовместимые архитектуры объектных файлов", "Incompatible object architectures"],
    advice: ["Сравните архитектуры цели, объектного файла и библиотеки в сообщении. Пересоберите зависимость для той же целевой архитектуры и проверьте, из какого каталога берётся библиотека.",
      "Compare the target, object and library architectures in the message. Rebuild the dependency for the same target architecture and check which directory supplies the library."], url: "https://clang.llvm.org/docs/CrossCompilation.html",
  },
  "invalid-input-format": {
    title: ["Неподдерживаемый формат входного файла", "Unsupported linker input format"],
    advice: ["Проверьте содержимое указанного файла и результат команды, которая его создала. Подайте компоновщику объектный файл или библиотеку поддерживаемого формата. Исходный текст сначала нужно скомпилировать.",
      "Inspect the named file and the command that produced it. Supply an object or library in a supported format. Compile source text before passing its object to the linker."], url: "https://learn.microsoft.com/en-us/cpp/error-messages/tool-errors/linker-tools-error-lnk1107",
  },
  "unknown-option": {
    title: ["Компоновщик не распознал параметр", "Unknown linker option"],
    advice: ["Сверьте написание параметра с руководством выбранного компоновщика. В CMake поместите параметры компоновки в target_link_options и ограничьте платформозависимые параметры соответствующей платформой.",
      "Check the option against the selected linker's manual. In CMake use target_link_options and restrict platform-specific options to the intended platform."], url: "https://cmake.org/cmake/help/latest/command/target_link_options.html",
  },
  "unknown-subsystem": {
    title: ["Неизвестная подсистема Windows", "Unknown Windows subsystem"],
    advice: ["Проверьте значение --subsystem или /SUBSYSTEM. Для консольной программы укажите console либо используйте стандартный выбор инструментария. Для приложения с графической точкой входа проверьте соответствие подсистемы функции запуска.",
      "Check --subsystem or /SUBSYSTEM. For a console program use console or the toolchain default. For a GUI entry point, check the subsystem against the startup function."], url: "https://learn.microsoft.com/en-us/cpp/build/reference/subsystem-specify-subsystem",
  },
  "output-unavailable": {
    title: ["Компоновщик не может записать результат", "Linker output cannot be written"],
    advice: ["Проверьте указанный путь результата и существование родительского каталога. При отказе в доступе проверьте права на каталог и не удерживает ли запущенная программа этот исполняемый файл.",
      "Check the output path and that its parent directory exists. For an access error, check directory permissions and whether a running process holds the executable open."], url: options,
  },
  "alignment": {
    title: ["Недопустимое выравнивание образа", "Invalid image alignment"],
    advice: ["Значение выравнивания должно быть степенью двойки. Проверьте, задаётся ли выравнивание секций в памяти или данных в файле. Для обычного приложения можно использовать значения компоновщика по умолчанию.",
      "Alignment must be a power of two. Check whether the option controls memory section alignment or alignment within the file. Ordinary applications can use the linker defaults."], url: pe,
  },
  "invalid-number": {
    title: ["Компоновщик ожидает число", "Linker option requires a number"],
    advice: ["Найдите выведенное значение среди аргументов команды компоновки. Проверьте формат числа и разделители у соответствующего параметра, например размера стека или базового адреса. Для необязательной настройки можно вернуть значение по умолчанию.",
      "Find the reported value in the link command. Check the numeric syntax and separators for that option, such as stack size or image base. An optional setting can use its default."], url: "https://sourceware.org/binutils/docs/ld/WIN32.html",
  },
} satisfies Record<string, LinkerRule>;
export type LinkerCode = keyof typeof linkerRules;

export function linkerHelp(source: string | undefined, code: string | number | undefined, locale: "ru" | "en") {
  if (source !== "Linker" || typeof code !== "string" || !Object.hasOwn(linkerRules, code)) return;
  const rule: LinkerRule = linkerRules[code as LinkerCode];
  const language = locale === "ru" ? 0 : 1;
  return { id: "linker/" + code, title: rule.title[language], explanation: rule.advice[language],
    action: "", documentation: rule.url, discussion: rule.discussion, matched: true };
}
