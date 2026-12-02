export const kustomizeManual="https://kubectl.docs.kubernetes.io/references/kustomize/kustomization/";
const advice={
  sortConflict:["sortoptions/","Настройки старой сортировки заданы для fifo","Поля legacySortOptions действуют при order: legacy. Чтобы сохранить fifo, удалите параметры старой сортировки.","Legacy ordering options used with fifo","legacySortOptions requires legacy ordering. To keep fifo, remove the legacy options."],
  sourceConflict:["replacements/","Для одной замены указаны два источника","source читает поле ресурса, sourceValue задаёт постоянное значение. Выберите источник, из которого нужно заполнить цели.","Replacement specifies two sources","source reads a resource field and sourceValue supplies a constant. Choose which one should populate the targets."],
  targetSelect:["replacements/","У цели замены отсутствует select","В targets каждый элемент должен выбрать ресурсы через select. Ограничьте выбор по kind, name или меткам, прежде чем указывать изменяемые поля.","Replacement target lacks a selector","Each targets entry needs select. Narrow the selection by kind, name or labels before choosing the fields to change."],
  version:["","Версия API не соответствует виду файла","Kustomization использует v1beta1, а Component — v1alpha1 из группы kustomize.config.k8s.io. Выберите версию для указанного kind.","API version does not match the kind","Use kustomize.config.k8s.io/v1beta1 for a Kustomization and v1alpha1 for a Component."],
  kind:["","Неизвестный вид конфигурации Kustomize","В корне укажите Kustomization для набора ресурсов или Component для переиспользуемого компонента.","Unknown Kustomize kind","Use Kustomization for a set of resources or Component for a reusable component."],
  typo:["","Опечатка в имени поля Kustomize","Kustomize разбирает имена полей с учётом регистра. Исправьте имя, сохранив значение поля.","Misspelled Kustomize field","Kustomize field names are case-sensitive. Correct the key and retain its value."],
  sort:["sortoptions/","Неизвестный порядок вывода ресурсов","fifo сохраняет порядок добавления ресурсов. legacy сортирует их по правилам Kustomize.","Unknown resource sort order","Use fifo to retain accumulation order or legacy for Kustomize's predefined order."],
  literal:["configmapgenerator/","Некорректный литерал генератора","Запишите ключ и значение как КЛЮЧ=значение. Пустое значение допустимо, пустой ключ вызывает ошибку.","Malformed generator literal","Enter KEY=value. The value may be empty but the key must have a name."],
  duplicate:["configmapgenerator/","Генератор повторно объявляет ключ","У каждого ключа ConfigMap или Secret должно быть одно значение. Удалите повтор или выберите другое имя.","Duplicate generated key","Each generated ConfigMap or Secret key must have one value. Remove the duplicate or choose a different key."],
  generatorName:["configmapgenerator/","У генератора отсутствует имя","Задайте name. Оно служит основой имени создаваемого ConfigMap или Secret.","Missing generator name","Set name to the base name for the generated ConfigMap or Secret."],
  resource:["resources/","Ресурс включён повторно","Один и тот же файл или каталог включён дважды. Оставьте одну ссылку, чтобы ресурс получил единственный идентификатор.","Resource included twice","The same resource path is listed twice. Keep one entry so that its resource identifiers are registered once."],
  patch:["patches/","У патча должен быть один источник","Укажите путь к файлу через path или текст патча через patch. Поле target выбирает объекты, к которым применяется патч.","A patch needs one source","Supply the patch file in path or the inline contents in patch. The target field selects the affected resources."],
  replacement:["replacements/","Ссылка на файл совмещена со встроенным replacement","Запишите правило замены целиком в указанном файле или задайте его поля прямо здесь.","External and inline replacement combined","Put the replacement rule entirely in the referenced file or specify its fields inline."],
  endpoints:["replacements/","У замены отсутствует источник или цель","Укажите источник значения и хотя бы один элемент targets, который получит это значение.","Replacement source or target missing","Specify a value source and at least one entry in targets that receives that value."],
} as const;
export type KustomizeCode=keyof typeof advice;
export const kustomizeUrls=Object.values(advice).map(item=>kustomizeManual+item[0]);
export function kustomizeHelp(code:unknown,locale:"ru"|"en"){
  if(typeof code!=="string" || !Object.hasOwn(advice,code))return;
  const item=advice[code as KustomizeCode],i=locale==="ru"?1:3;
  return {id:"kustomize/"+code,title:item[i],explanation:item[i+1],action:"",matched:true,documentation:kustomizeManual+item[0]};
}
