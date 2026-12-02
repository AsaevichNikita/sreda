import type { Diagnostic } from "./types";
import { nugetResolvedVersion } from "./nuget-help";

export const duplicateItemsDiscussion =
  "https://stackoverflow.com/questions/75998879";

// Microsoft Learn references are attached by code from the SDK and MSBuild catalogs.
export const dotnetProjectAdvice: Record<string, [string, string]> = {
  MSB3022: [
    "У задачи одновременно заданы взаимоисключающие параметры. Для Copy выберите один способ назначения — каталог или список файлов.",
    "Supply one destination mode to Copy. Use a directory or an explicit list of destination files.",
  ],
  MSB3024: [
    "В DestinationFiles передан существующий каталог. Задайте имя файла внутри каталога или используйте DestinationFolder.",
    "DestinationFiles names an existing directory. Specify a file in that directory or use DestinationFolder.",
  ],
  MSB4003: [
    "Зарезервированный атрибут должен иметь точный регистр, например Condition или ContinueOnError. Исправьте его написание на указанной задаче.",
    "Use the exact casing of the reserved task attribute, for example Condition or ContinueOnError.",
  ],
  MSB4011: [
    "Один файл импортируется повторно. Найдите обе строки Import по путям из сообщения и оставьте одну цепочку импорта.",
    "Follow both import locations in the diagnostic and keep a single import chain for that file.",
  ],
  MSB4012: [
    "Список @(...) склеен с другим текстом там, где задача ожидает элементы. Передайте списки отдельно через точку с запятой или используйте преобразование каждого элемента.",
    "Separate item lists with a semicolon or use an item transform to change each path before passing it to the task.",
  ],
  MSB4021: [
    "Проверьте значение ContinueOnError после подстановки свойств. Для остановки при ошибке подходит ErrorAndStop. Для продолжения выберите требуемый режим обработки ошибок.",
    "Check the expanded ContinueOnError value. Use ErrorAndStop to stop on failure or choose a supported continuation mode.",
  ],
  MSB4030: [
    "Значение параметра задачи не соответствует его типу. Проверьте раскрытые свойства. Для логического параметра используйте true или false.",
    "Check the expanded input against the task parameter type. Use true or false for a Boolean parameter.",
  ],
  MSB4033: [
    "Поле метаданных вычисляет сам MSBuild, например FullPath. Поместите своё значение в метаданные под отдельным именем.",
    "Use a distinct custom metadata name. MSBuild computes reserved metadata such as FullPath.",
  ],
  MSB4035: [
    "Добавьте обязательный атрибут, названный в сообщении, и укажите значение. Например, у Target должно быть имя Name.",
    "Supply the required attribute named in the diagnostic and give it a value, for example Name on Target.",
  ],
  MSB4041: [
    "У корневого Project неверное пространство имён. Для SDK-проекта допустим Project без xmlns, для старого формата используется пространство MSBuild 2003.",
    "Use a Project element without a default namespace for an SDK-style file, or use the MSBuild 2003 namespace for the older format.",
  ],
  MSB4111: [
    "У одного элемента одновременно заданы операции Include, Update или Remove. Выберите одну операцию, соответствующую назначению элемента.",
    "Choose one item operation. Use Include to add, Update to set metadata, or Remove to exclude.",
  ],
  MSB4116: [
    "В Condition цели использованы метаданные отдельного элемента. Перенесите условие на задачу, обрабатывающую этот элемент, или явно преобразуйте список.",
    "Move the metadata condition to the task that processes individual items, or use a valid item transform in the target condition.",
  ],
  MSB4210: [
    "Цепочка Import возвращается к тому же файлу. Проверьте импорты в проекте и связанных .props или .targets и уберите обратную ссылку.",
    "Trace the imports in the project and its props or targets and remove the link that imports the same file back into itself.",
  ],
  MSB4236: [
    "Проверьте имя Sdk в корневом Project и версию SDK, которую выбирает global.json. Для пользовательского SDK проверьте его установку или настроенный источник пакетов.",
    "Check the SDK name on Project and the version selected by global.json. For a custom SDK, verify its installation or package source.",
  ],
  NETSDK1013: [
    "SDK не распознал целевую платформу. Проверьте TargetFramework в проекте и импортированных .props. Например, для .NET 10 значение записывается как net10.0.",
    "Check the TargetFramework in the project and imported properties. For example, .NET 10 uses net10.0.",
  ],
  NETSDK1022: [
    "SDK уже включил указанный файл по умолчанию. Если в проекте заданы метаданные этого элемента, замените Include на Update. Если метаданных нет, можно убрать повторное объявление.",
    "The SDK already includes this file. Use Update to keep project-specific metadata, or remove the repeated declaration if it has no metadata.",
  ],
  NETSDK1031: [
    "Автономной сборке нужен RuntimeIdentifier. Укажите платформу развёртывания или выберите сборку с установленной средой выполнения.",
    "Supply the deployment RuntimeIdentifier for a self-contained build, or choose framework-dependent output.",
  ],
  NETSDK1032: [
    "Архитектуры RuntimeIdentifier и PlatformTarget расходятся. Выберите одну архитектуру для обоих параметров, например win-x64 и x64.",
    "Align the architecture in RuntimeIdentifier with PlatformTarget, for example win-x64 with x64.",
  ],
  NETSDK1045: [
    "Выбранный SDK старше целевого .NET. Сравните TargetFramework с dotnet --list-sdks и версией в global.json. Установите подходящий SDK или выберите поддерживаемую проектом версию .NET.",
    "Compare TargetFramework with dotnet --list-sdks and global.json. Install a compatible SDK or retarget the project to a supported framework.",
  ],
  NETSDK1073: [
    "Проверьте имя FrameworkReference и доступность этой платформы для TargetFramework. Для ASP.NET Core используется Microsoft.AspNetCore.App.",
    "Check the FrameworkReference name and its availability for the target. ASP.NET Core uses Microsoft.AspNetCore.App.",
  ],
  NETSDK1080: [
    'ASP.NET Core входит в общую среду выполнения. Для обычного SDK используйте FrameworkReference Include="Microsoft.AspNetCore.App". Web SDK добавляет эту ссылку сам.',
    "For the base SDK, reference Microsoft.AspNetCore.App with FrameworkReference. The Web SDK includes this shared framework automatically.",
  ],
  NETSDK1083: [
    "Уточните RuntimeIdentifier по каталогу .NET RID. Проверьте регистр, операционную систему и архитектуру, например linux-x64.",
    "Check the RuntimeIdentifier against the .NET RID catalog, including case, OS and architecture, for example linux-x64.",
  ],
  NETSDK1135: [
    "Минимальная версия ОС в SupportedOSPlatformVersion превышает версию платформы сборки. Проверьте обе версии и согласуйте их с реально используемыми API.",
    "The minimum supported OS version exceeds the target platform version. Align both versions with the APIs the application uses.",
  ],
  NETSDK1136: [
    "WPF и Windows Forms требуют Windows в целевой платформе. Для приложения .NET 10 под Windows укажите net10.0-windows. Проверьте также ссылки на проекты с этими библиотеками.",
    "Target Windows to use WPF or Windows Forms, for example net10.0-windows for .NET 10. Check project references that use these libraries as well.",
  ],
  NETSDK1137: [
    "Для современного Windows-проекта можно указать Microsoft.NET.Sdk в атрибуте Sdk. Сохраните Windows в TargetFramework и нужный флаг UseWPF или UseWindowsForms.",
    "Use Microsoft.NET.Sdk for a modern Windows project. Keep the Windows target and the appropriate UseWPF or UseWindowsForms property.",
  ],
  NETSDK1139: [
    "Проверьте идентификатор платформы после дефиса в TargetFramework. Например, проект .NET 10 только для Windows может использовать net10.0-windows.",
    "Check the platform identifier after the dash in TargetFramework. A Windows-specific .NET 10 project can use net10.0-windows.",
  ],
  NETSDK1147: [
    "Целевая платформа требует дополнительный workload. Посмотрите перечисленные SDK компоненты. Команда dotnet workload restore в папке проекта устанавливает требуемые рабочие нагрузки.",
    "Review the workloads listed by the SDK. Run dotnet workload restore in the project directory to install the required workloads.",
  ],
  NETSDK1189: [
    "Prefer32Bit не действует для этой целевой платформы. Уберите этот параметр или задайте архитектуру развёртывания через RuntimeIdentifier.",
    "Remove Prefer32Bit for this target. If deployment requires a particular architecture, configure the corresponding RuntimeIdentifier.",
  ],
  NETSDK1199: [
    "Пути артефактов нужны MSBuild на раннем этапе. Задайте ArtifactsPath или UseArtifactsOutput в Directory.Build.props, который применяется к проекту.",
    "Set ArtifactsPath or UseArtifactsOutput in the applicable Directory.Build.props so MSBuild receives the setting early enough.",
  ],
  MSB4019: [
    "Не удалось открыть файл из Import. Проверьте путь относительно импортирующего файла. Если импорт действительно необязателен, задайте ему Condition с Exists.",
    "Check the Import path relative to the importing file. Use an Exists condition if the import is genuinely optional.",
  ],
  MSB4025: [
    "MSBuild не смог прочитать XML проекта или импорта. Откройте указанную строку, проверьте парные теги и кавычки. Если файл отсутствует, проверьте путь и права на чтение.",
    "Inspect the reported project or import. Check matching XML tags and quotes at the reported location, then the path and read access if the file could not be opened.",
  ],
  MSB4232: [
    "Элемент ItemGroup вне Target требует операции. Используйте Include для добавления файла, Update для изменения метаданных существующего элемента или Remove для исключения.",
    "Specify an operation on the item outside Target. Use Include to add a file, Update to change existing metadata, or Remove to exclude it.",
  ],
  MSB4092: [
    "Разбор Condition остановился на указанном символе. Проверьте оба операнда сравнения, кавычки и скобки, например '$(Configuration)' == 'Debug'.",
    "Inspect both operands, quotation marks and parentheses in the Condition, for example '$(Configuration)' == 'Debug'.",
  ],
  MSB4113: [
    "Результатом Condition должно быть логическое значение. Для строкового свойства явно сравните его со значением, например '$(Configuration)' == 'Debug'.",
    "A Condition must evaluate to a Boolean. Compare a string property with the expected value explicitly.",
  ],
  MSB4130: [
    "В Condition смешаны And и Or. Сгруппируйте сравнения скобками в том порядке, в котором должно вычисляться условие.",
    "Group the comparisons with parentheses to make the intended evaluation of And and Or explicit.",
  ],
  MSB4004: [
    "Это зарезервированное свойство задаёт сам MSBuild. Выберите другое имя для собственного свойства и обновите обращения к нему.",
    "MSBuild owns this reserved property. Choose a distinct project property name and update its uses.",
  ],
  MSB4006: [
    "В зависимостях целей образовался цикл. Проследите указанную цепочку и исправьте связь DependsOnTargets, BeforeTargets или AfterTargets, которая ведёт обратно.",
    "Follow the target chain in the message and correct the dependency or ordering link that leads back to an earlier target.",
  ],
  MSB4036: [
    "MSBuild не нашёл задачу. Проверьте её имя. Для пользовательской задачи проверьте декларацию UsingTask, сборку и доступность её зависимостей.",
    "Check the task name. For a custom task verify UsingTask, the assembly path and its dependencies.",
  ],
  MSB4044: [
    "Задаче не передан обязательный параметр. Проверьте указанный атрибут и значение свойства или списка, которое в него подставляется.",
    "Supply the required task parameter and check that the property or item list passed to it has a value.",
  ],
  MSB4057: [
    "Цель с указанным именем отсутствует. Проверьте имя в DependsOnTargets или вызове и убедитесь, что файл с объявлением Target импортирован.",
    "Check the target name in the dependency or invocation and ensure the file declaring it is imported.",
  ],
  MSB4064: [
    "Задача не принимает этот параметр. Проверьте название атрибута и версию задачи, загруженную через UsingTask.",
    "Check the parameter against the task's supported inputs and the version loaded by UsingTask.",
  ],
  MSB4066: [
    "Атрибут недопустим на этом XML-элементе. Проверьте родительскую группу и перенесите значение в предусмотренный свойством или элементом узел.",
    "Check the attribute and its parent element. Move the value to the supported property or item location.",
  ],
  MSB4067: [
    "Дочерний элемент расположен в неподходящей группе. Свойства объявляются в PropertyGroup, списки файлов и ссылок — в ItemGroup, задачи — внутри Target.",
    "Move the child to its appropriate parent. Put properties in PropertyGroup, items in ItemGroup and tasks inside Target.",
  ],
  MSB4184: [
    "Не удалось вычислить выражение свойства. Проверьте данные, подставленные в метод, их формат и допустимый диапазон.",
    "Inspect the expanded property expression and verify the method arguments, their format and range.",
  ],
  MSB4186: [
    "Проверьте имя класса, статического метода и аргументы в функции свойства MSBuild. Для вызова используется синтаксис $([Тип]::Метод(...)).",
    "Check the allowed type, static method and argument list in the MSBuild property function.",
  ],
  MSB3030: [
    "Задача Copy не нашла исходный файл. Проверьте путь и порядок выполнения цели, которая должна его создать.",
    "Check the Copy source path and the ordering of the target that produces the file.",
  ],
  MSB3023: [
    "У задачи Copy укажите DestinationFolder для каталога или DestinationFiles для списка имён назначения.",
    "Set DestinationFolder for a directory or DestinationFiles for a list of destination file names on the Copy task.",
  ],
};

