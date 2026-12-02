import type {JenkinsCode} from "../../src/shared/jenkins-rules";

const command="steps { echo 'ok' }";
const stage=(body=command,name="Build")=>"stage('"+name+"') {\n"+body+"\n}";
const stages=(body=stage())=>"stages {\n"+body+"\n}";
const pipeline=(...sections:string[])=>"pipeline {\n"+sections.join("\n")+"\n}\n";
const valid=pipeline("agent any",stages());
const withStage=(...body:string[])=>pipeline("agent any",stages(stage([...body,command].join("\n"))));
const withSteps=(body:string)=>pipeline("agent any",stages(stage("steps { "+body+" }")));
const when=(inner:string)=>withStage("when { "+inner+" }");
const axes=(inner:string)=>"axes { "+inner+" }";
const axis=(name:string,values:string)=>"axis { name '"+name+"'; values "+values+" }";
const matrix=(...inner:string[])=>pipeline("agent any",stages(stage("matrix {\n"+[...inner,stages()].join("\n")+"\n}","Test matrix")));
const defaultAxes=axes(axis("OS","'linux', 'windows'"));
const configured=(section:string)=>pipeline("agent any",section,stages());
const environment=(section:string)=>configured("environment {\n"+section+"\n}");
const jenkinsVariable="$"+"{env.BUILD_NUMBER}";
const replaceWith=(value:string)=>({ru:"Заменить на "+value,en:"Replace with "+value});
const rows:[JenkinsCode,string,string,{ru:string;en:string}?][]=[
  ["ModelValidatorImpl.DuplicateAxisName",
    matrix(axes(axis("OS","'linux'")+"; "+axis("OS","'windows'"))),
    matrix(axes(axis("OS","'linux'")+"; "+axis("ARCH","'amd64'")))],
  ["ModelValidatorImpl.DuplicateAxisValue",
    matrix(axes(axis("OS","'linux', 'windows', 'linux'"))),matrix(defaultAxes),
    {ru:"Удалить повторное значение",en:"Remove repeated value"}],
  ["ModelValidatorImpl.InvalidIdentifierInEnv",
    matrix(axes(axis("CPU-ARCH","'amd64'"))),matrix(axes(axis("CPU_ARCH","'amd64'")))],
  ["ModelParser.ExpectedStringLiteralButGot",
    matrix(axes(axis("OS","['linux', 'windows']"))),matrix(defaultAxes)],
  ["ModelParser.MatrixExcludeAxisValuesOrNotValues",
    matrix(defaultAxes,"excludes { exclude { axis { name 'OS'; values 'linux'; notValues 'windows' } } }"),
    matrix(defaultAxes,"excludes { exclude { axis { name 'OS'; values 'linux' } } }")],
  ["ModelParser.NoArgForField",
    matrix(axes("axis { name(); values 'linux', 'windows' }")),matrix(defaultAxes)],
  ["ModelParser.TooManyArgsForField",
    matrix(axes("axis { name('OS', 'Platform'); values 'linux', 'windows' }")),matrix(defaultAxes)],
  ["ModelParser.ExpectedWhen",when("params.SCOPE == 'CI'"),
    when("expression { params.SCOPE == 'CI' }"),{ru:"Обернуть условие в expression",en:"Wrap condition in expression"}],
  ["ModelValidatorImpl.NestedWhenNoArgs",when("allOf(invalid: 'x') { branch 'main' }"),
    when("allOf { branch 'main' }"),{ru:"Убрать аргументы условия",en:"Remove condition arguments"}],
  ["ModelValidatorImpl.NestedWhenWithoutChildren",when("anyOf {}"),when("anyOf { branch 'main' }")],
  ["ModelValidatorImpl.NestedWhenWrongChildrenCount",when("not { branch 'main'; tag 'v1' }"),
    when("not { anyOf { branch 'main'; tag 'v1' } }")],
  ["ModelValidatorImpl.NoNestedWhenAllowed",when("branch('main') { expression { true } }"),when("branch('main')")],
  ["ModelValidatorImpl.InvalidUnnamedParameterType",when("branch 4"),when('branch "4"'),replaceWith('"4"')],
  ["ModelValidatorImpl.MissingRequiredStepParameter",
    when("environment name: 'MODE'"),when("environment name: 'MODE', value: 'ci'")],
  ["ModelValidatorImpl.InvalidStepParameter",when("environment name: 'MODE', valu: 'ci'"),
    when("environment name: 'MODE', value: 'ci'"),replaceWith("value")],
  ["ModelParser.InvalidInputField",withStage("input { message 'Deploy?'; banan 'x' }"),
    withStage("input { message 'Deploy?' }")],
  ["ModelParser.ExpectedBlockFor",pipeline("agent any","stages 'Build'"),valid],
  ["ModelParser.DuplicateEnvVar",environment("FOO = 'first'\nFOO = 'second'"),environment("FOO = 'second'")],
  ["ModelParser.InvalidEnvironmentOperation",environment("FOO = ('first' - 'a') + 'second'"),environment("FOO = 'first' + 'second'")],
  ["ModelParser.InvalidEnvironmentValue",environment("BUILD_LABEL = env.BUILD_NUMBER"),
    environment('BUILD_LABEL = "'+jenkinsVariable+'"'),{ru:"Оформить строковую подстановку",en:"Use string interpolation"}],
  ["ModelParser.InvalidEnvironmentConcatValue",environment("FOO = 'build-' + env.BUILD_NUMBER"),
    environment('FOO = "build-'+jenkinsVariable+'"')],
  ["ModelParser.BareDollarCurly",environment("BUILD_LABEL = "+jenkinsVariable),
    environment('BUILD_LABEL = "'+jenkinsVariable+'"'),{ru:"Заключить подстановку в кавычки",en:"Quote interpolation"}],
  ["ModelParser.RenamedNotifications",configured("notifications { always { echo 'done' } }"),
    configured("post { always { echo 'done' } }"),{ru:"Заменить notifications на post",en:"Replace notifications with post"}],
  ["ModelParser.CannotHaveBlocks",configured("options { buildDiscarder { echo 'days' } }"),
    configured("options { buildDiscarder(logRotator(numToKeepStr: '5')) }")],
  ["ModelValidatorImpl.MixedNamedAndUnnamedParameters",
    configured("parameters { booleanParam(defaultValue: true, 'flag') }"),
    configured("parameters { booleanParam(defaultValue: true, name: 'flag') }")],
  ["ModelParser.MethodCallWithClosure",configured("triggers { cron(foo { echo 'nightly' }) }"),
    configured("triggers { cron('@daily') }")],
  ["ModelParser.MapNotAllowed",configured("triggers { [$class: 'TimerTrigger', spec: '@daily'] }"),
    configured("triggers { cron('@daily') }")],
  ["ModelValidatorImpl.WrongNumberOfStepParameters",configured("triggers { cron() }"),
    configured("triggers { cron('@daily') }")],
  ["ModelValidatorImpl.InvalidParameterType",configured("parameters { booleanParam(defaultValue: true, name: 1234) }"),
    configured('parameters { booleanParam(defaultValue: true, name: "1234") }'),replaceWith('"1234"')],
  ["ModelParser.ExpectedBoolean",
    withSteps("parallel(first: { echo 'a' }, second: { echo 'b' }, failFast: 'false')"),
    withSteps("parallel(first: { echo 'a' }, second: { echo 'b' }, failFast: false)"),replaceWith("false")],
  ["ModelParser.ExpectedClosureOrFailFast",
    withSteps("parallel(first: { echo 'a' }, second: false)"),
    withSteps("parallel(first: { echo 'a' }, second: { echo 'b' })")],
  ["ModelValidatorImpl.BlockedStep",withSteps("stage 'Build'; echo 'ok'"),valid],
  ["ModelParser.PipelineBlockNotAtTop","timeout(time: 5) {\n"+valid+"}\n",valid],
  ["ModelParser.InvalidAgent",pipeline("agent custom",stages()),valid],
  ["ModelParser.NoArgForAgent",pipeline("agent()",stages()),valid],
  ["ModelValidatorImpl.NoAgentType",pipeline("agent {}",stages()),valid],
  ["ModelParser.OneAgentMax",pipeline("agent { label 'linux'; none }",stages()),pipeline("agent { label 'linux' }",stages())],
  ["ModelParser.ExpectedTool",configured("tools {\n maven\n}"),configured("tools { maven 'Maven-3' }")],
  ["ModelParser.BigIntegerValue",withSteps("timeout(time: 9223372036854775808) { echo 'hi' }"),
    withSteps("timeout(time: 60) { echo 'hi' }")],
];

export const jenkinsDirectiveCases=rows.map(([code,before,after,fix])=>({code,before,after,fix}));

