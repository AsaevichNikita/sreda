import type {Node} from "web-tree-sitter";
import type {JenkinsCode} from "../shared/jenkins-rules";
import {nearest} from "./yaml-enum-actions";

type Position={line:number;character:number};
type Range={start:Position;end:Position};
export type Fix={ru:string;en:string;edits:{range:Range;newText:string}[]};
export type Call={name:string;token:Node;node:Node;body:Node|null};
type Report=(code:JenkinsCode,node:Node,message:string,fix?:Fix)=>void;

const position=(p:{row:number;column:number})=>({line:p.row,character:p.column});
export const span=(node:Node):Range=>({start:position(node.startPosition),end:position(node.endPosition)});
export const statements=(node:Node)=>node.namedChildren.filter(
  (item):item is Node=>!!item&&!["line_comment","block_comment","shebang"].includes(item.type),
);
const expression=(node:Node)=>node.type==="expression_statement"?node.firstNamedChild:node;
const argumentsOf=(node:Node)=>node.childForFieldName("arguments")??node.childForFieldName("args");
const args=(call:Call)=>{const list=argumentsOf(call.node);return list?statements(list):[];};

export function call(statement:Node):Call|undefined {
  const node=expression(statement);
  if(!node || node.childForFieldName("object"))return;
  // Groovy can also parse an unparenthesized "agent any" as a declaration.
  const token=node.type==="method_invocation"||node.type==="juxt_function_call"?node.childForFieldName("name"):
    node.type==="local_variable_declaration"?node.childForFieldName("type"):null;
  if(!token||!/^[a-zA-Z_][\w]*$/.test(token.text))return;
  return {name:token.text,token,node,body:node.childForFieldName("body")};
}

const stringKind=(node:Node|null|undefined)=>!!node && ["character_literal","string_literal"].includes(node.type);
const interpolated=(node:Node)=>node.text.startsWith('"') && /(?<!\\)\$(?:\{|[a-zA-Z_])/.test(node.text);
function literal(node:Node|null|undefined) {
  if(!node || !stringKind(node) || interpolated(node))return;
  return /^(?:'([^'\\\n]*)'|"([^"\\\n]*)")$/.exec(node.text)?.slice(1).find(item=>item!==undefined);
}
const bool=(node:Node)=>["true","false"].includes(node.text) &&
  (node.type==="boolean_literal"||node.type==="true"||node.type==="false");
const valueOf=(pair:Node)=>pair.childForFieldName("value");
const keyOf=(pair:Node)=>{
  const key=pair.childForFieldName("key");
  return key?.type==="identifier"?key.text:literal(key);
};
const integer=(node:Node)=>/^(?:decimal|hex|octal|binary)_integer_literal$/.test(node.type);
const replace=(node:Node,newText:string,ru="Заменить на "+newText,en="Replace with "+newText):Fix=>
  ({ru,en,edits:[{range:span(node),newText}]});
const remove=(node:Node,ru:string,en:string)=>replace(node,"",ru,en);
const bodyRequired=new Set("stages parallel matrix axes axis excludes exclude steps when environment post tools options parameters triggers libraries input".split(" "));
const names=(children:Call[],key:string)=>children.filter(child=>child.name===key);
const identifier=/^[A-Za-z_][A-Za-z_0-9]*$/;

function matrixGroup(children:Call[],report:Report) {
  const used=new Set<string>();
  for(const axis of names(children,"axis")){
    const name=axis.body&&statements(axis.body).map(call).find(child=>child?.name==="name");
    const key=name?args(name)[0]:undefined,value=literal(key);
    if(value===undefined||!identifier.test(value)||!key)continue;
    if(used.has(value))report("ModelValidatorImpl.DuplicateAxisName",key,"Repeated matrix axis "+value);
    used.add(value);
  }
}

