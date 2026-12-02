// ValidationCode values are from dockerfile-utils 0.16.3 (locked with the language server).
type Advice = [codes: number[], section: string, ru: string, en: string];
const advice: Advice[] = [
  [
    [0],
    "format",
    "Приведите регистр инструкций к одному стилю, например FROM, COPY и RUN.",
    "Use consistent instruction casing, for example FROM, COPY and RUN.",
  ],
  [
    [1],
    "parser-directives",
    "Запишите имя директивы строчными буквами, например # syntax=.",
    "Use lowercase for the parser directive name, for example # syntax=.",
  ],
  [
    [2, 3, 4, 5, 6, 7, 9],
    "format",
    "Сверьте число аргументов инструкции с сообщением. Кавычки и переносы строк могут изменить разбор аргументов.",
    "Check the reported argument count and inspect quoting and line continuations.",
  ],
  [
    [8, 22],
    "from",
    "Для одного этапа используйте FROM image. Для именованного этапа используйте FROM image AS name.",
    "Use FROM image for an unnamed stage or FROM image AS name to name it.",
  ],
  [
    [10],
    "from",
    "Назначьте каждому этапу уникальное имя и обновите ссылки COPY --from на переименованный этап.",
    "Give each stage a unique name and update COPY --from references to the renamed stage.",
  ],
  [
    [11],
    "format",
    "Удалите пустую строку внутри продолжения инструкции. Если инструкция окончена, уберите символ продолжения перед этой строкой.",
    "Remove the blank continuation line, or remove the preceding continuation character if the instruction is complete.",
  ],
  [
    [12],
    "from",
    "Проверьте имя после AS. Используйте простое имя этапа вроде build и то же имя в ссылках на этап.",
    "Use a valid stage name such as build after AS and use the same name when referring to the stage.",
  ],
  [
    [13],
    "healthcheck",
    "Проверьте нижнюю границу числового параметра в сообщении, например число попыток --retries должно быть положительным.",
    "Check the lower bound for this numeric option. For example, --retries must be positive.",
  ],
  [
    [14],
    "format",
    "Уберите повтор указанного флага в этой инструкции и оставьте нужное значение.",
    "Specify the reported flag once for this instruction and keep the intended value.",
  ],
  [
    [15, 16, 17, 19],
    "healthcheck",
    "Задайте длительность вместе с единицей времени, например --timeout=3s. Проверьте минимальную длительность, указанную для параметра.",
    "Supply a duration with its unit, such as --timeout=3s, and check the minimum allowed for the option.",
  ],
  [
    [18],
    "format",
    "Проверьте значение после знака = у указанного флага.",
    "Provide the value after the equals sign in the flagged option.",
  ],
  [
    [20],
    "from",
    "Начните этап сборки с FROM и укажите базовый образ. Для пустой файловой системы можно использовать FROM scratch.",
    "Start the build stage with FROM and a base image. Use FROM scratch if an empty base is intended.",
  ],
  [
    [21, 52],
    "escape",
    "Проверьте директиву # escape в начале файла. Допустима одна такая директива со значением — обратной косой чертой или обратной кавычкой.",
    "Use a single escape directive at the top of the file, with a backslash or backtick as its value.",
  ],
  [
    [23],
    "copy",
    "Когда источников несколько, укажите каталог назначения с завершающим разделителем, например /app/.",
    "When copying multiple sources, end the destination directory with a separator, such as /app/.",
  ],
  [
    [24, 25],
    "expose",
    "В EXPOSE укажите порт контейнера и при необходимости протокол, например EXPOSE 8080/tcp. Привязка к порту хоста задаётся при запуске.",
    "Use the container port and optionally its protocol, for example EXPOSE 8080/tcp. Configure host-side publishing at runtime.",
  ],
  [
    [26, 51],
    "from",
    "Проверьте имя образа, тег или digest в FROM. Если используется ARG, проверьте его объявление до первого FROM и значение при сборке.",
    "Check the image name, tag or digest in FROM. For an ARG reference, check its declaration before FROM and its build-time value.",
  ],
  [
    [27],
    "stopsignal",
    "Укажите допустимый сигнал завершения для целевой системы, например SIGTERM в Linux.",
    "Specify a stop signal supported by the target OS, such as SIGTERM on Linux.",
  ],
  [
    [28, 38],
    "format",
    "Проверьте первое слово инструкции и перенос предыдущей строки. Имена инструкций и формы аргументов перечислены в справочнике Dockerfile.",
    "Check the instruction keyword and the previous line continuation. Consult the reference for supported instructions and argument forms.",
  ],
  [
    [29, 30],
    "onbuild",
    "После ONBUILD укажите одну разрешённую инструкцию для дочерней сборки. Вложенный ONBUILD и FROM в качестве триггера недопустимы.",
    "Use one supported child-build instruction after ONBUILD. ONBUILD cannot be nested and FROM cannot be its trigger.",
  ],
  [
    [31, 32],
    "shell",
    'Передайте командную оболочку и её аргументы непустым JSON-массивом строк, например SHELL ["/bin/sh", "-c"].',
    'Supply the shell and its arguments as a non-empty JSON array of strings, for example SHELL ["/bin/sh", "-c"].',
  ],
  [
    [33, 34],
    "env",
    "Проверьте имя перед знаком = и запись пары name=value.",
    "Check that the name before the equals sign is present and use the name=value form.",
  ],
  [
    [35, 36],
    "environment-replacement",
    "Закройте кавычку тем же символом. Проверьте экранирование внутри значения.",
    "Close the opening quote with the matching character and check escapes inside the value.",
  ],
  [
    [37],
    "format",
    "Для инструкций, которые задают одно итоговое значение на этап, сохраните нужное объявление. Проверьте границу этапа FROM.",
    "Keep the intended declaration for instructions that set a single effective value per stage. Check the enclosing FROM stage.",
  ],
  [
    [39],
    "add",
    "Проверьте написание флага ADD и версию синтаксиса Dockerfile, в которой он поддерживается.",
    "Check the ADD flag spelling and the Dockerfile syntax version that supports it.",
  ],
  [
    [40, 47],
    "copy",
    "Проверьте флаги COPY. У --from укажите этап, образ или именованный контекст, из которого берутся исходники.",
    "Check the COPY options. For --from, identify the stage, image or named context containing the sources.",
  ],
  [
    [41],
    "from",
    "Сверьте флаг FROM со справочником. Платформа задаётся через --platform.",
    "Check the FROM flag against its reference. Set the platform using --platform.",
  ],
  [
    [42, 43, 46],
    "healthcheck",
    "После параметров HEALTHCHECK задайте CMD и исполняемую проверку. Для отключения унаследованной проверки предусмотрена форма HEALTHCHECK NONE.",
    "Follow HEALTHCHECK options with CMD and its check command. Use HEALTHCHECK NONE to disable an inherited check.",
  ],
  [
    [44],
    "environment-replacement",
    "Сверьте оператор подстановки переменной с синтаксисом выбранной версии Dockerfile.",
    "Check the variable expansion operator against the chosen Dockerfile syntax version.",
  ],
  [
    [45],
    "maintainer-deprecated",
    "Перенесите сведения об авторе в LABEL, например в org.opencontainers.image.authors.",
    "Move author metadata into a LABEL, such as org.opencontainers.image.authors.",
  ],
  [
    [48],
    "copy",
    "Проверьте значение логического флага. Для явного значения используйте true или false.",
    "Check the boolean option value and use true or false when setting it explicitly.",
  ],
  [
    [49],
    "shell-and-exec-form",
    "В exec-форме используйте двойные кавычки для строк JSON-массива.",
    "Use double-quoted JSON strings in the exec form.",
  ],
  [
    [50],
    "workdir",
    "Задайте абсолютный рабочий каталог перед относительными WORKDIR, чтобы путь не зависел от рабочего каталога базового образа.",
    "Set an absolute working directory before relative WORKDIR instructions so the path is independent of the base image.",
  ],
];

export const dockerfileAdvice = new Map(
  advice.flatMap(([codes, section, ru, en]) =>
    codes.map(
      (code) =>
        [
          String(code),
          {
            ru,
            en,
            url: "https://docs.docker.com/reference/dockerfile/#" + section,
          },
        ] as const,
    ),
  ),
);
