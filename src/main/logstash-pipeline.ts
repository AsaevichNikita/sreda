type Kind = "name" | "number" | "string" | "regex" | "open-string" | "open-regex" | "symbol" | "end";
export type LogstashToken = {kind:Kind; text:string; start:number; end:number};
export type LogstashRepair = {start:number; end:number; text:string; ru:string; en:string};
export type LogstashIssue = {code:string; start:number; end:number; fix?:LogstashRepair};
export type LogstashSection = "input" | "filter" | "output";
export type LogstashValue =
  | {kind:"word"|"string"|"number"; token:LogstashToken; value:string|number}
  | {kind:"array"; token:LogstashToken; items:LogstashValue[]}
  | {kind:"hash"; token:LogstashToken; settings:LogstashSetting[]}
  | {kind:"plugin"; token:LogstashToken; plugin:LogstashPlugin};
export type LogstashSetting = {key:string; token:LogstashToken; value:LogstashValue};
export type LogstashPlugin = {section:LogstashSection|"codec"; name:string; token:LogstashToken; settings:LogstashSetting[]};

const sections=new Set<string>(["input","filter","output"]);
const logical=new Set(["and","or","xor","nand"]);
const comparison=new Set(["==","!=","<=",">=","<",">"]);
const keyPattern=/^[a-zA-Z0-9_-]+$/;
const wordPattern=/^[a-zA-Z_][a-zA-Z0-9_]+$/;
const symbols=/^(?:=>|->|===|!==|==|!=|<=|>=|=~|!~|&&|\|\||.)/s;
const sectionAliases:Record<string,string>={inputs:"input",filters:"filter",outputs:"output",ouput:"output",intput:"input",fitler:"filter"};
const logicalAliases:Record<string,string>={"&&":"and","||":"or"};
const comparisonAliases:Record<string,string>={"=":"==","===":"==","!==":"!="};
const arrowAliases=new Set(["=",":","->","=="]);
export function replaceLogstash(start:number,end:number,text:string,ru="Заменить на "+text,en="Replace with "+text):LogstashRepair {
  return {start,end,text,ru,en};
}

export function tokenAt(source:string,from:number):LogstashToken {
  let start=from;
  while(start<source.length) {
    const code=source.charCodeAt(start);
    if(code===32||code===9||code===13||code===10){start++;continue;}
    if(code===35){
      const lineEnd=source.indexOf("\n",start);
      start=lineEnd<0?source.length:lineEnd+1;
      continue;
    }
    break;
  }
  if(start>=source.length)return {kind:"end",text:"",start,end:start};
  const quote=source[start];
  if(quote==='"'||quote==="'"||quote==="/"){
    let end=start+1;
    while(end<source.length){
      if(source[end]==="\\"&&source[end+1]===quote){end+=2;continue;}
      if(source[end++]===quote)
        return {kind:quote==="/"?"regex":"string",text:source.slice(start,end),start,end};
    }
    return {kind:quote==="/"?"open-regex":"open-string",text:source.slice(start,end),start,end};
  }
  const number=numberAt(source,start);
  const name=nameAt(source,start);
  let kind:Kind,text:string;
  if(number && (!name||number.length>=name.length)){kind="number";text=number;}
  else if(name){kind="name";text=name;}
  else {kind="symbol";text=symbols.exec(source.slice(start,start+3))![0];}
  return {kind,text,start,end:start+text.length};
}
const digits=/-?[0-9]+(?:\.[0-9]*)?/y;
const names=/[a-zA-Z0-9_-]+/y;
function numberAt(source:string,start:number){digits.lastIndex=start;return digits.exec(source)?.[0];}
function nameAt(source:string,start:number){names.lastIndex=start;return names.exec(source)?.[0];}
const nameValue=(token:LogstashToken)=>token.kind==="string"?token.text.slice(1,-1):token.text;
const isKey=(token:LogstashToken)=>token.kind==="string"||
  (token.kind==="name"||token.kind==="number")&&keyPattern.test(token.text);

class SyntaxIssue extends Error {
  constructor(readonly issue:LogstashIssue){super(issue.code);}
}
class DepthLimit extends Error {}

