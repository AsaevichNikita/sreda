import type { ClangIssue } from "./cpp-class-fix";

export function tidyFix(uri: string, lines: string[], issue: ClangIssue, language: string) {
  if (issue.source !== "clang-tidy" || (language !== "cpp" && language !== "c")) return;
  const { start, end } = issue.range, row = lines[start.line];
  if (start.line !== end.line || !row || start.character < 0 || end.character <= start.character ||
      end.character > row.length || /^\s*#/.test(row) || /\\\s*$/.test(lines[start.line-1] ?? "")) return;
  const left = row.slice(0,start.character), token = row.slice(start.character,end.character), right = row.slice(end.character);
  function edit(from:number, to:number, newText:string, en:string, ru:string) {
    const range = {start:{...start,character:from},end:{...end,character:to}};
    return {title:en,sredaTitle:{ru,en},kind:"quickfix",isPreferred:true,sredaPreview:row.slice(0,from)+newText+row.slice(to),
      edit:{changes:{[uri]:[{range,newText}]}}};
  }
  const bare = /^[A-Za-z_]\w*$/;
  switch (issue.code) {
    case "readability-ambiguous-smartptr-reset-call": {
      const call = /^\s*\.\s*reset\s*\(\s*\)\s*;/.exec(right);
      if (!bare.test(token) || !call || !/[;{]\s*$/.test(left.trim() ? left : lines[start.line-1] ?? "")) break;
      return {...edit(start.character,end.character+call[0].length,"if ("+token+") { (*"+token+").reset(); }",
        "Reset the object's state and keep ownership","Сбросить состояние объекта и сохранить владение"),isPreferred:false};
    }
    case "bugprone-too-small-loop-variable": {
      const counter = /\bfor\s*\(\s*((?:unsigned\s+|signed\s+)?(?:short(?:\s+int)?|char|int|long(?:\s+int)?))\s+([A-Za-z_]\w*)\s*=\s*0\s*;\s*$/.exec(left);
      const bound = /^\s*<\s*([A-Za-z_]\w*)\.size\s*\(\s*\)\s*;/.exec(right);
      if (!counter || !bound || counter[2] !== token) break;
      const at = counter.index + counter[0].indexOf(counter[1],counter[0].indexOf("(")+1);
      return edit(at,at+counter[1].length,"decltype("+bound[1]+".size())",
        "Use the container's size type for the index","Использовать тип размера контейнера для индекса");
    }
    case "performance-move-constructor-init": {
      const arg = /^\(\s*([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\)/.exec(right);
      if (!bare.test(token) || arg?.[2] !== token || !/[:,]\s*$/.test(left) ||
          !lines.some(line=>/^\s*#\s*include\s*<utility>/.test(line))) break;
      const at = end.character + arg[0].indexOf(arg[1]);
      return edit(at,at+arg[1].length+token.length+1,"std::move("+arg[1]+"."+token+")",
        "Move the member into the new object","Переместить поле в новый объект");
    }
    case "bugprone-bool-pointer-implicit-conversion":
      if (bare.test(token) && /\bif\s*\(\s*$/.test(left) && /^\s*\)/.test(right))
        return edit(start.character,end.character,token+" && *"+token,"Check the pointer and its boolean value","Проверить указатель и значение флага");
      break;
    case "bugprone-suspicious-stringview-data-usage": {
      const name = /^([A-Za-z_]\w*)\.data$/.exec(token)?.[1];
      const call = /^\s*\(\s*\)/.exec(right);
      if (name && call && /\bstd::string\s*\(\s*$/.test(left) && /^\s*\)/.test(right.slice(call[0].length))) {
        const at = end.character + call[0].length;
        return edit(at,at,", "+name+".size()","Copy exactly the characters in the view","Скопировать символы в границах string_view");
      }
      break;
    }
    case "bugprone-dangling-handle": {
      const declaration = /^(\s*)(?:(?:const\s+)?std::string_view\s+)([A-Za-z_]\w*)\s*=\s*$/.exec(left);
      const call = /^(\s*\(\s*\))\s*;/.exec(right);
      if (!declaration || !bare.test(token) || !call || !/\)\s*(?:const\s*)?\{\s*$/.test(lines[start.line-1] ?? "")) break;
      const returnsString = new RegExp("^\\s*(?:(?:static|inline)\\s+)*std::string\\s+"+token+"\\s*\\(\\s*(?:void)?\\s*\\)\\s*[;{]");
      if (!lines.slice(0,start.line).some(line=>returnsString.test(line))) break;
      const owner = declaration[2]+"_owner";
      if (lines.some(line=>new RegExp("\\b"+owner+"\\b").test(line))) break;
      const indent = declaration[1], original = row.slice(indent.length,start.character);
      return edit(indent.length,end.character+call[0].length,
        "auto "+owner+" = "+token+call[1]+";\n"+indent+original+owner+";",
        "Keep the string alive while its view is used","Сохранить строку на время использования string_view");
    }
    case "bugprone-throw-keyword-missing":
      if (bare.test(token) && /created but not thrown/i.test(issue.message) &&
          /(?:^|[;{}):])\s*$/.test(left) && /^(?:::\w+)*\s*[(\{]/.test(right))
        return edit(start.character,start.character,"throw ","Throw this exception","Выбросить это исключение");
      break;
    case "bugprone-suspicious-missing-comma":
      if (/^"(?:[^"\\]|\\.)*"$/.test(token) &&
          (/^\s*"/.test(right) || (!right.trim() && /^\s*"/.test(lines[start.line+1] ?? ""))))
        return edit(end.character,end.character,",","Separate the two array elements","Разделить два элемента массива запятой");
      break;
    case "performance-inefficient-string-concatenation": {
      // s = s + a + b may group differently with +=. Only offer the single-operand form.
      const rhs = /^\s*=\s*([A-Za-z_]\w*)\s*\+(?=\s*(?:"(?:[^"\\]|\\.)*"|[A-Za-z_]\w*)\s*;)/.exec(right);
      if (bare.test(token) && rhs?.[1] === token && /(?:^|[;{})])\s*$/.test(left))
        return edit(end.character,end.character+rhs[0].length," +=","Append to the same string","Дописать в ту же строку");
      break;
    }
    case "readability-reference-to-constructed-temporary": {
      const ref = /&&?\s*$/.exec(left);
      if (bare.test(token) && ref && /^\s*[({]/.test(right))
        return edit(ref.index,start.character," ","Own the constructed value","Создать именованный объект по значению");
      break;
    }
    case "bugprone-undelegated-constructor": {
      if (!bare.test(token)) break;
      const open = new RegExp("^\\s*" + token + "\\s*\\(\\s*\\)\\s*\\{\\s*$").test(left);
      const call = /^\((\s*(?:[A-Za-z_]\w*|[+-]?\d+)\s*)\)\s*;\s*\}/.exec(right);
      if (open && call)
        return edit(left.lastIndexOf("{"),end.character+call[0].length,": "+token+"("+call[1]+") {}","Delegate to this constructor","Инициализировать объект через этот конструктор");
      break;
    }
    case "bugprone-unused-raii": {
      if (!/^[A-Z][A-Za-z0-9_]*$/.test(token) || left.trim() || !/^\s*\{/.test(right)) break;
      const name = "guard";
      if (!lines.some(line => new RegExp("\\b"+name+"\\b").test(line)))
        return edit(end.character,end.character," "+name,"Keep the guard alive until scope exit","Сохранить объект до выхода из блока");
      break;
    }
    case "performance-implicit-conversion-in-loop": {
      const binding = /^const\s+(?:std::)?pair\s*<[^;&{}()]+>\s*&(?=\s*[A-Za-z_]\w*\s*:)/.exec(row.slice(start.character));
      if (binding && /\bfor\s*\(\s*$/.test(left))
        return edit(start.character,start.character+binding[0].length,"const auto&","Bind to the actual element type","Использовать ссылку на тип элемента");
      break;
    }
    case "bugprone-integer-division":
      if (bare.test(token) && /(?:\breturn|[=(])\s*$/.test(left) && /^\s*\/\s*(?:[A-Za-z_]\w*|\d+)\s*[;)]/.test(right))
        return edit(start.character,end.character,language === "c" ? "(double)"+token : "static_cast<double>("+token+")",
          "Divide in floating point","Выполнить деление в типе double");
      break;
    case "bugprone-fold-init-type": {
      if (token !== "std" || !/Folding type 'double' into type 'int'/i.test(issue.message)) break;
      const call = /^::accumulate\(\s*[^,()]+,\s*[^,()]+,\s*(0)\s*\)/.exec(right);
      if (call) {
        const zero = end.character + call[0].lastIndexOf("0");
        return edit(zero,zero+1,"0.0","Accumulate in double","Начать суммирование с 0.0");
      }
      break;
    }
    case "bugprone-chained-comparison": {
      const chain = /^(-?\d+|[A-Za-z_]\w*)\s*(<=|>=|<|>)\s*([A-Za-z_]\w*)\s*(<=|>=|<|>)\s*(-?\d+|[A-Za-z_]\w*)$/.exec(token);
      // A standalone comparison needs no extra parentheses. Avoid changing precedence within a larger expression.
      if (chain && /(?:\breturn|\()\s*$/.test(left) && /^\s*[;)]/.test(right))
        return edit(start.character,end.character,chain[1]+" "+chain[2]+" "+chain[3]+" && "+chain[3]+" "+chain[4]+" "+chain[5],
          "Test both bounds with &&","Проверить обе границы через &&");
      break;
    }
    case "bugprone-misplaced-widening-cast":
    case "bugprone-implicit-widening-of-multiplication-result": {
      if (language !== "cpp" || !/\breturn\s*$/.test(left) || !/to (?:type )?'long long'/.test(issue.message)) break;
      const implicit = issue.code === "bugprone-implicit-widening-of-multiplication-result";
      const product = implicit ? /^\s*\*\s*(\w+)\s*;/.exec(right) : /^<long long>\((\w+)\s*\*\s*(\w+)\)(?=\s*;)/.exec(right);
      if (!product || (implicit ? !bare.test(token) : token !== "static_cast")) break;
      const operand = implicit ? token : product[1];
      const replacement = "static_cast<long long>(" + operand + ")" + (implicit ? "" : " * " + product[2]);
      return edit(start.character,implicit ? end.character : end.character + product[0].length,replacement,
        "Widen an operand before multiplication","Умножить в типе long long");
    }
    case "bugprone-assert-side-effect": {
      const check = /^\(\+\+([A-Za-z_]\w*)\s*(<=|>=|==|!=|>|<)\s*(-?\d+)\);$/.exec(right);
      if (token === "assert" && !left.trim() && check && /\{\s*$/.test(lines[start.line-1] ?? ""))
        return edit(start.character,row.length,"++"+check[1]+";\n"+left+"assert("+check[1]+" "+check[2]+" "+check[3]+");",
          "Increment before checking the assertion","Выполнить инкремент перед assert");
      break;
    }
    case "bugprone-assignment-in-if-condition": {
      if (/^\w+\s*=\s*\w+$/.test(token) && /\bif\s*\(\s*\(?\s*$/.test(left) && /^\s*\)/.test(right)) {
        const extra = /\bif\s*\(\s*(\(\s*)$/.exec(left), close = /^\s*\)(?=\s*\))/.exec(right);
        if (extra && close)
          return edit(start.character-extra[1].length,end.character+close[0].length,token.replace("=","=="),
            "Compare for equality","Сравнить значения через ==");
        const at = start.character + token.indexOf("=");
        return edit(at,at+1,"==","Compare for equality","Сравнить значения через ==");
      }
      break;
    }
    case "bugprone-sizeof-container": {
      const object = /^\s*\(\s*([A-Za-z_]\w*)\s*\)/.exec(right);
      if (language === "cpp" && token === "sizeof" && object)
        return edit(start.character,end.character+object[0].length,object[1]+".size()","Use the element count","Получить число элементов через size()");
      break;
    }
    case "bugprone-sizeof-expression": {
      const nested = /^sizeof\s*\(\s*(sizeof\s*\(\s*[A-Za-z_]\w*\s*\))\s*\)$/.exec(token);
      if (nested) return edit(start.character,end.character,nested[1],"Remove the outer sizeof","Убрать внешний sizeof");
      break;
    }
  }
}
