import { rejectedGenex } from "../shared/cmake-genex";
import type { CMakeCall } from "./cmake-literals";
import { nearName } from "./cmake-link-diagnostics";

const operators=("CONFIG BOOL IF AND OR NOT EQUAL STREQUAL IN_LIST LOWER_CASE UPPER_CASE JOIN LIST FILTER PATH PATH_EQUAL SHELL_PATH "+
  "VERSION_LESS VERSION_GREATER VERSION_EQUAL VERSION_LESS_EQUAL VERSION_GREATER_EQUAL PLATFORM_ID COMPILE_FEATURES "+
  "COMPILE_LANGUAGE COMPILE_LANG_AND_ID LINK_LANGUAGE LINK_LANG_AND_ID LINK_ONLY LINK_GROUP LINK_LIBRARY HOST_LINK DEVICE_LINK "+
  "BUILD_INTERFACE BUILD_LOCAL_INTERFACE INSTALL_INTERFACE INSTALL_PREFIX TARGET_NAME_IF_EXISTS TARGET_EXISTS TARGET_PROPERTY "+
  "TARGET_FILE TARGET_FILE_NAME TARGET_FILE_BASE_NAME TARGET_FILE_DIR TARGET_FILE_PREFIX TARGET_FILE_SUFFIX TARGET_OBJECTS "+
  "TARGET_LINKER_FILE TARGET_LINKER_FILE_NAME TARGET_LINKER_FILE_DIR TARGET_RUNTIME_DLLS TARGET_RUNTIME_DLL_DIRS "+
  "TARGET_SONAME_FILE TARGET_PDB_FILE TARGET_BUNDLE_DIR TARGET_POLICY GENEX_EVAL TARGET_GENEX_EVAL").split(" ");
const listOps="LENGTH GET SUBLIST FIND JOIN APPEND PREPEND INSERT POP_BACK POP_FRONT REMOVE_ITEM REMOVE_AT REMOVE_DUPLICATES FILTER TRANSFORM REVERSE SORT".split(" ");
const pathOps=("HAS_ROOT_NAME HAS_ROOT_DIRECTORY HAS_ROOT_PATH HAS_FILENAME HAS_EXTENSION HAS_STEM HAS_RELATIVE_PART HAS_PARENT_PATH "+
  "IS_ABSOLUTE IS_RELATIVE IS_PREFIX GET_ROOT_NAME GET_ROOT_DIRECTORY GET_ROOT_PATH GET_FILENAME GET_EXTENSION GET_STEM GET_RELATIVE_PART GET_PARENT_PATH "+
  "CMAKE_PATH NATIVE_PATH APPEND REMOVE_FILENAME REPLACE_FILENAME REMOVE_EXTENSION REPLACE_EXTENSION NORMAL_PATH RELATIVE_PATH ABSOLUTE_PATH").split(" ");
const sortValues:Record<string,string[]>={COMPARE:["STRING","FILE_BASENAME","NATURAL"],CASE:["SENSITIVE","INSENSITIVE"],ORDER:["ASCENDING","DESCENDING"]};

type Token={value:string;offset:number};
function boolLiteral(word:string) {
  if (/^(?:YES|ON|TRUE|Y)$/i.test(word)) return "1";
  if (/^(?:NO|OFF|FALSE|N)$/i.test(word)) return "0";
}

function correction(code:string,expression:NonNullable<ReturnType<typeof rejectedGenex>>,call:CMakeCall,declarations:CMakeCall[]) {
  const {head,args,reason}=expression;
  function nearby(token:Token|undefined,names:string[]) {
    if (!token?.value || names.includes(token.value)) return;
    const candidates=[...new Set(names)].filter(name=>nearName(token.value.toUpperCase(),name.toUpperCase()) ||
      token.value.toUpperCase()===name.toUpperCase());
    if (candidates.length===1) return {token,to:candidates[0]};
  }
  switch(code) {
    case "unknown-generator-expression": return nearby(head,operators);
    case "genex-conditional-head": return {token:head,to:boolLiteral(head.value)};
    case "genex-boolean": {
      const conditions=head.value==="IF" ? args.slice(0,1) : args;
      const invalid=conditions.filter(t=>boolLiteral(t.value)!==undefined);
      if (invalid.length===1) return {token:invalid[0],to:boolLiteral(invalid[0].value)};
      break;
    }
    case "genex-compile-in-link":
      if (["target_link_libraries","target_link_options","target_link_directories","link_libraries","add_link_options"].includes(call.command.value))
        return {token:head,to:head.value.replace(/^COMPILE_/,"LINK_")};
      break;
    case "genex-unknown-target": {
      const rejected=/^(?:No target|Target)\s+"([^"]+)"/i.exec(reason)?.[1];
      if (rejected!==args[0]?.value || !rejected || args.length===1 && head.value==="TARGET_PROPERTY") break;
      const eligible=declarations.filter(d=>!head.value.startsWith("TARGET_FILE") ||
        d.command.value==="add_executable" || d.command.value==="add_library" && !["OBJECT","INTERFACE"].includes(d.args[1]?.value));
      return nearby(args[0],eligible.map(d=>d.args[0].value));
    }
    case "genex-list-operation": return nearby(args[0],listOps);
    case "genex-path-operation": return nearby(args[0],pathOps);
    case "genex-path-stem": return nearby(args[1],["LAST_ONLY"]);
    case "genex-path-normalize": return nearby(args[1],["NORMALIZE"]);
    case "genex-filter-mode": return nearby(args[head.value==="LIST"?2:1],["INCLUDE","EXCLUDE"]);
    case "genex-transform-action": return nearby(args[2],["APPEND","PREPEND","TOLOWER","TOUPPER","STRIP","GENEX_STRIP","REPLACE"]);
    case "genex-transform-selector": {
      const arity:Record<string,number>={TOLOWER:0,TOUPPER:0,STRIP:0,GENEX_STRIP:0,APPEND:1,PREPEND:1,REPLACE:2};
      if (Object.hasOwn(arity,args[2]?.value)) return nearby(args[3+arity[args[2].value]],["AT","FOR","REGEX"]);
      break;
    }
    case "genex-sort-key":
    case "genex-sort-comparison":
    case "genex-sort-case":
    case "genex-sort-order": {
      const reported=/"([^"]+)"/.exec(reason)?.[1];
      const rejected=args.slice(2).filter(arg=>code==="genex-sort-key" ? arg.value===reported : arg.value.split(":")[1]===reported);
      if (rejected.length!==1) break;
      const {offset,value}=rejected[0], [key,option]=value.split(":");
      if (!option || value!==key+":"+option) break;
      if (code==="genex-sort-key") return nearby({value:key,offset},Object.keys(sortValues));
      if (Object.hasOwn(sortValues,key)) return nearby({value:option,offset:offset+key.length+1},sortValues[key]);
    }
  }
}

export function genexLocation(code:string,message:string,call:CMakeCall,declarations:CMakeCall[]) {
  const expression=rejectedGenex(message);
  if (!expression || /[\r\n]/.test(expression.text)) return;
  const offsets:number[]=[];
  for(const arg of call.args) {
    if (!arg.expression) continue;
    for(let at=arg.expression.indexOf(expression.text);at>=0;at=arg.expression.indexOf(expression.text,at+expression.text.length))
      offsets.push(arg.offset+at);
  }
  if (offsets.length!==1) return;
  const edit=correction(code,expression,call,declarations);
  const token=edit?.token ?? expression.head;
  return {token:{value:token.value,offset:offsets[0]+token.offset},to:edit?.to};
}
