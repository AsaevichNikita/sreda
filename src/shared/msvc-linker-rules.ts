import type { LinkerRule } from "./linker-diagnostics";

const errorDocs = "https://learn.microsoft.com/en-us/cpp/error-messages/tool-errors/linker-tools-";
const options = "https://learn.microsoft.com/en-us/cpp/build/reference/";

export const msvcLinkerRules = {
  LNK1104: {
    title:["Компоновщик не смог открыть файл","Linker could not open a file"],
    advice:["Проверьте имя и путь из сообщения. Для входной библиотеки проверьте каталог поиска и предыдущий этап сборки. Для выходного EXE, DLL или LIB проверьте наличие каталога, право записи и работающий процесс, который мог открыть файл.",
      "Check the named path. For a library, check the library search path and its build step. For an output EXE, DLL or LIB, verify that its directory exists, is writable, and the file is available."],
    url:errorDocs+"error-lnk1104",
  },
  LNK1107: {
    title:["Файл не распознан как вход компоновщика","Unrecognized linker input"],
    advice:["Проверьте файл, названный в сообщении. Передавайте LINK объектные файлы и библиотеки нужного формата. Исходный текст сначала скомпилируйте, а повреждённый объектный файл пересоберите.",
      "Inspect the named file. Supply a supported object or library, compile source text before linking, and rebuild a truncated or damaged object."],
    url:errorDocs+"error-lnk1107",
  },
  LNK1112: {
    title:["Разные архитектуры в одной цели","Architecture mismatch"],
    advice:["Сверьте параметр /MACHINE и архитектуру перечисленных OBJ и LIB. Например, объект x86 нужно пересобрать для x64 перед подключением к приложению x64.",
      "Check /MACHINE against the architectures of the named OBJ and LIB files. Rebuild an x86 object for x64 before linking it into an x64 program."],
    url:errorDocs+"error-lnk1112",
  },
  LNK1117: {
    title:["Неверный синтаксис параметра LINK","Invalid LINK option syntax"],
    advice:["Найдите указанный параметр в команде линковки. Проверьте допустимые значения и разделители. Например, /SUBSYSTEM:CONSOLE выбирает консольное приложение, а /VERSION принимает числовую версию.",
      "Find the option printed by LINK and check its arguments and separators. For example, /SUBSYSTEM:CONSOLE selects a console application and /VERSION expects a numeric version."],
    url:options+"linker-options",
  },
  LNK1119: {
    title:["Недопустимый порядковый номер экспорта","Invalid export ordinal"],
    advice:["Проверьте число после @ в /EXPORT либо в секции EXPORTS файла .def. Укажите порядковый номер от 1 до 65535. Если потребителям достаточно имени, номер можно опустить.",
      "Check the number following @ in /EXPORT or the .def EXPORTS section. Use an ordinal from 1 to 65535, or omit it for a name-only export."],
    url:options+"export-exports-a-function",
  },
  LNK1120: {
    title:["Остались неразрешённые символы","Unresolved symbols remain"],
    advice:["В сообщении приведено количество символов. Найдите предшествующие LNK2001 и LNK2019, определите недостающие функции или данные и подключите их реализации.",
      "This is the count of unresolved symbols. Consult the preceding LNK2001 and LNK2019 entries and link definitions for those functions or data."],
    url:errorDocs+"error-lnk1120",
  },
  LNK1137: {
    title:["Некорректные атрибуты секции","Invalid section attributes"],
    advice:["После имени секции в /SECTION укажите разрешённые атрибуты. Например, R обозначает чтение. Сверьте требуемые права и выравнивание секции с документацией параметра.",
      "Use valid attributes after the section name in /SECTION, such as R for read access. Check the required permissions and alignment against the option documentation."],
    url:options+"section-specify-section-attributes",
  },
  LNK1145: {
    title:["Секцию пытаются объединить с самой собой","A section is merged with itself"],
    advice:["Сверьте исходное и конечное имя в /MERGE:из=в. Удалите тождественное преобразование, а для переноса используйте имя другой секции.",
      "Check both section names in /MERGE:from=to. Remove an identity mapping, or name a distinct destination section when merging."],
    url:options+"merge-combine-sections",
  },
  LNK1146: {
    title:["В параметре отсутствует значение","Missing linker option value"],
    advice:["После двоеточия параметру нужно значение. Для /EXPORT укажите имя символа. Если значение задаёт переменная сборки, проверьте, во что она раскрылась в команде LINK.",
      "Provide the value required after the colon. For /EXPORT, give the symbol name. Check what a build variable expanded to in the LINK command."],
    url:options+"linker-options",
  },
  LNK1147: {
    title:["Числовое значение параметра недопустимо","Invalid numeric option value"],
    advice:["Проверьте формат и диапазон числа, напечатанного компоновщиком. Для /STACK и /HEAP размеры задаются в байтах, для /VERSION указываются числовые компоненты версии.",
      "Check the numeric syntax and range for the named option. /STACK and /HEAP take sizes in bytes, while /VERSION accepts numeric version components."],
    url:options+"linker-options",
  },
  LNK1169: {
    title:["Найдены повторные определения","Duplicate definitions remain"],
    advice:["Просмотрите предшествующие LNK2005. Проверьте определения в заголовках и список объектных файлов, чтобы для каждого внешнего символа у цели оставалась одна реализация.",
      "Inspect the preceding LNK2005 entries. Check header definitions and the linked object list so each external symbol has one definition."],
    url:errorDocs+"error-lnk1169",
  },
  LNK1181: {
    title:["Не найден входной объект или библиотека","Input object or library missing"],
    advice:["Проверьте путь из сообщения, кавычки вокруг путей с пробелами и цель, создающую этот OBJ или LIB. Относительные пути разрешаются из рабочего каталога линковки.",
      "Check the named path, quoting for paths with spaces, and the target producing this OBJ or LIB. Resolve relative paths from the link command's working directory."],
    url:errorDocs+"error-lnk1181",
  },
  LNK1201: {
    title:["Не удалось записать базу символов PDB","Could not write the program database"],
    advice:["Проверьте расположение /PDB, свободное место и права записи. Если несколько целей используют один PDB, задайте отдельный выходной файл для каждой.",
      "Check the /PDB destination, free space and write access. Give parallel targets distinct PDB outputs if they currently write to the same file."],
    url:errorDocs+"error-lnk1201",
  },
  LNK1218: {
    title:["Предупреждение остановило компоновку","A linker warning stopped the build"],
    advice:["Для LINK включён режим /WX. Найдите предупреждение с кодом LNK4xxx выше в списке и устраните его причину. После этого компоновщик сможет создать выходной файл.",
      "LINK is treating warnings as errors with /WX. Find the preceding LNK4xxx warning and correct its cause to allow the output to be written."],
    url:errorDocs+"error-lnk1218",
  },
  LNK1220: {
    title:["Входной манифест требует встраивания","Manifest input requires embedding"],
    advice:["Параметр /MANIFESTINPUT используется вместе с /MANIFEST:EMBED. Если приложение должно содержать этот манифест, включите встраивание, проверьте путь к XML и повторите сборку.",
      "Pair /MANIFESTINPUT with /MANIFEST:EMBED when embedding that manifest. Verify the XML path and rebuild."],
    url:options+"manifestinput-specify-manifest-input",
  },
  LNK1229: {
    title:["Выделяемый объём превышает резерв","Committed memory exceeds reserve"],
    advice:["В паре reserve,commit для /STACK или /HEAP второе значение должно помещаться в первое. Сверьте единицы в байтах и размеры, требуемые приложению.",
      "In the /STACK or /HEAP reserve,commit pair, commit must fit inside reserve. Check byte units and set sizes appropriate for the program."],
    url:options+"stack-stack-allocations",
  },
  LNK1295: {
    title:["Фиксированная база конфликтует с перемещением образа","Fixed base conflicts with image relocation"],
    advice:["Проверьте совместное использование /FIXED и /DYNAMICBASE. Для образа с ASLR сохраните возможность перемещения и уберите /FIXED из параметров цели.",
      "Check for /FIXED combined with /DYNAMICBASE. For an ASLR-capable image, retain relocation support and remove /FIXED from the target options."],
    url:options+"dynamicbase-use-address-space-layout-randomization",
  },
  LNK1319: {
    title:["Объектные файлы содержат несовместимые настройки","Object files contain mismatched settings"],
    advice:["Найдите предшествующие LNK2038. Сопоставьте имя настройки и значения в объектных файлах, затем пересоберите соответствующие цели с согласованными параметрами.",
      "Find the preceding LNK2038 entries. Compare the setting names and values recorded in the object files, then rebuild the affected targets with consistent settings."],
    url:errorDocs+"error-lnk2038",
    discussion:"https://stackoverflow.com/questions/7668200/error-lnk2038-mismatch-detected-for-iterator-debug-level-value-0-doesnt",
  },
  LNK2001: {
    title:["Не найдено определение внешнего символа","External symbol has no linked definition"],
    advice:["Проверьте, где определён указанный символ и попадает ли реализация в цель. Для имени из /EXPORT, /INCLUDE или файла .def сверяйте также регистр и декорированное имя.",
      "Locate the symbol's definition and verify that its object or library is linked. For /EXPORT, /INCLUDE or a .def entry, also check spelling, case, and name decoration."],
    url:errorDocs+"error-lnk2001",
  },
  LNK2005: {
    title:["Символ определён несколько раз","Symbol has multiple definitions"],
    advice:["Сравните два названных объектных файла. Оставьте одну реализацию функции или переменной с внешним связыванием. В общем заголовке можно оставить объявление либо допустимое inline-определение.",
      "Compare the two object files named by LINK. Keep one definition of each external symbol. A shared header can contain a declaration or an appropriate inline definition."],
    url:errorDocs+"error-lnk2005",
  },
  LNK2019: {
    title:["Нет реализации вызываемой функции или данных","Referenced external symbol has no definition"],
    advice:["В сообщении указаны недостающий символ и место его использования. Проверьте, входит ли файл реализации или библиотека в эту цель, и совпадают ли сигнатура, пространство имён и соглашение о связывании C/C++.",
      "Check the missing symbol and its referring function. Link its implementation or library into this target, and compare the signature, namespace and C/C++ linkage."],
    url:errorDocs+"error-lnk2019",
  },
  LNK2038: {
    title:["Объектные файлы собраны с разными настройками ABI","Object files disagree on an ABI setting"],
    advice:["Сравните два значения указанного ключа в сообщении. Частые причины — разные RuntimeLibrary и _ITERATOR_DEBUG_LEVEL у приложения и библиотеки. Проверьте обе цели и пересоберите их с совместимыми параметрами.",
      "Compare the two reported values of the mismatch key. RuntimeLibrary and _ITERATOR_DEBUG_LEVEL often differ between an application and a library. Check both targets and rebuild with compatible settings."],
    url:errorDocs+"error-lnk2038",
    discussion:"https://stackoverflow.com/questions/7668200/error-lnk2038-mismatch-detected-for-iterator-debug-level-value-0-doesnt",
  },
  LNK4010: {
    title:["LINK отклонил версию подсистемы","Unsupported subsystem version"],
    advice:["Проверьте версию после запятой в /SUBSYSTEM. Укажите поддерживаемую для выбранной архитектуры версию либо оставьте выбор значения по умолчанию компоновщику.",
      "Check the version after the comma in /SUBSYSTEM. Set a supported version for the target architecture, or allow LINK to choose its default."],
    url:errorDocs+"warning-lnk4010",
  },
  LNK4012: {
    title:["Неизвестная целевая архитектура","Unrecognized target architecture"],
    advice:["Для /MACHINE укажите имя, поддерживаемое установленным LINK, например X64 или ARM64. Сверьте его с архитектурой подключаемых объектов и библиотек.",
      "Choose a /MACHINE name supported by this LINK version, such as X64 or ARM64, and match it to the linked inputs."],
    url:options+"machine-specify-target-platform",
  },
  LNK4017: {
    title:["Директива .def не поддерживается для этой цели","Unsupported module-definition statement"],
    advice:["Откройте указанную строку .def. Проверьте ключевое слово и его поддержку выбранной платформой. Для объявления экспортируемых имён используйте раздел EXPORTS.",
      "Open the reported .def line. Check the directive spelling and target-platform support. Declare exported names in an EXPORTS section."],
    url:options+"module-definition-dot-def-files",
  },
  LNK4043: {
    title:["Выравнивание не является допустимой степенью двойки","Invalid power-of-two alignment"],
    advice:["Проверьте /ALIGN и /FILEALIGN. Укажите поддерживаемую степень двойки для выравнивания секций в памяти или в файле. Если особого формата не требуется, используйте значения компоновщика по умолчанию.",
      "Use a supported power of two for section alignment in memory (/ALIGN) or on disk (/FILEALIGN), or keep LINK's default for the image format."],
    url:options+"align-section-alignment",
  },
  LNK4044: {
    title:["LINK не распознал параметр","Unrecognized linker option"],
    advice:["Найдите напечатанный параметр в команде LINK. Проверьте его написание и поддержку установленным компоновщиком. Параметры компиляции передавайте компилятору.",
      "Check the spelling of the printed flag and whether this LINK version supports it. Pass compilation-only options to the compiler."],
    url:errorDocs+"warning-lnk4044",
  },
  LNK4216: {
    title:["Экспортируется точка входа образа","Image entry point is exported"],
    advice:["Проверьте список EXPORTS в .def и параметры /EXPORT. Точка входа запускает образ. Для публичного API экспортируйте отдельную функцию, если клиентам не нужен этот символ.",
      "Inspect the .def EXPORTS list and /EXPORT options. Use a separate public API function if clients do not need to call the image entry point."],
    url:errorDocs+"warning-lnk4216",
  },
  LNK4254: {
    title:["Объединяются секции с разными атрибутами","Merged sections have different attributes"],
    advice:["Проверьте обе секции в /MERGE, в том числе их разрешения чтения, записи и исполнения. Оставьте несовместимые секции раздельными и убедитесь, что итоговые атрибуты соответствуют содержимому.",
      "Compare the section characteristics, including read, write and execute access. Keep incompatible sections separate and verify the resulting image attributes."],
    url:errorDocs+"warning-lnk4254",
  },
  LNK4281: {
    title:["Базовый адрес не подходит для размещения образа","Undesirable image base address"],
    advice:["Проверьте /BASE для целевой архитектуры. Для обычного приложения x64 можно вернуть базовый адрес по умолчанию, чтобы LINK выбрал подходящее размещение для ASLR.",
      "Review /BASE for the target architecture. Restoring the x64 default lets LINK select an appropriate image base for ASLR."],
    url:options+"base-base-address",
  },
} satisfies Record<string,LinkerRule>;
