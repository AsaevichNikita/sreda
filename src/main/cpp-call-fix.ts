import type { ClangIssue } from "./cpp-class-fix";

export function cppCallFix(uri: string, lines: string[], issue: ClangIssue) {
  const { start, end } = issue.range;
  const line = lines[start.line];
  if (issue.source !== "clang" || !line || end.line !== start.line ||
      start.character < 0 || end.character <= start.character || end.character > line.length ||
      /^\s*#/.test(line) || /\\\s*$/.test(lines[start.line - 1] ?? "")) return;

  const left = line.slice(0, start.character), right = line.slice(end.character);
  const token = line.slice(start.character, end.character);
  function replace(from: number, to: number, newText: string, en: string, ru: string) {
    const range = { start: { ...start, character: from }, end: { ...end, character: to } };
    return { title: en, sredaTitle: { en, ru }, kind: "quickfix", isPreferred: true,
      sredaPreview: line.slice(0, from) + newText + line.slice(to),
      edit: { changes: { [uri]: [{ range, newText }] } } };
  }
  switch (issue.code) {
    case "capture_default_non_local":
    case "capture_non_automatic_variable":
    case "this_capture":
      if (/\[\s*$/.test(left) && /^\s*\]/.test(right) && /^(?:[=&]|[a-zA-Z_]\w*)$/.test(token))
        return replace(start.character, end.character, "", "Remove the invalid capture", "Убрать недопустимый захват");
      break;
    case "lvalue_reference_bind_to_temporary":
      if (/\[\s*&$/.test(left) && /^\w+$/.test(token) && /^\s*=\s*\d+\s*\]/.test(right))
        return replace(start.character - 1, start.character, "", "Store the captured value", "Сохранить значение внутри лямбды");
      break;
    case "operator_overload_post_incdec_must_be_int": {
      const type = /\boperator\s*(?:\+\+|--)\s*\(\s*(double|float|short|long|bool|char)\s*$/.exec(left);
      if (token === ")" && type)
        return replace(left.lastIndexOf(type[1]), left.trimEnd().length, "int", "Use int for the postfix parameter", "Заменить тип постфиксного параметра на int");
      break;
    }
    case "operator_overload_default_arg": {
      const initializer = /^\s*=\s*[+-]?\d+(?=\s*[,)])/.exec(right);
      if (/^\w+$/.test(token) && /\boperator\s*[^()]+\([^()]*$/.test(left) && initializer)
        return replace(end.character, end.character + initializer[0].length, "", "Remove the default operand", "Убрать значение операнда по умолчанию");
      break;
    }
    case "conv_function_return_type": {
      const type = /^(\s*(?:(?:inline|constexpr|explicit)\s+)*)(?:bool|int|long|double|float|void)\s+$/.exec(left);
      if (token === "operator" && type && /^\s+(?:bool|int|double|float|long)\s*\(\s*\)/.test(right))
        return replace(type[1].length, start.character, "", "Remove the separate return type", "Убрать тип результата перед operator");
      break;
    }
    case "operator_new_delete_invalid_result_type": {
      const type = /^(\s*(?:(?:static|inline)\s+)*)(?:bool|int|long|double|float|void)\s+$/.exec(left);
      const operation = /^\s+(new|delete)\s*(?:\[\s*\])?\s*\(/.exec(right);
      if (token === "operator" && type && operation) {
        const allocation = operation[1] === "new";
        return replace(type[1].length, start.character, allocation ? "void *" : "void ",
          allocation ? "Return a storage pointer" : "Return void from deallocation",
          allocation ? "Возвращать указатель на выделенную память" : "Указать void для освобождения памяти");
      }
      break;
    }
    case "mutable_reference":
    case "friend_invalid_in_context": {
      const isField = issue.code === "mutable_reference";
      if (token === (isField ? "mutable" : "friend") && /^\s*$/.test(left) && /^\s+\w/.test(right))
        return replace(start.character, end.character + right.length - right.trimStart().length, "",
          isField ? "Remove mutable from the reference" : "Remove friend from the free declaration",
          isField ? "Убрать mutable у поля-ссылки" : "Убрать friend из внешнего объявления");
      break;
    }
  }
}
