import type {LinkerRule} from "./linker-diagnostics";

export const elfLinkerRules = {
  "elf-section-type-mismatch": {
    title:["Тип входной секции несовместим с выходной","Input and output section types conflict"],
    advice:["Сверьте два типа в сообщении. Для .bss обычно требуется SHT_NOBITS. Разнесите входные секции по подходящим выходным секциям или пересмотрите явно заданный TYPE.","Compare the two section types in the message. A .bss section normally uses SHT_NOBITS. Give the input sections compatible destinations or revise the explicit TYPE."],
    url:"https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-directive": {
    title: ["Неизвестная команда сценария","Unknown linker script directive"],
    advice: ["Проверьте имя команды верхнего уровня. Раскладку выходных секций описывает SECTIONS, области памяти объявляет MEMORY, сегменты описывает PHDRS.","Check the top-level command name. Use SECTIONS for output section layout, MEMORY for memory regions and PHDRS for segments."],
    url: "https://sourceware.org/binutils/docs/ld/Simple-Commands.html",
  },
  "elf-format": {
    title: ["Неизвестный формат результата","Unknown output format"],
    advice: ["Проверьте имя формата в OUTPUT_FORMAT и целевую архитектуру объектных файлов. Используйте имя формата, поддерживаемое выбранным компоновщиком.","Check the name in OUTPUT_FORMAT against the object architecture and the formats supported by this linker."],
    url: "https://sourceware.org/binutils/docs/ld/Format-Commands.html",
  },
  "elf-include": {
    title: ["Включаемый сценарий не найден","Included linker script is missing"],
    advice: ["Проверьте путь в INCLUDE с учётом рабочего каталога компоновщика и каталогов поиска. Убедитесь, что предыдущий шаг создал файл до компоновки.","Resolve the INCLUDE path using the linker working directory and search paths. Check that any generating step runs before linking."],
    url: "https://sourceware.org/binutils/docs/ld/Simple-Commands.html",
  },
  "elf-phdr-type": {
    title: ["Неизвестный тип сегмента ELF","Unknown ELF segment type"],
    advice: ["Второй аргумент записи PHDRS задаёт назначение сегмента. Для загружаемого сегмента используется PT_LOAD. Проверьте имя типа или числовое значение по ABI платформы.","The second field in a PHDRS entry sets the segment type. A loadable segment uses PT_LOAD. Check named and numeric types against the platform ABI."],
    url: "https://sourceware.org/binutils/docs/ld/PHDRS.html",
  },
  "elf-phdr-attribute": {
    title: ["Неизвестный атрибут сегмента ELF","Unknown ELF segment attribute"],
    advice: ["После типа сегмента допустимы FILEHDR, PHDRS, AT и FLAGS. Для маски прав доступа запишите FLAGS с числовым выражением в скобках.","A segment type can be followed by FILEHDR, PHDRS, AT or FLAGS. Put the permission mask in parentheses after FLAGS."],
    url: "https://sourceware.org/binutils/docs/ld/PHDRS.html",
  },
  "elf-phdr-reference": {
    title: ["Выходная секция ссылается на необъявленный сегмент","Output section names an undeclared segment"],
    advice: ["Имя после двоеточия у выходной секции должно указывать на запись в PHDRS. Сверьте регистр и написание с именем сегмента.","Match the name after the output section’s colon to an entry in PHDRS, including letter case."],
    url: "https://sourceware.org/binutils/docs/ld/PHDRS.html",
  },
  "elf-memory-reference": {
    title: ["Область памяти не объявлена","Memory region is not declared"],
    advice: ["Проверьте имя области в MEMORY, включая регистр. В выражениях ORIGIN и LENGTH, ссылках после > и псевдонимах REGION_ALIAS используется имя уже объявленной области.","Match the region name and case to its MEMORY declaration. ORIGIN, LENGTH, section placement and REGION_ALIAS refer to declared regions."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
  },
  "elf-memory-duplicate": {
    title: ["Имя области памяти уже занято","Memory region name is already in use"],
    advice: ["Просмотрите объявления MEMORY и REGION_ALIAS, включая подключённые сценарии. У каждой области и каждого её псевдонима должно быть свободное имя.","Review MEMORY and REGION_ALIAS declarations, including included scripts. Each region and alias needs a distinct name."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
  },
  "elf-memory-attribute": {
    title: ["Недопустимый атрибут области памяти","Invalid memory region attribute"],
    advice: ["В скобках у области запишите поддерживаемые признаки размещаемых секций. Например, rx допускает читаемые и исполняемые секции. Проверьте каждый символ маски.","Use supported section attributes in the region’s parentheses. For example, rx selects readable and executable sections. Check each letter."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
  },
  "elf-memory-origin": {
    title: ["В описании области не распознано начало адресного диапазона","Unrecognized memory origin field"],
    advice: ["После двоеточия укажите ORIGIN = адрес. Допустимы также сокращения org и o. Сверьте адрес с картой памяти цели.","After the colon write ORIGIN = address. The aliases org and o are also supported. Check the address against the target memory map."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
  },
  "elf-memory-length": {
    title: ["В описании области не распознано поле размера","Unrecognized memory length field"],
    advice: ["После начального адреса укажите LENGTH = размер. Допустимы сокращения len и l и суффиксы размера K и M.","After the origin specify LENGTH = size. The aliases len and l and the K and M size suffixes are supported."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
  },
  "elf-memory-overflow": {
    title: ["Секция не помещается в область памяти","Section exceeds its memory region"],
    advice: ["Компоновщик указывает секцию, область и число лишних байтов. Сверьте размещение секций и размер кода с картой памяти. Меняйте LENGTH только если эта память действительно доступна.","Read the section, region and excess byte count in the message. Compare placement and code size against the memory map. Increase LENGTH only if the memory exists."],
    url: "https://sourceware.org/binutils/docs/ld/MEMORY.html",
    discussion: "https://stackoverflow.com/questions/76150549/ld-linker-define-section-in-elf-file-with-arbitrary-unallocated-data",
  },
  "elf-symbol": {
    title: ["В выражении сценария не определён символ","Linker script expression uses an undefined symbol"],
    advice: ["Сверьте имя в выражении с объявлениями сценария и именами из входных объектных файлов. Проверьте порядок вычисления выражения и наличие нужного объекта в цели.","Match the expression name to a script definition or input object symbol. Check evaluation order and whether the defining object is linked."],
    url: "https://sourceware.org/binutils/docs/ld/Assignments.html",
  },
  "elf-section-reference": {
    title: ["В выражении не найдена выходная секция","Expression refers to an undefined output section"],
    advice: ["Функции ADDR и LOADADDR получают имя выходной секции. Проверьте его в SECTIONS и порядок размещения секций.","ADDR and LOADADDR take an output section name. Verify that section in SECTIONS and check its placement order."],
    url: "https://sourceware.org/binutils/docs/ld/Builtin-Functions.html",
  },
  "elf-zero-divisor": {
    title: ["Делитель в выражении компоновщика равен нулю","Zero divisor in a linker expression"],
    advice: ["Проверьте правый операнд деления или остатка. Если он вычисляется из размера секции, учтите случай пустой секции до вычисления выражения.","Inspect the right operand of division or remainder. If it depends on section size, handle an empty section before evaluating the expression."],
    url: "https://sourceware.org/binutils/docs/ld/Expressions.html",
  },
  "elf-number": {
    title: ["Компоновщик не может прочитать числовой литерал","Malformed linker script number"],
    advice: ["Проверьте цифры для выбранного основания и суффикс размера. В шестнадцатеричном числе после 0x допустимы цифры и буквы A–F.","Check digits against the base and verify the size suffix. After 0x use hexadecimal digits only."],
    url: "https://sourceware.org/binutils/docs/ld/Expressions.html",
  },
  "elf-backward": {
    title: ["Счётчик размещения сдвигается назад","Location counter moves backwards"],
    advice: ["Точка обозначает текущий адрес. Внутри выходной секции новое значение должно учитывать уже размещённые данные. Проверьте присваивание и размер входных секций.","The dot is the current location. Inside an output section it must account for data already placed. Check the assignment and the input section sizes."],
    url: "https://sourceware.org/binutils/docs/ld/Location-Counter.html",
  },
  "elf-vma-overlap": {
    title: ["Пересекаются адреса секций при выполнении","Output sections overlap at run time"],
    advice: ["Сравните оба адресных интервала в сообщении. Скорректируйте начальный виртуальный адрес секции или её область размещения с учётом размера и выравнивания предыдущей секции.","Compare both reported intervals. Adjust the section virtual address or its region to account for the previous section’s size and alignment."],
    url: "https://sourceware.org/binutils/docs/ld/Output-Section-Address.html",
  },
  "elf-lma-overlap": {
    title: ["Пересекаются адреса загрузки секций","Section load address ranges overlap"],
    advice: ["Проверьте AT и AT> у указанных секций. Даже при разных адресах выполнения их данные должны занимать допустимые области в загружаемом образе.","Inspect AT and AT> for the named sections. Distinct runtime addresses can still map to overlapping data in the load image."],
    url: "https://sourceware.org/binutils/docs/ld/Output-Section-LMA.html",
  },
  "elf-version-export": {
    title: ["Правило версии ссылается на отсутствующий экспорт","Version script names a missing export"],
    advice: ["Сверьте имя из global с таблицей символов объекта. Для C++ проверьте декорированное имя или секцию extern в карте версий. Включите объект с определением в библиотеку.","Compare the global entry with the object’s symbol table. For C++ check the mangled name or the extern block in the version script. Link the defining object."],
    url: "https://sourceware.org/binutils/docs/ld/VERSION.html",
  },
  "elf-version-language": {
    title: ["Неизвестное имя языка в карте версий","Unknown version script language"],
    advice: ["В блоке extern карты версий задайте поддерживаемый язык, например C++ для сопоставления читаемых имён C++. Для обычных имён C можно записать правило без блока extern.","Use a supported language in the version script’s extern block, such as C++ for demangled C++ names. Plain C names can be listed directly."],
    url: "https://sourceware.org/binutils/docs/ld/VERSION.html",
  },
  "elf-entry": {
    title: ["Компоновщик не нашёл стартовый символ ELF","ELF entry symbol is missing"],
    advice: ["Сверьте ENTRY или аргумент -e с символом запуска из объектных файлов. При собственном старте на ассемблере проверьте глобальную видимость символа.","Match ENTRY or -e to a startup symbol defined in the input objects. For an assembly entry point verify its global visibility."],
    url: "https://sourceware.org/binutils/docs/ld/Entry-Point.html",
  },
  "elf-section-type": {
    title: ["Неизвестный тип секции ELF","Unknown ELF section type"],
    advice: ["Проверьте значение TYPE у выходной секции. SHT_PROGBITS описывает данные, записанные в файл, а SHT_NOBITS задаёт место без сохранения этих байтов в файле.","Check the output section TYPE. SHT_PROGBITS stores bytes in the file and SHT_NOBITS reserves space without storing those bytes."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-token": {
    title: ["Пропущен или перепутан разделитель сценария","Missing or misplaced linker script delimiter"],
    advice: ["Сверьте ожидаемый и фактический токены в сообщении. Проверьте ближайшую пару скобок и завершение предыдущей команды.","Compare the expected and actual tokens in the message. Inspect the nearest pair of delimiters and the end of the preceding command."],
    url: "https://sourceware.org/binutils/docs/ld/Script-Format.html",
  },
  "elf-class-reference": {
    title: ["Не объявлен класс входных секций","Undefined input section class"],
    advice: ["Объявите CLASS с этим именем в SECTIONS до его использования. Проверьте регистр имени в месте назначения.","Declare the named CLASS in SECTIONS before it is used. Match the spelling and case at the use site."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-class-duplicate": {
    title: ["Класс входных секций объявлен повторно","Input section class declared twice"],
    advice: ["Оставьте одно объявление CLASS для этого имени. Соберите шаблоны входных секций в его теле или используйте отдельные имена для разных классов.","Keep one CLASS declaration per name. Combine its input section patterns or use distinct names for separate classes."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-comment": {
    title: ["В сценарии не закрыт комментарий","Unterminated linker script comment"],
    advice: ["Найдите начало комментария /* и добавьте */ там, где должен продолжиться сценарий. Проверьте, какие команды оказались внутри комментария.","Find the opening /* and close it with */ where script commands resume. Check which commands were consumed by the comment."],
    url: "https://sourceware.org/binutils/docs/ld/Script-Format.html",
  },
  "elf-quote": {
    title: ["В сценарии не закрыта строка","Unterminated linker script string"],
    advice: ["Проверьте парность двойных кавычек вокруг имени файла или строки. Закройте строку перед следующей командой.","Match the double quotes surrounding the filename or string, closing it before the next directive."],
    url: "https://sourceware.org/binutils/docs/ld/Script-Format.html",
  },
  "elf-overwrite": {
    title: ["Повторное переопределение выходной секции","Duplicate output section override"],
    advice: ["Найдите все записи OVERWRITE_SECTIONS для указанной выходной секции. Одна запись должна задавать её итоговое содержимое.","Find all OVERWRITE_SECTIONS entries for the named output section. Consolidate its final layout into one override."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-shstrtab": {
    title: ["Таблица имён секций ELF попала в DISCARD","ELF section name table was discarded"],
    advice: ["Исключите .shstrtab из шаблонов /DISCARD/. В этой таблице ELF хранит имена секций итогового файла.","Exclude .shstrtab from the /DISCARD/ patterns. ELF uses this string table to store the names of output sections."],
    url: "https://sourceware.org/binutils/docs/ld/Output-Section-Discarding.html",
  },
  "elf-absolute": {
    title: ["Операция требует абсолютного операнда","Operation requires an absolute operand"],
    advice: ["Проверьте выражение с адресами символов. Для размера используйте разность допустимых адресов или SIZEOF. Складывать два адреса разных секций как обычные смещения нельзя.","Review address arithmetic. Use an appropriate address difference or SIZEOF for a size. Adding two section-relative addresses does not yield a valid offset."],
    url: "https://sourceware.org/binutils/docs/ld/Expressions.html",
  },
  "elf-nonalloc": {
    title: ["Незагружаемой секции назначена область памяти","Non-allocatable section has a memory region"],
    advice: ["Проверьте тип INFO и другие свойства секции. Для служебных данных уберите назначение области. Для данных времени выполнения используйте размещаемую секцию.","Review INFO and other section attributes. Remove region placement for metadata, or make runtime data an allocatable section."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
  "elf-alignment": {
    title: ["Выравнивание в выражении должно быть степенью двойки","Expression alignment must be a power of two"],
    advice: ["Проверьте второй аргумент ALIGN и правила ABI цели. Задайте положительную степень двойки в байтах.","Check ALIGN’s alignment argument and the target ABI. Supply a positive power of two in bytes."],
    url: "https://sourceware.org/binutils/docs/ld/Builtin-Functions.html",
  },
  "elf-pattern": {
    title: ["В описании секции ожидается шаблон входа","Expected an input section pattern"],
    advice: ["Проверьте вложенность круглых скобок и имя функции сортировки. Например, SORT_BY_NAME принимает шаблон входных секций.","Check the nesting of parentheses and the sorting function name. For example, SORT_BY_NAME takes an input section pattern."],
    url: "https://sourceware.org/binutils/docs/ld/Input-Section-Wildcards.html",
  },
  "elf-reserved": {
    title: ["Сценарий переопределяет служебный символ компоновщика","Script redefines a linker-owned symbol"],
    advice: ["Проверьте имя слева от присваивания. Выберите собственное имя для прикладного адреса и обновите ссылки на него.","Inspect the name on the left of the assignment. Use an application-owned name for the address and update references."],
    url: "https://sourceware.org/binutils/docs/ld/Assignments.html",
  },
  "elf-constant": {
    title: ["Неизвестная константа платформы","Unknown linker target constant"],
    advice: ["Функция CONSTANT принимает поддерживаемое имя платформенной константы. Для размеров страниц доступны MAXPAGESIZE и COMMONPAGESIZE.","Use a supported target constant inside CONSTANT. Page-size constants include MAXPAGESIZE and COMMONPAGESIZE."],
    url: "https://sourceware.org/binutils/docs/ld/Builtin-Functions.html",
  },
  "elf-input": {
    title: ["Сценарий ссылается на отсутствующий входной файл","Linker script input file is missing"],
    advice: ["Проверьте аргументы INPUT и GROUP, каталоги поиска и зависимости сборки. Объект или библиотека должны существовать к моменту компоновки.","Check INPUT and GROUP arguments, search directories and build dependencies. The object or library must exist at link time."],
    url: "https://sourceware.org/binutils/docs/ld/Simple-Commands.html",
  },
  "elf-insert": {
    title: ["Для INSERT не найдена опорная секция","INSERT could not locate its anchor section"],
    advice: ["Проверьте имя после BEFORE или AFTER. Убедитесь, что опорная выходная секция действительно создаётся в выбранной конфигурации.","Check the name following BEFORE or AFTER. Verify that the anchor output section exists in this build configuration."],
    url: "https://lld.llvm.org/ELF/linker_script.html",
  },
} satisfies Record<string,LinkerRule>;
