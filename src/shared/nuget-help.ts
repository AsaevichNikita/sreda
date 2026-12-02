export const nugetSourceDiscussion =
  "https://stackoverflow.com/questions/61013303";

export const nugetAdvice: Record<string, [string, string]> = {
  NU1008: [
    "При централизованном управлении задайте версию в PackageVersion в Directory.Packages.props и оставьте ссылку PackageReference в проекте.",
    "With central package management, place the version on PackageVersion in Directory.Packages.props and keep the PackageReference in the project.",
  ],
  NU1010: [
    "Для указанной ссылки PackageReference найдите соответствующий PackageVersion в применяемом Directory.Packages.props. Проверьте идентификатор пакета и условия выбора платформы.",
    "Match the PackageReference to a PackageVersion in the effective Directory.Packages.props and check target framework conditions.",
  ],
  NU1015: [
    "У ссылки на пакет отсутствует версия. Укажите требуемую версию в PackageReference или проверьте, что проект действительно использует свой Directory.Packages.props.",
    "Specify the intended PackageReference version or check that the project imports its central package versions.",
  ],
  NU1100: [
    "Проверьте источники для этой платформы и шаблоны packageSourceMapping в NuGet.Config. Нужному пакету должен соответствовать доступный источник.",
    "Check the sources for this target and the packageSourceMapping patterns in NuGet.Config. An enabled source must match the package.",
  ],
  NU1101: [
    "Проверьте имя пакета в PackageReference и источники из сообщения. Если пакет есть во внутреннем реестре, проверьте адрес и соответствующий шаблон packageSourceMapping.",
    "Check the package ID in PackageReference against the sources listed in the diagnostic. For a private feed, verify its address and package source mapping.",
  ],
  NU1102: [
    "Пакет найден, но доступные версии не входят в запрошенный диапазон. Сравните Version и версии из деталей восстановления. Для транзитивной зависимости проверьте диапазон в родительском пакете.",
    "Compare the requested version range with the versions found in each feed. For a transitive dependency, check the constraint in its parent package.",
  ],
  NU1103: [
    "Для запрошенного диапазона найдены только предварительные версии. Проверьте доступность стабильного выпуска или явно укажите подходящую предварительную версию.",
    "Only prerelease versions satisfy this range. Check for a stable release or explicitly select an appropriate prerelease version.",
  ],
  NU1108: [
    "В цепочке зависимостей пакет снова ссылается на себя. Найдите повторяющееся имя в цепочке и устраните обратную зависимость.",
    "Follow the dependency chain to the repeated package and remove or replace the dependency that closes the cycle.",
  ],
  NU1201: [
    "Проверьте TargetFramework обоих проектов в ProjectReference. Добавьте совместимую целевую платформу в библиотеку или измените платформу вызывающего проекта.",
    "Compare the target frameworks of the referenced and consuming project. Provide a compatible library target or retarget the consumer.",
  ],
  NU1202: [
    "Библиотека пакета не поддерживает TargetFramework проекта. Проверьте перечисленные платформы и выберите совместимую версию библиотеки или платформу проекта.",
    "Compare the package's supported target frameworks with the project and choose a compatible package version or project target.",
  ],
  NU1301: [
    "Откройте NuGet.Config и проверьте доступность источника из сообщения. Для локального источника проверьте каталог, для удалённого — адрес и учётные данные.",
    "Check the source named in NuGet.Config. Verify that a local feed directory exists or that the remote address and credentials work.",
  ],
  NU1504: [
    "Один идентификатор пакета включён несколько раз. Сверьте версии и метаданные в проекте и импортируемых файлах. Оставьте одну ссылку или используйте Update для её метаданных.",
    "Compare versions and metadata on duplicate package references across the project and its imports. Keep one declaration or use Update for metadata.",
  ],
  NU1603: [
    "NuGet выбрал другую версию, поскольку запрошенная нижняя граница отсутствует. Проверьте источник. Если выбранная версия подходит, её можно явно указать в прямой ссылке проекта.",
    "The requested lower bound was unavailable and NuGet resolved another version. Check the feed. If that version is suitable, make it explicit in the direct project reference.",
  ],
  NU1604: [
    "Для зависимости отсутствует включительная нижняя граница. Укажите поддерживаемую минимальную версию и проверьте, что она доступна в рабочем источнике.",
    "Specify an inclusive lower bound for the dependency and verify that this minimum version is available from the configured feed.",
  ],
  NU1605: [
    "Сравните обе цепочки зависимостей из сообщения. Прямая ссылка может выбирать более низкую версию. Согласуйте версии с ограничениями пакетов в обеих цепочках.",
    "Compare both dependency paths. A direct reference may select a lower version. Choose versions that satisfy the requirements of both paths.",
  ],
};

export function nugetResolvedVersion(message: string) {
  const match =
    /(?:^|NU1603: )([\w.-]+) depends on ([\w.-]+) \(>= ([0-9]+(?:\.[0-9]+){1,3})\) but ([\w.-]+) ([\d.]+) was not found\. ([\w.-]+) ([0-9]+(?:\.[0-9]+){1,3}) was resolved instead\.$/.exec(
      message,
    );
  if (
    match &&
    match[2] === match[4] &&
    match[2] === match[6] &&
    match[3] === match[5] &&
    match[3] !== match[7]
  )
    return {
      parent: match[1],
      name: match[2],
      requested: match[3],
      resolved: match[7],
    };
}
