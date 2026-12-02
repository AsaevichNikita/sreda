const syntax = "https://www.jenkins.io/doc/book/pipeline/syntax/";
export const jenkinsSource = "Jenkins Declarative";
export const jenkinsDiscussion = "https://stackoverflow.com/questions/50702655";

// Keys are the message identifiers in pipeline-model-definition, independent of arguments.
const rules = {
  "Parser.UndefinedSection": [
    "pipeline",
    "Проверьте имя и уровень директивы. Внутри pipeline этапы объединяют в stages.",
    "Check the directive and its nesting. Put top-level stages inside stages.",
  ],
  "Parser.MultipleOfSection": [
    "pipeline",
    "Объедините содержимое одноимённых секций на этом уровне в один блок.",
    "Combine the contents of the repeated sections at this level.",
  ],
  "ModelParser.UnknownStageSection": [
    "steps",
    "Проверьте имя директивы внутри stage. Команды сборки, например sh и echo, помещают в steps.",
    "Check the directive inside stage. Put build commands such as sh and echo inside steps.",
  ],
  "ModelParser.ExpectedStage": [
    "stages",
    "Каждый элемент этого блока должен быть именованным stage. Поместите команды внутрь steps соответствующего этапа.",
    "Use a named stage for each entry. Put commands inside that stage’s steps block.",
  ],
  "ModelParser.ExpectedStageName": [
    "stage",
    "Укажите имя этапа в скобках, например stage('Build').",
    "Give the stage a name, for example stage('Build').",
  ],
  "ModelParser.ExpectedStringLiteral": [
    "stage",
    "Укажите строковое имя перед блоком этапа, например stage('Build') { … }.",
    "Put a string name before the stage body, for example stage('Build') { … }.",
  ],
  "ModelParser.StageWithoutBlock": [
    "stage",
    "После имени этапа добавьте блок в фигурных скобках и укажите в нём выполняемые шаги.",
    "Add a closure after the stage name and define its work inside it.",
  ],
  "ModelValidatorImpl.RequiredSection": [
    "pipeline",
    "Добавьте указанную обязательную директиву в выделенный блок. Для pipeline нужны agent и stages, для matrix — axes и stages.",
    "Add the named directive to the highlighted block. A pipeline requires agent and stages, and a matrix requires axes and stages.",
  ],
  "ModelValidatorImpl.NothingForStage": [
    "stage",
    "Укажите, что выполняется на этом этапе. Для команд используйте steps, для нескольких этапов — stages, parallel или matrix.",
    "Define work for the stage. Use steps for commands, or stages, parallel or matrix to group stages.",
  ],
  "ModelValidatorImpl.TwoOfStepsStagesParallel": [
    "stage",
    "Оставьте один способ выполнения этапа. Чтобы запустить команды перед параллельными ветками, вынесите их в отдельный этап.",
    "Choose one execution mode. To run commands before parallel branches, put those commands in a separate stage.",
  ],
  "ModelValidatorImpl.NoStages": [
    "stages",
    "Добавьте хотя бы один именованный stage в этот блок.",
    "Add at least one named stage to this block.",
  ],
  "ModelValidatorImpl.NoSteps": [
    "steps",
    "Добавьте команду этапа, например echo, или удалите пустой этап.",
    "Add a step such as echo, or remove the empty stage.",
  ],
  "ModelValidatorImpl.DuplicateStageName": [
    "stages",
    "Дайте этапам внутри одного блока разные имена.",
    "Give sibling stages distinct names.",
  ],
  "ModelValidatorImpl.NoNestedWithinNestedStages": [
    "parallel",
    "Вынесите внутренний parallel или matrix в отдельный этап либо выполните его этапы последовательно через stages.",
    "Move the inner parallel or matrix to a separate stage, or run its stages sequentially.",
  ],
  "ModelValidatorImpl.AgentInNestedStages": [
    "parallel",
    "Перенесите agent в дочерние этапы или настройте общий agent у pipeline.",
    "Set agent on the child stages or configure a common pipeline agent.",
  ],
  "ModelValidatorImpl.ToolsInNestedStages": [
    "parallel",
    "Объявите tools у тех дочерних этапов, где требуются эти инструменты.",
    "Declare tools on the child stages that use them.",
  ],
  "ModelValidatorImpl.NoAxes": [
    "matrix",
    "Добавьте axis с именем и значениями измерения матрицы.",
    "Add an axis with a name and its matrix values.",
  ],
  "ModelValidatorImpl.NoExcludes": [
    "matrix",
    "Добавьте exclude с исключаемой комбинацией осей или уберите пустой блок excludes.",
    "Add an exclude describing the axes to skip, or omit the empty excludes block.",
  ],
  "ModelValidatorImpl.NoEnvVars": [
    "environment",
    "Укажите переменную и её значение или уберите пустой блок environment.",
    "Assign an environment variable or omit the empty environment block.",
  ],
  "ModelValidatorImpl.NoTools": [
    "tools",
    "Укажите тип и настроенное в Jenkins имя инструмента или уберите пустой блок tools.",
    "Specify a tool type and its installation name, or omit the empty tools block.",
  ],
  "ModelValidatorImpl.EmptyWhen": [
    "when",
    "Добавьте условие запуска этапа, например branch, или уберите пустой блок when.",
    "Add a stage condition such as branch, or omit the empty when block.",
  ],
  "ModelValidatorImpl.EmptySection": [
    "pipeline",
    "Добавьте содержимое указанной необязательной секции или уберите её.",
    "Populate the named optional section or omit it.",
  ],
  "ModelValidatorImpl.DuplicateBuildCondition": [
    "post",
    "Объедините шаги для одинакового условия post в один блок этого условия.",
    "Combine the steps for the repeated post condition into a single condition block.",
  ],
  "ModelValidatorImpl.DuplicateOptionName": [
    "options",
    "Укажите каждый параметр options один раз. Выберите нужное значение у повторяющегося параметра.",
    "Use each option once. Choose the intended value for the repeated option.",
  ],
  "ModelValidatorImpl.DuplicateTriggerName": [
    "triggers",
    "Укажите каждый тип триггера один раз. Для нескольких расписаний cron объедините выражения в одной настройке.",
    "Declare each trigger type once. Combine multiple cron schedules in one trigger.",
  ],
  "ModelValidatorImpl.MissingInputMessage": [
    "input",
    "Укажите в блоке input директиву message с вопросом для участника сборки.",
    "Add a message directive containing the approval prompt to the input block.",
  ],
  "ModelValidatorImpl.DuplicateAxisName": [
    "matrix","Назначьте каждой оси в этом блоке своё имя.","Give each axis in this block a distinct name.",
  ],
  "ModelValidatorImpl.DuplicateAxisValue": [
    "matrix","Перечислите каждое значение этой оси один раз.","List each value only once for this axis.",
  ],
  "ModelValidatorImpl.InvalidIdentifierInEnv": [
    "matrix","Начните имя с латинской буквы или подчёркивания. Далее допустимы цифры, латинские буквы и подчёркивания.",
    "Start the name with an ASCII letter or underscore. Use letters, digits and underscores for the remaining characters.",
  ],
  "ModelParser.ExpectedStringLiteralButGot": [
    "matrix","Укажите строковый литерал. Jenkins строит набор ячеек матрицы по значениям, известным до запуска.",
    "Use a literal string. Jenkins builds the matrix cells from values known before execution.",
  ],
  "ModelParser.MatrixExcludeAxisValuesOrNotValues": [
    "matrix","Выберите values, чтобы перечислить исключаемые значения, или notValues, чтобы исключить всё, кроме перечисленных.",
    "Use values to exclude matching values, or notValues to exclude everything except the listed values.",
  ],
  "ModelParser.NoArgForField": [
    "matrix","Передайте имя оси строкой, например name 'OS'.","Supply a string name for the axis, such as name 'OS'.",
  ],
  "ModelParser.TooManyArgsForField": [
    "matrix","Укажите одно имя для этой оси. Варианты сборки перечислите в values.",
    "Supply one name for this axis. List build variants in values.",
  ],
  "ModelParser.ExpectedWhen": [
    "when","Оформите вычисляемое условие как expression { … } или используйте встроенное условие when.",
    "Wrap a computed condition in expression { … } or use a built-in when condition.",
  ],
  "ModelValidatorImpl.NestedWhenNoArgs": [
    "when","Перенесите условия внутрь фигурных скобок. allOf, anyOf и not принимают вложенные условия.",
    "Put the conditions in the body. allOf, anyOf and not take nested conditions.",
  ],
  "ModelValidatorImpl.NestedWhenWithoutChildren": [
    "when","Добавьте в этот блок хотя бы одно условие.","Add at least one condition to this block.",
  ],
  "ModelValidatorImpl.NestedWhenWrongChildrenCount": [
    "when","Внутри not должно быть ровно одно условие. Чтобы инвертировать группу условий, сначала объедините их через allOf или anyOf.",
    "Put exactly one condition in not. To negate a group, nest allOf or anyOf inside not.",
  ],
  "ModelValidatorImpl.NoNestedWhenAllowed": [
    "when","Задайте аргументы этого условия напрямую. Для сочетания нескольких условий используйте allOf или anyOf.",
    "Pass the arguments directly to this condition. Use allOf or anyOf to combine several conditions.",
  ],
  "ModelValidatorImpl.InvalidUnnamedParameterType": [
    "when","Передайте позиционный аргумент нужного типа. Например, условие branch принимает строку с именем ветки.",
    "Use the expected type for the positional argument. For example, branch takes a branch name as a string.",
  ],
  "ModelValidatorImpl.MissingRequiredStepParameter": [
    "when","Добавьте обязательный именованный аргумент, указанный в сообщении. Для условия environment нужны name и value.",
    "Supply the required named argument shown in the message. The environment condition needs name and value.",
  ],
  "ModelValidatorImpl.InvalidStepParameter": [
    "when","Проверьте написание ключа в аргументах встроенного условия. Правка доступна для однозначной опечатки.",
    "Check the argument name against the built-in condition. A fix is available for an unambiguous typo.",
  ],
  "ModelParser.InvalidInputField": [
    "input","Используйте поле input из справочника. Текст вопроса задаётся полем message.",
    "Use a documented input field. Put the approval prompt in message.",
  ],
  "ModelParser.ExpectedBlockFor": [
    "declarative-pipeline","Оформите содержимое директивы блоком в фигурных скобках.",
    "Give this directive a body enclosed in braces.",
  ],
  "ModelParser.DuplicateEnvVar": [
    "environment","В одном блоке environment задайте значение каждой переменной один раз.",
    "Assign each variable at most once within an environment block.",
  ],
  "ModelParser.InvalidEnvironmentOperation": [
    "environment","В environment строки можно объединять оператором +. Для других вычислений сначала получите строковое значение в отдельном выражении.",
    "Use + to concatenate strings in environment. For other calculations, compute the string in a separate expression.",
  ],
  "ModelParser.InvalidEnvironmentValue": [
    "environment","Для переменной окружения укажите литерал, строковую подстановку или поддерживаемый вызов вроде credentials.",
    "Use a literal, string interpolation, or a supported call such as credentials for the environment value.",
  ],
  "ModelParser.InvalidEnvironmentConcatValue": [
    "environment","Для объединения значений используйте литералы или строки с подстановками. Вызов поместите внутрь подстановки или выполните отдельно.",
    "Concatenate literals or interpolated strings. Put a call inside an interpolation or calculate it separately.",
  ],
  "ModelParser.BareDollarCurly": [
    "environment","Поместите подстановку \${…} в строку с двойными кавычками, чтобы Groovy вычислил выражение внутри строки.",
    "Put the \${…} interpolation inside a double-quoted string so Groovy evaluates it as part of the string.",
  ],
  "ModelParser.RenamedNotifications": [
    "post","Используйте post для действий по результату сборки. Перенесите в него блоки success, failure и always.",
    "Use post for build-result actions. Move success, failure and always into it.",
  ],
  "ModelParser.CannotHaveBlocks": [
    "options","Передайте настройки как аргументы директивы через скобки или именованные параметры.",
    "Pass values as directive arguments, using parentheses or named parameters.",
  ],
  "ModelValidatorImpl.MixedNamedAndUnnamedParameters": [
    "parameters","Используйте форму аргументов, которую принимает директива. Если указываете имена, задайте имена у всех аргументов.",
    "Use the argument form supported by the directive. When using named arguments, name every argument.",
  ],
  "ModelParser.MethodCallWithClosure": [
    "parameters","Параметры и триггеры принимают настройки через аргументы. Используйте значение или вызов без блока команд.",
    "Build parameters and triggers take argument values. Use a value or a call without a command block.",
  ],
  "ModelParser.MapNotAllowed": [
    "triggers","Запишите настройку вызовом директивы, например cron('@daily').",
    "Use a directive call, such as cron('@daily').",
  ],
  "ModelValidatorImpl.WrongNumberOfStepParameters": [
    "triggers","Укажите обязательный аргумент. Например, cron принимает строку расписания.",
    "Supply the required argument. For example, cron takes a schedule string.",
  ],
  "ModelValidatorImpl.InvalidParameterType": [
    "parameters","Используйте тип, ожидаемый этим аргументом. Имя параметра сборки задаётся строкой.",
    "Use the expected type for this argument. A build parameter name is a string.",
  ],
  "ModelParser.ExpectedBoolean": [
    "parallel","Передайте логическое значение true или false без кавычек.",
    "Pass a boolean true or false without quotes.",
  ],
  "ModelParser.ExpectedClosureOrFailFast": [
    "parallel","Передайте блок команд для каждой ветки. Параметр failFast задаётся отдельно логическим значением.",
    "Supply a command block for each branch. Use the boolean failFast separately.",
  ],
  "ModelValidatorImpl.BlockedStep": [
    "steps","Для stage, parallel и настройки задания используйте соответствующую директиву Declarative Pipeline.",
    "Use the corresponding Declarative Pipeline directive for stage, parallel or job settings.",
  ],
  "ModelParser.PipelineBlockNotAtTop": [
    "pipeline","Поместите pipeline на верхний уровень. Ограничения вроде timeout можно задать через options.",
    "Put the pipeline block at the top level. Configure wrappers such as timeout in options.",
  ],
  "ModelParser.InvalidAgent": [
    "agent","Для краткой формы укажите agent any или agent none. Выбор конкретного агента задаётся блоком agent.",
    "Use agent any or agent none in the short form. Select a particular agent with an agent block.",
  ],
  "ModelParser.NoArgForAgent": [
    "agent","Укажите, где выполнять этапы. Используйте agent any, agent none или задайте тип агента в блоке.",
    "Specify where stages run. Use agent any, agent none, or define a type inside an agent block.",
  ],
  "ModelValidatorImpl.NoAgentType": [
    "agent","Выберите тип агента внутри блока или используйте agent any либо agent none.",
    "Choose an agent type inside the block or use agent any or agent none.",
  ],
  "ModelParser.OneAgentMax": [
    "agent","Оставьте один тип агента в этом блоке. Его параметры задаются внутри соответствующей директивы.",
    "Select one agent type in this block. Put its settings inside that agent directive.",
  ],
  "ModelParser.ExpectedTool": [
    "tools","Укажите строковое имя установки инструмента, зарегистрированной в Jenkins.",
    "Supply the string name of a tool installation configured on Jenkins.",
  ],
  "ModelParser.BigIntegerValue": [
    "steps","Запишите целое число, помещающееся в знаковый 64-битный тип, либо передайте строку, если шаг поддерживает её.",
    "Use a signed 64-bit integer, or pass a string if the step supports it.",
  ],
} as const;

export type JenkinsCode = keyof typeof rules;
export const jenkinsRules = new Map(
  Object.entries(rules).map(
    ([code, [section, ru, en]]) =>
      [
        code,
        {
          url:
            syntax +
            "#" +
            (section === "pipeline"
              ? "declarative-pipeline"
              : section === "matrix"
                ? "declarative-matrix"
                : section),
          ru,
          en,
        },
      ] as const,
  ),
);
