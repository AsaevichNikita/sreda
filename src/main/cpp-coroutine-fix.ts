import { fileURLToPath } from "node:url";
import path from "node:path";
import type { ClangIssue } from "./cpp-class-fix";

interface CoroutineIssue extends ClangIssue {
  relatedInformation?: {message:string; location:{uri:string; range:ClangIssue["range"]}}[];
}

export function cppCoroutineFix(uri:string, lines:string[], issue:CoroutineIssue) {
  if (issue.source !== "clang") return;
  const {line:row,character:at} = issue.range.start, source = lines[row];
  const editable = (i:number) => !!lines[i] && !/^\s*#/.test(lines[i]) && !/\\\s*$/.test(lines[i-1] ?? "");
  if (!editable(row)) return;
  const left = source.slice(0,at), right = source.slice(at);
  function change(i:number, start:number, end:number, newText:string, en:string, ru:string) {
    const range = {start:{line:i,character:start},end:{line:i,character:end}};
    return {title:en,sredaTitle:{en,ru},kind:"quickfix",isPreferred:true,
      sredaPreview:lines[i].slice(0,start) + newText + lines[i].slice(end),edit:{changes:{[uri]:[{range,newText}]}}};
  }
  switch (issue.code) {
    case "return_in_coroutine":
      if (/^return\b/.test(right))
        return change(row,at,at+6,"co_return","Complete the coroutine with co_return","Завершить корутину через co_return");
      break;
    case "coroutine_invalid_func_context": {
      const keyword = /cannot be used in a (constexpr|consteval) function/i.exec(issue.message)?.[1];
      if (!keyword || !/^co_(?:return|await|yield)\b/.test(right)) break;
      // Use only a plain function definition immediately enclosing the marked keyword.
      // A nested lambda or another declaration must not redirect the edit to its parent.
      let first = row, prefix = left;
      while (first > 0 && row-first < 8 && /^[\s{]*$/.test(prefix)) prefix = lines[--first] + "\n" + prefix;
      const signature = /^(\s*(?:(?:inline|static)\s+)*)(constexpr|consteval)([ \t]+)[\w:<>]+\s+\w+\s*\([^(){};]*\)\s*(?:noexcept\s*)?\{\s*$/.exec(prefix);
      if (signature?.[2] === keyword && editable(first)) {
        const from = signature[1].length;
        return change(first,from,from+keyword.length+signature[3].length,"","Remove "+keyword+" from the coroutine","Убрать "+keyword+" из объявления корутины");
      }
      break;
    }
    case "coroutine_promise_get_return_object_on_allocation_failure": {
      const type = /^(\s*)(?:[\w:]+(?:<[\w:, ]+>)?)[ \t]+$/.exec(left);
      if (type && /^get_return_object_on_allocation_failure\s*\(\s*\)/.test(right))
        return change(row,type[1].length,type[1].length,"static ","Make the allocation failure handler static","Сделать обработчик отказа выделения памяти статическим");
      break;
    }
    case "await_suspend_invalid_return_type": {
      const type = /^(\s*(?:inline\s+)?)int[ \t]+$/.exec(left);
      if (type && /^await_suspend\s*\([^(){};]*\)\s*(?:const\s*)?(?:noexcept\s*)?\{\s*return (?:true|false);\s*}/.test(right))
        return change(row,type[1].length,type[1].length+3,"bool","Return a suspension decision as bool","Возвращать из await_suspend значение bool");
      break;
    }
    case "coroutine_promise_new_requires_nothrow": {
      const signature = /^operator new\s*\(\s*(?:std::)?size_t\s+(\w+)\s*\)(?=[ \t]*\{\s*return ::operator new\s*\(\s*\1\s*,\s*std::nothrow\s*\)\s*;\s*})/.exec(right);
      if (signature) return change(row,at+signature[0].length,at+signature[0].length," noexcept",
        "Declare the nonthrowing frame allocator noexcept","Добавить noexcept оператору выделения кадра");
      break;
    }
    case "coroutine_promise_final_suspend_requires_nothrow": {
      const notes = issue.relatedInformation?.filter(n => /^must be declared with 'noexcept'$/i.test(n.message));
      if (notes?.length !== 1) break;
      const {location} = notes[0];
      if (!location.uri.startsWith("file:") || path.relative(fileURLToPath(uri),fileURLToPath(location.uri))) break;
      const pos = location.range.start;
      if (!editable(pos.line)) break;
      const declaration = lines[pos.line], name = declaration.indexOf("final_suspend");
      if (name < 0 || pos.character < name || !/^\s*std::suspend_(?:always|never)\s+$/.test(declaration.slice(0,name))) break;
      const signature = /^final_suspend\s*\(\s*\)(?:[ \t]+const\b)?(?=[ \t]*\{\s*return\s*\{\s*}\s*;\s*}\s*(?:\/\/.*)?$)/.exec(declaration.slice(name));
      if (signature) return change(pos.line,name+signature[0].length,name+signature[0].length," noexcept",
        "Declare final_suspend noexcept","Добавить noexcept к final_suspend");
      break;
    }
  }
}