class PipelineParser {
  private current:LogstashToken;
  private depth=0;
  readonly plugins:LogstashPlugin[]=[];
  constructor(private readonly source:string){this.current=tokenAt(source,0);}
  private get text(){return this.current.text;}
  private get end(){return this.current.kind==="end";}
  private look(){return tokenAt(this.source,this.current.end);}
  private jump(offset:number){this.current=tokenAt(this.source,offset);}
  private take(){
    const token=this.current;
    this.jump(token.end);
    return token;
  }
  private accept(text:string){return this.text===text?this.take():undefined;}
  private fail(code:string,at=this.current,fix?:LogstashRepair):never {
    if(at.kind==="open-string"||at.kind==="open-regex"){
      code=at.kind==="open-string"?"string-close":"regex-close";
      at={...at,end:at.start+1};
      fix=undefined;
    }
    throw new SyntaxIssue({code,start:at.start,end:at.end,fix});
  }
  private expect(text:string,code:string){return this.accept(text)??this.fail(code);}
  private nested<T>(operation:()=>T):T {
    if(++this.depth>128)throw new DepthLimit();
    const result=operation();
    this.depth--;
    return result;
  }
  private delimiter(code:string){
    if(this.accept("{"))return;
    const token=this.current;
    const fix=token.text===":"&&this.look().text==="{"?
      replaceLogstash(token.start,token.end,"","Убрать двоеточие","Remove colon"):undefined;
    this.fail(code,token,fix);
  }
  run() {
    while(!this.end) {
      const token=this.current;
      if(!sections.has(token.text)){
        const corrected=Object.hasOwn(sectionAliases,token.text)?sectionAliases[token.text]:undefined;
        this.fail("section",token,corrected?replaceLogstash(token.start,token.end,corrected):undefined);
      }
      this.take();
      this.delimiter("section-open");
      this.body(token.text as LogstashSection,"section-close");
    }
  }
  private body(section:LogstashSection,closing:string) {
    this.nested(()=>{
      while(!this.accept("}")){
        if(this.end||this.text==="]"||this.text===")")this.fail(closing);
        if(this.text==="if"&&this.look().text!=="{")this.branch(section);
        else if(isKey(this.current))this.plugins.push(this.plugin(section));
        else this.fail("plugin-name");
      }
    });
  }
  private branch(section:LogstashSection){
    this.take();
    this.condition();
    this.delimiter("condition-open");
    this.body(section,"condition-close");
    while(this.accept("else")){
      const conditional=this.accept("if");
      if(conditional)this.condition();
      this.delimiter("condition-open");
      this.body(section,"condition-close");
      if(!conditional)break;
    }
  }
  private plugin(section:LogstashPlugin["section"]){
    const token=this.take();
    if(!this.accept("{")){
      const fix=this.text==="}"?replaceLogstash(token.end,token.end," {}","Добавить блок настроек","Add settings block"):undefined;
      this.fail("plugin-open",this.current,fix);
    }
    const settings=this.settings(section);
    return {section,name:nameValue(token),token,settings};
  }
  private settings(section:LogstashPlugin["section"]|undefined){
    return this.nested(()=>{
      const settings:LogstashSetting[]=[];
      while(!this.accept("}")){
        if(this.end||this.text==="]"||this.text===")")this.fail(section?"plugin-close":"hash-close");
        if(!section&&this.text===","){
          const token=this.current;
          this.fail("hash-comma",token,replaceLogstash(token.start,token.end,"","Убрать запятую","Remove comma"));
        }
        if(!(section?isKey(this.current):this.current.kind==="string"||
            this.current.kind==="number"||wordPattern.test(this.text)))this.fail(section?"setting-key":"hash-key");
        const token=this.take(),operator=this.current;
        if(!this.accept("=>")){
          const fix=arrowAliases.has(operator.text)?replaceLogstash(operator.start,operator.end,"=>"):undefined;
          this.fail(section?"setting-arrow":"hash-arrow",operator,fix);
        }
        const value=this.value();
        settings.push({key:nameValue(token),token,value});
        if(section&&this.text!=="}"&&!this.end&&isKey(this.current)&&
           !/[ \t\r\n]/.test(this.source[this.current.start-1]??""))
          this.fail("setting-space",this.current,replaceLogstash(this.current.start,this.current.start," ",
            "Вставить пробел","Insert a space"));
      }
      return settings;
    });
  }
  private value():LogstashValue {
    const token=this.current;
    if(isKey(token)&&this.look().text==="{")return {token,kind:"plugin",plugin:this.plugin("codec")};
    if(this.accept("["))return {token,kind:"array",items:this.list("]",false,()=>this.value())};
    if(this.accept("{"))return {token,kind:"hash",settings:this.settings(undefined)};
    if(token.kind==="string"){this.take();return {token,kind:"string",value:nameValue(token)};}
    if(token.kind==="number"){this.take();return {token,kind:"number",value:Number(token.text)};}
    if(token.kind==="name"&&wordPattern.test(token.text)){this.take();return {token,kind:"word",value:token.text};}
    if(token.kind==="name"&&/^[A-Za-z_][A-Za-z0-9_-]*$/.test(token.text)){
      const fix=replaceLogstash(token.start,token.end,'"'+token.text+'"',"Заключить значение в кавычки","Quote the value");
      this.fail("value-quote",token,fix);
    }
    this.fail("setting-value");
  }
  private list<T>(close:string,method:boolean,item:()=>T):T[]{
    return this.nested(()=>{
      const result:T[]=[];
      if(this.accept(close))return result;
      for(;;){
        if(this.end)this.fail(method?"method-close":"array-close");
        result.push(item());
        if(this.accept(close))return result;
        if(this.end||this.text==="}"||(method?["]","{"].includes(this.text):this.text===")"))
          this.fail(method?"method-close":"array-close");
        const comma=this.accept(",");
        if(!comma){
          const token=this.current;
          this.fail(method?"method-comma":"array-comma",token,replaceLogstash(token.start,token.start,", ",
            "Вставить запятую","Insert comma"));
        }
        if(this.text===close)
          this.fail(method?"method-trailing-comma":"array-trailing-comma",comma,
            replaceLogstash(comma.start,comma.end,"","Убрать лишнюю запятую","Remove trailing comma"));
      }
    });
  }
  private selector(){
    let count=0,start=this.current.start;
    while(this.source[start]==="["){
      let end=start+1;
      while(end<this.source.length&&!/[\][,]/.test(this.source[end]))end++;
      if(this.source[end]!=="]"||end===start+1)break;
      start=end+1;
      count++;
    }
    if(count)this.jump(start);
    return count;
  }
  private rvalue(){
    if(this.current.kind==="string"||this.current.kind==="number"||this.current.kind==="regex"){this.take();return;}
    if(this.text==="["){
      if(this.selector())return;
      this.take();
      this.list("]",false,()=>this.value());
      return;
    }
    if(wordPattern.test(this.text)&&this.look().text==="("){
      this.take();
      this.take();
      this.list(")",true,()=>this.rvalue());
      return;
    }
    this.fail("condition-value");
  }
  private grouped(){
    this.nested(()=>{
      this.condition();
      this.expect(")","condition-paren");
    });
  }
  private expression(){
    if(this.accept("(")){this.grouped();return;}
    if(this.text==="not"&&["[","("].includes(this.look().text)){
      const token=this.current;
      this.fail("condition-not",token,replaceLogstash(token.start,token.end,"!"));
    }
    if(this.accept("!")){
      if(this.accept("(")){this.grouped();return;}
      if(this.text==="["&&this.selector())return;
      this.fail("negation-target");
    }
    this.rvalue();
    if(this.accept("in")){this.rvalue();return;}
    if(this.accept("not")){
      this.expect("in","membership");
      this.rvalue();
      return;
    }
    if(this.text==="=~"||this.text==="!~"){
      this.take();
      if(this.current.kind!=="string"&&this.current.kind!=="regex")this.fail("regex-operand");
      this.take();
      return;
    }
    if(comparison.has(this.text)){this.take();this.rvalue();return;}
    if(Object.hasOwn(comparisonAliases,this.text)){
      const token=this.current;
      this.fail("comparison-operator",token,replaceLogstash(token.start,token.end,comparisonAliases[token.text]));
    }
  }
  private condition(){
    this.expression();
    while(logical.has(this.text)){this.take();this.expression();}
    if(Object.hasOwn(logicalAliases,this.text)){
      const token=this.current;
      this.fail("logical-operator",token,replaceLogstash(token.start,token.end,logicalAliases[token.text]));
    }
  }
}

export function parseLogstashPipeline(source:string){
  if(source.length>1024*1024)return {plugins:[] as LogstashPlugin[]};
  const parser=new PipelineParser(source);
  try{
    parser.run();
    return {plugins:parser.plugins};
  }catch(error){
    if(error instanceof SyntaxIssue)return {plugins:[] as LogstashPlugin[],issue:error.issue};
    if(error instanceof DepthLimit)return {plugins:[] as LogstashPlugin[]};
    throw error;
  }
}
