import type { Locale } from "./types";

const reference="https://docs.gitlab.com/ci/yaml/#";
const articles = {
  "local-include": ["includelocal", "Локальный файл CI не найден", "Local CI file is missing",
    "Путь include:local считается от корня репозитория. Проверьте написание и наличие файла в той же ветке.",
    "Resolve include:local from the repository root. Check the spelling and make sure the file is present on the same branch."],
  "extends-missing": ["extends", "Шаблон extends не найден", "Missing extends parent",
    "Укажите имя существующего задания или скрытого шаблона. Начальная точка входит в имя скрытого шаблона.",
    "Use the name of a job or hidden template. A leading dot is part of a hidden template's name."],
  "extends-cycle": ["extends", "Цикл наследования extends", "Circular extends chain",
    "Разорвите цепочку наследования. Проверьте указанные шаблоны: задание не может наследовать себя через другой шаблон.",
    "Break the inheritance chain. A job cannot extend itself through another template."],
  "extends-depth": ["extends", "Слишком глубокое наследование", "Too many inheritance levels",
    "GitLab допускает до 11 уровней extends. Перенесите ближайшие общие параметры в общий шаблон и сократите цепочку.",
    "GitLab permits up to 11 extends levels. Move common settings into a shared template to shorten the chain."],
  "stage-missing": ["stages", "Стадия не объявлена", "Undeclared stage",
    "Сверьте stage со списком stages. Для заданий без stage по умолчанию используется test, и она тоже должна быть в списке.",
    "Check stage against the stages list. Jobs without stage use test by default, which must also be in the list."],
  "needs-missing": ["needsoptional", "Задание из needs не найдено", "Missing job in needs",
    "Сверьте имя запускаемого задания. Скрытые шаблоны с точкой сами не запускаются. Для задания, которое может отсутствовать из-за rules, доступно optional: true.",
    "Check the name of a runnable job. Hidden templates do not run on their own. Use optional: true when rules can intentionally omit the job."],
  "needs-later": ["needs", "Задание из needs запускается позже", "Needed job is in a later stage",
    "В needs можно ссылаться на задание той же или более ранней стадии. Проверьте порядок stages и назначение обеих стадий.",
    "A local need can refer to the same stage or an earlier stage. Check the stages order and the stage of each job."],
  "dependencies-missing": ["dependencies", "Источник артефактов не найден", "Missing artifact producer",
    "Укажите имя запускаемого задания с артефактами. Для связи с другой pipeline предусмотрены отдельные варианты needs.",
    "Use the name of a runnable job that publishes artifacts. Use an appropriate needs form for artifacts from another pipeline."],
  "dependencies-stage": ["dependencies", "Артефакты указаны из той же или более поздней стадии", "Artifact producer must be in an earlier stage",
    "dependencies загружает артефакты из предыдущих стадий. Когда оба задания в одной стадии, укажите источник через needs:artifacts.",
    "dependencies downloads artifacts from earlier stages. For an artifact producer in the same stage, use needs:artifacts."],
  "dependencies-subset": ["needsartifacts", "Источник артефактов отсутствует в needs", "Artifact producer is absent from needs",
    "При совместном использовании GitLab требует каждое имя из dependencies в needs той же pipeline. Для простой конфигурации перечислите источники в needs с artifacts: true.",
    "When the keys are combined, GitLab requires every dependencies job to appear in needs from the same pipeline. For a simpler configuration, use needs with artifacts: true."],
} as const;

export type GitLabFinding = keyof typeof articles;
export const gitLabPipelineUrls=Object.values(articles).map(article=>reference+article[0]);
export function gitLabPipelineHelp(code:unknown,locale:Locale){
  if(typeof code!=="string" || !Object.hasOwn(articles,code))return;
  const [anchor,ru,en,ruExplanation,enExplanation]=articles[code as GitLabFinding];
  return {id:"gitlab-pipeline/"+code,title:locale==="ru"?ru:en,explanation:locale==="ru"?ruExplanation:enExplanation,
    action:"",documentation:reference+anchor,matched:true};
}