export function dotnetProjectRange(
  issue: Diagnostic,
  line: string,
  stamp?: number,
) {
  const start = issue.column - 1;
  if (
    (issue.source !== ".NET SDK" && issue.source !== "NuGet") ||
    stamp === undefined ||
    issue.buildSourceStamp !== stamp ||
    line !== issue.reportedSourceLine ||
    issue.line !== issue.endLine ||
    !issue.endColumn ||
    start < 0
  )
    return;
  const end = issue.endColumn - 1,
    token = line.slice(start, end);
  if (issue.source === "NuGet") {
    const value =
      issue.code === "NU1603" ? nugetResolvedVersion(issue.message) : undefined;
    if (value?.requested === token)
      return {
        start,
        end,
        text: value.resolved,
        ru: "Указать выбранную при восстановлении версию " + value.resolved,
        en: "Use the version selected by restore (" + value.resolved + ")",
      };
    return;
  }
  if (
    issue.code === "NETSDK1022" &&
    token === "Include" &&
    /^\s*=/.test(line.slice(end))
  )
    return {
      start,
      end,
      text: "Update",
      ru: "Заменить Include на Update для уже включённого файла",
      en: "Use Update for the item already included by the SDK",
    };
  if (issue.code === "NETSDK1136" && /^net\d+\.\d+$/.test(token))
    return {
      start,
      end,
      text: token + "-windows",
      ru: "Указать платформу Windows для " + token,
      en: "Target Windows for " + token,
    };
  if (
    issue.code === "NETSDK1137" &&
    token === "Microsoft.NET.Sdk.WindowsDesktop"
  )
    return {
      start,
      end,
      text: "Microsoft.NET.Sdk",
      ru: "Использовать Microsoft.NET.Sdk",
      en: "Use Microsoft.NET.Sdk",
    };
}

export function dotnetProjectFix(
  issue: Diagnostic,
  line: string,
  stamp: number | undefined,
  uri: string,
) {
  const range = dotnetProjectRange(issue, line, stamp);
  if (!range) return;
  return {
    title: range.en,
    kind: "quickfix",
    isPreferred: true,
    sredaTitle: {
      ru: range.ru,
      en: range.en,
    },
    sredaPreview:
      line.slice(0, range.start) + range.text + line.slice(range.end),
    edit: {
      changes: {
        [uri]: [
          {
            range: {
              start: { line: issue.line - 1, character: range.start },
              end: { line: issue.line - 1, character: range.end },
            },
            newText: range.text,
          },
        ],
      },
    },
  };
}
