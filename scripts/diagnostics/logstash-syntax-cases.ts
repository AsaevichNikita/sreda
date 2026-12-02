const input="input { stdin {} }\n";
const print="output { stdout {} }\n";
const setting=(entry:string)=>"input { stdin { "+entry+" } }\n"+print;
const filter=(settings:string)=>input+"filter { mutate { "+settings+" } }\n"+print;
const condition=(test:string)=>input+"filter { if "+test+" { mutate {} } }\n"+print;
const action=(ru:string,en:string)=>({ru,en});
const replace=(value:string)=>action("Заменить на "+value,"Replace with "+value);
const removeColon=action("Убрать двоеточие","Remove colon");
const addComma=action("Вставить запятую","Insert comma");
const dropComma=action("Убрать лишнюю запятую","Remove trailing comma");
const rows:[string,string,string,{ru:string;en:string}?][]=[
  ["section","outputs { stdout {} }\n",print,replace("output")],
  ["section-open","input : { stdin {} }\n","input  { stdin {} }\n",removeColon],
  ["section-close","input { stdin {} \n",input],
  ["plugin-name","input { => }\n",input],
  ["plugin-open","input { stdin }\n","input { stdin {} }\n",action("Добавить блок настроек","Add settings block")],
  ["plugin-close","input { stdin { id => 'console'\n",setting("id => 'console'")],
  ["setting-key",setting("=> 'console'"),setting("id => 'console'")],
  ["setting-arrow",setting("id : 'console' # Keep this comment\n"),setting("id => 'console' # Keep this comment\n"),replace("=>")],
  ["setting-value",setting("id => "),setting("id => 'console'")],
  ["setting-space",setting("id => 'console'codec => plain"),setting("id => 'console' codec => plain"),
    action("Вставить пробел","Insert a space")],
  ["string-close","input { stdin { id => 'console } }\n",setting("id => 'console'")],
  ["regex-close",condition("[message] =~ /error"),condition("[message] =~ /error/")],
  ["value-quote",setting("id => app-in"),setting('id => "app-in"'),action("Заключить значение в кавычки","Quote the value")],
  ["array-close",filter("add_tag => ['parsed'"),filter("add_tag => ['parsed']")],
  ["array-comma",filter("add_tag => ['parsed' 'valid']"),filter("add_tag => ['parsed' , 'valid']"),addComma],
  ["array-trailing-comma",filter("add_tag => ['parsed', # Retain this comment\n]"),
    filter("add_tag => ['parsed' # Retain this comment\n]"),dropComma],
  ["hash-close",filter("add_field => [ { 'message' => 'ok' ]"),filter("add_field => { 'message' => 'ok' }")],
  ["hash-key",filter("add_field => { -field => 'ok' }"),filter("add_field => { '-field' => 'ok' }")],
  ["hash-arrow",filter("add_field => { 'message' = 'ok' }"),filter("add_field => { 'message' => 'ok' }"),replace("=>")],
  ["hash-comma",filter("add_field => { 'a' => 'first', 'b' => 'second' }"),
    filter("add_field => { 'a' => 'first' 'b' => 'second' }"),action("Убрать запятую","Remove comma")],
  ["condition-open",input+"filter { if [message] : { mutate {} } }\n"+print,
    input+"filter { if [message]  { mutate {} } }\n"+print,removeColon],
  ["condition-close",input+"filter { if [message] { mutate {}\n",condition("[message]")],
  ["condition-value",condition("[message] == true"),condition("[message] == 'true'")],
  ["condition-paren",condition("([message] and [@metadata][test]"),condition("([message] and [@metadata][test])")],
  ["condition-not",condition("not [message]"),condition("! [message]"),replace("!")],
  ["negation-target",condition("! 'message'"),condition("! [message]")],
  ["membership",condition("[message] not ['ignore', 'skip']"),condition("[message] not in ['ignore', 'skip']")],
  ["regex-operand",condition("[message] =~ 42"),condition("[message] =~ /42/")],
  ["comparison-operator",condition("[status] = 200"),condition("[status] == 200"),replace("==")],
  ["logical-operator",condition("[message] && [@metadata][test]"),condition("[message] and [@metadata][test]"),replace("and")],
  ["method-close",condition("function([message]"),condition("function([message])")],
  ["method-comma",condition("function([message] 'value')"),condition("function([message] , 'value')"),addComma],
  ["method-trailing-comma",condition("function([message],)"),condition("function([message])"),dropComma],
];
export const logstashSyntaxCases=rows.map(([code,before,after,fix])=>({code,before,after,fix}));
