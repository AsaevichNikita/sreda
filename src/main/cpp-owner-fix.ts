import type { ClangIssue } from "./cpp-class-fix";
import { factoryInScope } from "../shared/cpp-owner-scope";

export function cppOwnerFix(uri:string, lines:string[], issue:ClangIssue) {
  if (issue.source !== "clang") return;
  const {line,character} = issue.range.start, row = lines[line];
  if (!row || /^\s*#/.test(row) || /\\\s*$/.test(lines[line-1] ?? "")) return;
  const tail=row.slice(character), left=row.slice(0,character), message=issue.message;
  const receiver=/(?:^|[({;=!]|\breturn)\s*([A-Za-z_]\w*)$/.exec(left)?.[1];
  function change(start:number,end:number,newText:string,en:string,ru:string) {
    const range={start:{line,character:start},end:{line,character:end}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,
      sredaPreview:row.slice(0,start)+newText+row.slice(end),edit:{changes:{[uri]:[{range,newText}]}}};
  }
  if (issue.code==="ovl_deleted_special_init" && /copy constructor of '(?:std::)?unique_ptr</i.test(message)) {
    const declaration=/^(\s*)auto\s+(\w+)\s*=\s*([A-Za-z_]\w*)\s*;\s*$/.exec(row);
    if (declaration && tail.startsWith(declaration[2]) && factoryInScope(lines,line,declaration[3],"unique"))
      return change(declaration[1].length,declaration[1].length+4,"const auto&","Borrow the owner by const reference","Заимствовать владельца по константной ссылке");
  }
  if (issue.code==="typecheck_nonviable_condition") {
    const rhs=/^([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\s*;\s*$/.exec(tail);
    if (rhs) {
      const insert = character+tail.lastIndexOf(rhs[2],tail.lastIndexOf(";"))+rhs[2].length;
      const raw=/from '(?:std::)?(shared|unique)_ptr<([\w: ]+)>' to '([\w: ]+) \*'/i.exec(message);
      if (raw && (raw[2]===raw[3] || "const "+raw[2]===raw[3]) && /^\s*(?:const\s+)?[\w: ]+\*\s*$/.test(left) &&
          factoryInScope(lines,line,rhs[2],raw[1] as "shared"|"unique")===raw[2])
        return change(insert,insert,".get()","Borrow the stored pointer with get()","Заимствовать адрес объекта через get()");
      if (/from '(?:std::)?weak_ptr<([^']+)>' to '(?:std::)?shared_ptr<\1>'/i.test(message) && /^\s*std::shared_ptr<[^<>]+>\s+$/.test(left))
        return change(insert,insert,".lock()","Lock the weak pointer","Получить shared_ptr через lock()");
    }
    const mismatch=/from '(?:std::)?unique_ptr<([\w: ]+)\[\]>' to '(?:std::)?unique_ptr<\1>'/i.exec(message);
    const target=/^\s*std::unique_ptr<([\w: ]+)>\s+$/.exec(left);
    if (mismatch && target?.[1]===mismatch[1] && /^\w+\s*=\s*std::make_unique</.test(tail))
      return change(left.lastIndexOf(">"),left.lastIndexOf(">"),"[]","Keep array ownership in the destination","Сохранить тип массива у владельца");
  }
  if (issue.code==="typecheck_bool_condition" && /'(?:std::)?weak_ptr<[^']+>'/i.test(message) && /\bif\s*\(\s*auto\s+$/.test(left)) {
    const guard=/^\w+\s*=\s*([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (guard) {
      const insert=character+guard[0].lastIndexOf(guard[1])+guard[1].length;
      return change(insert,insert,".lock()","Lock the weak pointer for this scope","Удерживать объект через lock() внутри условия");
    }
  }
  if (issue.code==="typecheck_indirection_requires_pointer" && /'(?:std::)?unique_ptr<[^']+\[\]>/.test(message)) {
    const operand=/^\*\s*([A-Za-z_]\w*)\b(?![.\[(])/.exec(tail);
    if (operand && factoryInScope(lines,line,operand[1],"unique",true))
      return change(character,character+operand[0].length,operand[1]+"[0]","Read the first array element","Прочитать первый элемент массива");
  }
  if (issue.code==="ovl_no_oper" && receiver && /^\[\s*0\s*\]/.test(tail) && /'(?:std::)?unique_ptr</.test(message) && factoryInScope(lines,line,receiver,"unique"))
    return change(character-receiver.length,character+tail.indexOf("]")+1,"(*"+receiver+")","Dereference the single object","Разыменовать указатель на одиночный объект");
  if (issue.code==="typecheck_member_reference_suggestion" && receiver && tail.startsWith("->") && /'(?:std::)?unique_ptr<[^']+\[\]>/.test(message) && factoryInScope(lines,line,receiver,"unique",true))
    return change(character,character+2,"[0].","Access the first array element's member","Обратиться к полю первого элемента массива");
  if (issue.code==="ovl_deleted_call" && /deleted function 'make_unique'/i.test(message)) {
    const call=/^(std::make_unique\s*<[\w: ]+\[)\s*([1-9]\d*)\s*(\]\s*>\s*\()\s*\)/.exec(tail);
    if (call) return change(character,character+call[0].length,call[1]+call[3]+call[2]+")","Pass the array bound to make_unique","Передать размер массива аргументом make_unique");
  }
  if (issue.code==="ovl_no_viable_function_in_init" && /initialization of '(?:std::)?weak_ptr</i.test(message)) {
    const init=/^\w+\s*\(\s*([A-Za-z_]\w*)(\.get\(\))\s*\)\s*;/.exec(tail);
    const type=/^\s*std::weak_ptr<([\w: ]+)>\s+$/.exec(left)?.[1].trim();
    if (init && type && factoryInScope(lines,line,init[1],"shared")===type) {
      const start=character+init[0].indexOf(init[2]);
      return change(start,start+init[2].length,"","Observe the existing shared owner","Связать weak_ptr с существующим владельцем");
    }
  }
  if (issue.code==="no_member" && /no member named 'release' in '(?:std::)?shared_ptr</i.test(message) &&
      /^\s*\w+\.$/.test(left) && /^release\(\)\s*;\s*(?:\/\/.*)?$/.test(tail))
    return change(character,character+7,"reset","Drop this shared owner with reset()","Освободить долю владения через reset()");
  if (issue.code==="no_member_template_suggest" && /'get_deleter' in '(?:std::)?shared_ptr</.test(message)) {
    const object=/(?:^|\breturn|[({;=])\s*([A-Za-z_]\w*)\.$/.exec(left)?.[1];
    const call=/^get_deleter(<[\w: ]+>)\s*\(\s*\)/.exec(tail);
    if (object && call) return change(character-object.length-1,character+call[0].length,"std::get_deleter"+call[1]+"("+object+")","Look up the shared pointer's deleter","Получить удалитель через std::get_deleter");
  }
  if (issue.code==="ovl_no_viable_member_function_in_call" && /for call to 'reset'/i.test(message)) {
    const reset=/^([A-Za-z_]\w*)\.reset\(\s*([A-Za-z_]\w*)\s*\)/.exec(tail);
    if (!left.trim() && reset && /^\s*;/.test(tail.slice(reset[0].length))) {
      const target=factoryInScope(lines,line,reset[1],"shared");
      if (target && target===factoryInScope(lines,line,reset[2],"shared"))
        return change(character,character+reset[0].length,reset[1]+" = "+reset[2],"Share the existing owner's control block","Разделить владение присваиванием shared_ptr");
    }
  }
}