function matrixAxis(children:Call[],excluded:boolean,report:Report) {
  const name=names(children,"name")[0];
  if(name){
    const values=args(name);
    if(!values.length)report("ModelParser.NoArgForField",name.token,"The matrix axis name needs an argument");
    else if(values.length>1)report("ModelParser.TooManyArgsForField",name.token,"The matrix axis name takes one argument");
    else {
      const key=values[0],text=literal(key);
      if(!stringKind(key)||interpolated(key))
        report("ModelParser.ExpectedStringLiteralButGot",key,"The axis name must be a literal string");
      else if(text!==undefined&&!identifier.test(text))
        report("ModelValidatorImpl.InvalidIdentifierInEnv",key,"Invalid matrix axis name "+text);
    }
  }
  if(excluded && names(children,"values").length && names(children,"notValues").length)
    report("ModelParser.MatrixExcludeAxisValuesOrNotValues",names(children,"notValues")[0].token,
      "An excluded axis accepts values or notValues");
  for(const entry of children.filter(child=>child.name==="values"||excluded&&child.name==="notValues")){
    const seen=new Set<string>(),values=args(entry);
    for(let index=0;index<values.length;index++){
      const node=values[index],text=literal(node);
      if(!stringKind(node)||interpolated(node)){
        report("ModelParser.ExpectedStringLiteralButGot",node,"Matrix axis values must be literal strings");
        continue;
      }
      if(text===undefined)continue;
      if(seen.has(text)){
        const previous=values[index-1];
        const gap=node.parent?.text.slice(previous.endIndex-node.parent.startIndex,node.startIndex-node.parent.startIndex);
        const fix=/^,\s*$/.test(gap??"")?{
          ru:"Удалить повторное значение",en:"Remove repeated value",
          edits:[{range:{start:span(previous).end,end:span(node).end},newText:""}],
        }:undefined;
        report("ModelValidatorImpl.DuplicateAxisValue",node,"Repeated matrix value "+text,fix);
      }
      seen.add(text);
    }
  }
}

const nestedConditions=new Set(["allOf","anyOf","not"]);
const flags=new Set(["beforeAgent","beforeInput","beforeOptions"]);
const conditions:Record<string,{keys:readonly string[];required?:readonly string[];positional?:boolean}>={
  branch:{keys:["pattern","comparator"],positional:true},
  environment:{keys:["name","value"],required:["name","value"]},
  equals:{keys:["expected","actual"],required:["expected","actual"]},
  tag:{keys:["pattern","comparator"],positional:true},
  changelog:{keys:["pattern"],positional:true},
  changeset:{keys:["pattern","comparator","caseSensitive"],positional:true},
  changeRequest:{keys:["id","target","branch","fork","url","title","author","authorDisplayName","authorEmail","comparator"]},
  triggeredBy:{keys:["cause","detail"],positional:true},
  buildingTag:{keys:[]},
};
function conditionBlock(nodes:Node[],report:Report,top:boolean) {
  for(const statement of nodes){
    const child=call(statement),value=expression(statement);
    if(!child){
      if(!value||value.hasError)continue;
      const fix=["binary_expression","unary_expression","field_access"].includes(value.type)?
        replace(value,"expression { "+value.text+" }","Обернуть условие в expression","Wrap condition in expression"):undefined;
      report("ModelParser.ExpectedWhen",value,"Expected a Declarative when condition",fix);
      continue;
    }
    const values=args(child);
    if(top&&flags.has(child.name)){
      if(values.length===1&&!bool(values[0])){
        const text=literal(values[0]);
        report("ModelParser.ExpectedBoolean",values[0],child.name+" requires a boolean",
          text==="true"||text==="false"?replace(values[0],text):undefined);
      }
      continue;
    }
    if(nestedConditions.has(child.name)){
      const body=child.body?statements(child.body):[];
      if(values.length){
        const list=argumentsOf(child.node);
        const fix=list&&list.text.startsWith("(")&&!/[\/][/*]/.test(list.text)&&child.body?
          remove(list,"Убрать аргументы условия","Remove condition arguments"):undefined;
        report("ModelValidatorImpl.NestedWhenNoArgs",child.token,child.name+" accepts conditions in its body",fix);
      }
      if(!body.length)report("ModelValidatorImpl.NestedWhenWithoutChildren",child.token,child.name+" has no conditions");
      else if(child.name==="not"&&body.length!==1)
        report("ModelValidatorImpl.NestedWhenWrongChildrenCount",child.token,"not requires one condition");
      if(body.length)conditionBlock(body,report,false);
      continue;
    }
    if(!Object.hasOwn(conditions,child.name))continue;
    const spec=conditions[child.name];
    if(child.body)report("ModelValidatorImpl.NoNestedWhenAllowed",child.token,child.name+" cannot contain conditions");
    if(values.length===1&&spec.positional&&integer(values[0]))
      report("ModelValidatorImpl.InvalidUnnamedParameterType",values[0],child.name+" expects a string argument",
        replace(values[0],JSON.stringify(values[0].text)));
    if(values.some(arg=>arg.type!=="map_item"))continue;
    const declared=new Set(values.map(keyOf));
    for(const arg of values){
      const name=keyOf(arg),key=arg.childForFieldName("key");
      if(!name||!key||spec.keys.includes(name))continue;
      const preferred=nearest(name,spec.keys.filter(option=>!declared.has(option)));
      report("ModelValidatorImpl.InvalidStepParameter",key,"Unknown "+child.name+" argument "+name,
        preferred?replace(key,preferred):undefined);
    }
    for(const name of spec.required??[])
      if(!declared.has(name))report("ModelValidatorImpl.MissingRequiredStepParameter",child.token,"Required argument "+name+" is missing");
  }
}

function environment(nodes:Node[],report:Report) {
  const used=new Set<string>();
  function operation(node:Node):Node|undefined{
    if(node.type==="parenthesized_expression"&&node.firstNamedChild)return operation(node.firstNamedChild);
    if(node.type!=="binary_expression")return;
    const left=node.childForFieldName("left"),right=node.childForFieldName("right");
    if(!left||!right)return;
    return node.children.some(child=>child?.type==="+")?operation(left)??operation(right):node;
  }
  function concat(node:Node){
    if(node.type!=="binary_expression")return;
    for(const side of ["left","right"]){
      const operand=node.childForFieldName(side);
      if(!operand)continue;
      if(side==="left"&&operand.type==="binary_expression")concat(operand);
      else if(["field_access","method_invocation","identifier","list_literal","map_literal"].includes(operand.type))
        report("ModelParser.InvalidEnvironmentConcatValue",operand,"This operand cannot be concatenated directly in environment");
    }
  }
  for(const statement of nodes){
    const assignment=expression(statement);
    if(assignment?.type!=="assignment_expression")continue;
    const key=assignment.childForFieldName("left"),value=assignment.childForFieldName("right");
    if(!key||!value)continue;
    if(key.type==="identifier"){
      if(used.has(key.text))report("ModelParser.DuplicateEnvVar",key,"Repeated environment variable "+key.text);
      used.add(key.text);
    }
    const bad=operation(value);
    if(bad)report("ModelParser.InvalidEnvironmentOperation",bad,"Only + joins strings in environment");
    else if(value.type==="binary_expression")concat(value);
    else if(value.type==="field_access"||value.type==="identifier"||value.type==="map_literal"||value.type==="list_literal"){
      const fix=/^(?:env|params)\.[A-Za-z_]\w*$/.test(value.text)?
        replace(value,'"$'+"{"+value.text+'}"',"Оформить строковую подстановку","Use string interpolation"):undefined;
      report("ModelParser.InvalidEnvironmentValue",value,"Unsupported environment value",fix);
    }
    bareInterpolation(value,report);
  }
}

function bareInterpolation(node:Node,report:Report) {
  if(node.type!=="method_invocation"||!node.text.startsWith("\${")||!node.text.endsWith("}"))return;
  const fix=!/["\\\r\n]/.test(node.text)?replace(node,'"'+node.text+'"',"Заключить подстановку в кавычки","Quote interpolation"):undefined;
  report("ModelParser.BareDollarCurly",node,"Put interpolation inside a string",fix);
}

const blockedSteps=new Set(["stage","properties","parallel"]);
function pipelineSteps(nodes:Node[],children:Call[],report:Report) {
  for(const child of children){
    const values=args(child);
    if(child.name==="parallel"&&nodes.length===1&&values.every(arg=>arg.type==="map_item")){
      for(const item of values){
        const key=keyOf(item),value=valueOf(item);
        if(!key||!value)continue;
        if(key==="failFast"){
          const text=literal(value);
          if(!bool(value))report("ModelParser.ExpectedBoolean",value,"failFast requires a boolean",
            text==="true"||text==="false"?replace(value,text):undefined);
        }else if(value.type!=="closure")
          report("ModelParser.ExpectedClosureOrFailFast",value,"Parallel branch "+key+" requires a command block");
      }
      continue;
    }
    if(blockedSteps.has(child.name))
      report("ModelValidatorImpl.BlockedStep",child.token,child.name+" is not a step in this Declarative block");
    if(child.name==="script")continue;
    for(const arg of values){
      const value=arg.type==="map_item"?valueOf(arg):arg;
      if(!value)continue;
      if(integer(value)&&/^\d[\d_]*$/.test(value.text)&&BigInt(value.text.replaceAll("_",""))>9223372036854775807n)
        report("ModelParser.BigIntegerValue",value,"Integer exceeds the signed 64-bit range");
      bareInterpolation(value,report);
    }
  }
}

function optionCalls(nodes:Node[],children:Call[],report:Report) {
  for(const statement of nodes){
    const value=expression(statement);
    if(value?.type==="map_literal")report("ModelParser.MapNotAllowed",value,"Use a directive call instead of a map");
  }
  for(const child of children){
    const values=args(child);
    if(child.body)report("ModelParser.CannotHaveBlocks",child.token,"This directive does not take a block");
    if(values.some(value=>value.type==="map_item")&&values.some(value=>value.type!=="map_item"))
      report("ModelValidatorImpl.MixedNamedAndUnnamedParameters",child.token,"Do not mix named and positional arguments");
    if(child.name==="properties")report("ModelValidatorImpl.BlockedStep",child.token,"Use Declarative pipeline directives to set job properties");
    if(child.name==="cron"&&!values.length)report("ModelValidatorImpl.WrongNumberOfStepParameters",child.token,"cron requires a schedule");
    for(const arg of values){
      const value=arg.type==="map_item"?valueOf(arg):arg;
      if(value?.type==="method_invocation"&&value.childForFieldName("body"))
        report("ModelParser.MethodCallWithClosure",value,"A directive argument cannot contain a command block");
    }
    if(!["booleanParam","string","text","password","choice"].includes(child.name))continue;
    for(const arg of values){
      const key=keyOf(arg),value=valueOf(arg);
      if(key==="name"&&value&&integer(value))
        report("ModelValidatorImpl.InvalidParameterType",value,"A build parameter name must be a string",replace(value,JSON.stringify(value.text)));
    }
  }
}

export function inspectDirective(
  section:Call,parent:string|undefined,nodes:Node[],children:Call[],report:Report,
) {
  const {name,body}=section;
  if(!body){
    if(bodyRequired.has(name))report("ModelParser.ExpectedBlockFor",section.token,"Expected a block for "+name);
    if(name==="agent"){
      const values=args(section),arg=values[0]??
        section.node.childForFieldName("declarator")?.childForFieldName("name");
      if(!arg)report("ModelParser.NoArgForAgent",section.token,"The agent directive needs an argument");
      else if(values.length>1||!["any","none"].includes(literal(arg)??arg.text))
        report("ModelParser.InvalidAgent",arg??section.token,"Unknown short agent form");
    }
    return;
  }
  if(name==="axes"||name==="exclude")matrixGroup(children,report);
  if(name==="axis")matrixAxis(children,parent==="exclude",report);
  if(name==="when")conditionBlock(nodes,report,true);
  if(name==="environment")environment(nodes,report);
  if(name==="steps")pipelineSteps(nodes,children,report);
  if(name==="options"||name==="parameters"||name==="triggers")optionCalls(nodes,children,report);
  if(name==="agent"){
    if(!nodes.length)report("ModelValidatorImpl.NoAgentType",section.token,"The agent block has no type");
    if(nodes.length>1)report("ModelParser.OneAgentMax",section.token,"Select one agent type");
  }
  if(name==="tools")for(const node of nodes){
    const value=expression(node),tool=call(node);
    const bare=value?.type==="identifier"?value:!tool&&value?.type==="local_variable_declaration"?
      value.childForFieldName("declarator")?.childForFieldName("name"):undefined;
    if(bare||tool&&!args(tool).length)
      report("ModelParser.ExpectedTool",bare??tool!.token,"Expected an installation name for this tool");
  }
  if(name==="input")for(const child of children){
    if(!["message","id","ok","parameters","submitter","submitterParameter"].includes(child.name))
      report("ModelParser.InvalidInputField",child.token,"Unknown input field "+child.name);
  }
  if(name==="pipeline")for(const child of children){
    if(child.name==="notifications"){
      const fix=child.body&&!children.some(other=>other.name==="post")?
        replace(child.token,"post","Заменить notifications на post","Replace notifications with post"):undefined;
      report("ModelParser.RenamedNotifications",child.token,"The notifications directive was renamed to post",fix);
    }
  }
}
